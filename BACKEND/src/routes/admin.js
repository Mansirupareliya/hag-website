/* /api/admin — dashboard, orders, products, customers, coupons, newsletter,
   settings and activity log (admins only) */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Router } from "express";
import { config, UPLOAD_DIR } from "../config.js";
import { db, tx, getSetting, setSetting } from "../db.js";
import { requireAdmin, hashPassword, checkPassword } from "../lib/auth.js";
import { HttpError, bad, notFound, clean, int } from "../lib/http.js";
import { STATUSES, getOrder, orderOut, addEvent, cancelOrder } from "../lib/orders.js";
import { productOut } from "./shop.js";
import { getCatalog, saveCatalog } from "../lib/catalog.js";
import { getSizeChart, saveSizeChart } from "../lib/sizechart.js";
import { saveImage } from "../lib/uploads.js";
import { mailOrderStatus, sendRestockAlerts } from "../lib/notify.js";
import * as delhivery from "../lib/delhivery.js";
import { mailStatus, sendMail, testMail } from "../lib/mail.js";

const r = Router();
r.use(requireAdmin);

/* every change made here is written to the activity log */
const log = (req, action, target = "", detail = "") =>
  db.prepare("INSERT INTO admin_log (user_id, who, action, target, detail) VALUES (?, ?, ?, ?, ?)")
    .run(req.user.id, req.user.name, action, String(target).slice(0, 120), String(detail).slice(0, 300));

// an order counts as a sale once it's not cancelled and not waiting for / failed online payment
const LIVE = "o.status != 'cancelled' AND o.payment_status NOT IN ('pending','failed')";
const since = (days) => `hag_since(${Number(days) - 1})`;
// pieces in an order (for the order lists)
const PIECES = "(SELECT COALESCE(SUM(qty),0) FROM order_items WHERE order_id = orders.id) AS pieces";

/* ---------- overview & analytics ---------- */
r.get("/stats", async (req, res) => {
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 7;
  const one = (sql) => db.prepare(sql).get();
  const all = (sql) => db.prepare(sql).all();
  const n = async (sql) => (await one(sql)).n;
  const from = since(days), prevFrom = since(days * 2);
  const inRange = `${LIVE} AND o.created_at >= ${from}`;

  const period = await one(`SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS revenue, COALESCE(SUM(discount),0) AS discounts
                      FROM orders o WHERE ${inRange}`);
  const prev = await one(`SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS revenue FROM orders o
                    WHERE ${LIVE} AND o.created_at >= ${prevFrom} AND o.created_at < ${from}`);
  const pieces = await n(`SELECT COALESCE(SUM(i.qty),0) AS n FROM order_items i JOIN orders o ON o.id = i.order_id WHERE ${inRange}`);
  const buyers = await n(`SELECT COUNT(DISTINCT lower(email)) AS n FROM orders o WHERE ${inRange}`);
  const repeat = await n(`SELECT COUNT(*) AS n FROM (SELECT lower(email) AS e FROM orders o WHERE ${LIVE} GROUP BY lower(email) HAVING COUNT(*) > 1) AS x`);
  const everBuyers = await n(`SELECT COUNT(DISTINCT lower(email)) AS n FROM orders o WHERE ${LIVE}`);

  res.json({
    days,
    // all time
    revenue: await n(`SELECT COALESCE(SUM(total),0) AS n FROM orders o WHERE ${LIVE}`),
    orders: await n(`SELECT COUNT(*) AS n FROM orders o WHERE ${LIVE}`),
    toShip: await n(`SELECT COUNT(*) AS n FROM orders WHERE status IN ('placed','confirmed','packed') AND payment_status NOT IN ('pending','failed')`),
    customers: await n("SELECT COUNT(*) AS n FROM users WHERE role = 'customer'"),
    subscribers: await n("SELECT COUNT(*) AS n FROM subscribers"),
    repeatRate: everBuyers ? Math.round((repeat / everBuyers) * 100) : 0,
    lowStockAt: config.lowStockAt,
    lowStock: await db.prepare("SELECT id, name, stock, img FROM products WHERE active = 1 AND stock <= ? ORDER BY stock, no").all(config.lowStockAt),
    // the chosen period
    period: { ...period, pieces, buyers, aov: period.orders ? Math.round(period.revenue / period.orders) : 0 },
    prev,
    series: await all(`SELECT substr(created_at,1,10) AS day, COUNT(*) AS orders, SUM(total) AS revenue
                 FROM orders o WHERE ${inRange} GROUP BY day ORDER BY day`),
    topProducts: await all(`SELECT i.product_id AS id, MAX(i.name) AS name, MAX(i.img) AS img, SUM(i.qty) AS qty, SUM(i.qty * i.price) AS revenue
                      FROM order_items i JOIN orders o ON o.id = i.order_id WHERE ${inRange}
                      GROUP BY i.product_id ORDER BY qty DESC, revenue DESC LIMIT 5`),
    byFabric: await all(`SELECT i.cat AS key, SUM(i.qty) AS qty, SUM(i.qty * i.price) AS revenue
                   FROM order_items i JOIN orders o ON o.id = i.order_id WHERE ${inRange} GROUP BY i.cat ORDER BY revenue DESC`),
    bySize: await all(`SELECT i.size AS key, SUM(i.qty) AS qty FROM order_items i JOIN orders o ON o.id = i.order_id
                 WHERE ${inRange} GROUP BY i.size`),
    byPay: await all(`SELECT pay AS key, COUNT(*) AS orders, SUM(total) AS revenue FROM orders o WHERE ${inRange} GROUP BY pay`),
    byState: await all(`SELECT state AS key, COUNT(*) AS orders, SUM(total) AS revenue FROM orders o WHERE ${inRange}
                  GROUP BY state ORDER BY orders DESC, revenue DESC LIMIT 5`),
    byStatus: await all("SELECT status, COUNT(*) AS n FROM orders GROUP BY status"),
    byColour: await all(`SELECT CASE WHEN strpos(i.name, ' — ') > 0 THEN substr(i.name, strpos(i.name, ' — ') + 3) ELSE i.name END AS key,
                          SUM(i.qty) AS qty, SUM(i.qty * i.price) AS revenue
                   FROM order_items i JOIN orders o ON o.id = i.order_id WHERE ${inRange} GROUP BY key ORDER BY qty DESC LIMIT 8`),
    byCoupon: await all(`SELECT coupon AS key, COUNT(*) AS orders, SUM(discount) AS discount, SUM(total) AS revenue
                   FROM orders o WHERE ${inRange} AND coupon IS NOT NULL GROUP BY coupon ORDER BY orders DESC LIMIT 6`),
    reviews: await one(`SELECT COUNT(*) AS count, ROUND(AVG(rating), 1) AS avg FROM reviews WHERE status = 'live'`),
    waitingAlerts: await n("SELECT COUNT(*) AS n FROM stock_alerts WHERE notified_at IS NULL"),
    recent: (await db.prepare(`SELECT orders.*, ${PIECES} FROM orders ORDER BY id DESC LIMIT 6`).all()).map(listRow),
  });
});

/* tiny check the dashboard makes every minute to spot new orders */
r.get("/pulse", async (_req, res) => {
  const last = (await db.prepare("SELECT no, name, total FROM orders ORDER BY id DESC LIMIT 1").get()) || null;
  const toShip = (await db.prepare("SELECT COUNT(*) AS v FROM orders WHERE status IN ('placed','confirmed','packed') AND payment_status NOT IN ('pending','failed')").get()).v;
  const newMessages = (await db.prepare("SELECT COUNT(*) AS v FROM messages WHERE status = 'new'").get()).v;
  const seen = getSetting("reviewsSeen") || 0;
  const newReviews = (await db.prepare("SELECT COUNT(*) AS v FROM reviews WHERE id > ?").get(seen)).v;
  res.json({ last, toShip, newMessages, newReviews });
});

/* ---------- messages from the Contact page ---------- */
const msgOut = (m) => ({ id: m.id, name: m.name, email: m.email, phone: m.phone, topic: m.topic, orderNo: m.order_no,
  message: m.message, status: m.status, createdAt: m.created_at, customer: Boolean(m.user_id) });
r.get("/messages", async (req, res) => {
  const st = ["new", "read", "done"].includes(req.query.status) ? req.query.status : "";
  const rows = st ? await db.prepare("SELECT * FROM messages WHERE status = ? ORDER BY id DESC LIMIT 500").all(st)
                  : await db.prepare("SELECT * FROM messages ORDER BY id DESC LIMIT 500").all();
  const counts = Object.fromEntries((await db.prepare("SELECT status, COUNT(*) AS n FROM messages GROUP BY status").all()).map((x) => [x.status, x.n]));
  res.json({ messages: rows.map(msgOut), counts });
});
r.patch("/messages/:id", async (req, res) => {
  const m = await db.prepare("SELECT * FROM messages WHERE id = ?").get(Number(req.params.id));
  if (!m) throw notFound("Message not found");
  const status = req.body.status;
  if (!["new", "read", "done"].includes(status)) throw bad("Invalid status");
  await db.prepare("UPDATE messages SET status = ? WHERE id = ?").run(status, m.id);
  if (status === "done") await log(req, "message.done", m.name, m.topic);
  res.json({ message: msgOut({ ...m, status }) });
});
r.delete("/messages/:id", async (req, res) => {
  const m = await db.prepare("SELECT * FROM messages WHERE id = ?").get(Number(req.params.id));
  if (!m) throw notFound("Message not found");
  await db.prepare("DELETE FROM messages WHERE id = ?").run(m.id);
  await log(req, "message.delete", m.name, m.topic);
  res.json({ ok: true });
});

/* ---------- size chart (Size guide page) ---------- */
r.get("/size-chart", async (_req, res) => res.json({ sizeChart: getSizeChart() }));
r.put("/size-chart", async (req, res) => {
  const sizeChart = await saveSizeChart(req.body.sizeChart);
  await log(req, "settings.sizechart", "Size chart", Object.keys(sizeChart.rows).filter((k) => sizeChart.rows[k]).join(", "));
  res.json({ sizeChart });
});

const listRow = (o) => ({
  no: o.no, name: o.name, email: o.email, phone: o.phone, city: o.city, total: o.total, status: o.status, pay: o.pay,
  paymentStatus: o.payment_status, delivery: o.delivery, createdAt: o.created_at, hasNote: Boolean(o.admin_note),
  pieces: o.pieces ?? 0,
});

/* ---------- orders ---------- */
function orderQuery(q) {
  const status = clean(q.status, 30), pay = clean(q.pay, 10), text = clean(q.q, 80).toLowerCase();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(q.from || "") ? q.from : "", to = /^\d{4}-\d{2}-\d{2}$/.test(q.to || "") ? q.to : "";
  let sql = `SELECT orders.*, ${PIECES} FROM orders WHERE 1=1`, args = [];
  if (status === "to_ship") sql += " AND status IN ('placed','confirmed','packed') AND payment_status NOT IN ('pending','failed')";
  else if (status && status !== "all") { sql += " AND status = ?"; args.push(status); }
  if (["cod", "upi", "card"].includes(pay)) { sql += " AND pay = ?"; args.push(pay); }
  if (from) { sql += " AND created_at >= ?"; args.push(from); }
  if (to) { sql += " AND created_at < ((?)::date + 1)::text"; args.push(to); }
  if (text) { sql += " AND (lower(no) LIKE ? OR lower(name) LIKE ? OR lower(email) LIKE ? OR phone LIKE ? OR lower(city) LIKE ? OR pincode LIKE ?)"; args.push(...Array(6).fill(`%${text}%`)); }
  return { sql: sql + " ORDER BY id DESC", args };
}

r.get("/orders", async (req, res) => {
  const { sql, args } = orderQuery(req.query);
  res.json({ orders: (await db.prepare(sql + " LIMIT 500").all(...args)).map(listRow) });
});

r.get("/orders/:no", async (req, res) => {
  const o = await getOrder(clean(req.params.no, 20));
  const others = (await db.prepare("SELECT COUNT(*) AS n FROM orders WHERE lower(email) = lower(?) AND id != ?").get(o.email, o.id)).n;
  res.json({ order: await adminOrderOut(o, { previousOrders: others }) });
});

/* the admin's view of one order: the shopper's view + private fields + courier details */
async function adminOrderOut(o, extra = {}) {
  return { ...(await orderOut(o)), adminNote: o.admin_note, ...extra,
    razorpayOrderId: o.razorpay_order_id, razorpayPaymentId: o.razorpay_payment_id,
    courierStatus: o.courier_status || "", courierCheckedAt: o.courier_checked_at || null,
    delhivery: /delhivery/i.test(o.courier) && o.tracking_no ? { awb: o.tracking_no, trackUrl: delhivery.trackUrl(o.tracking_no) } : null };
}

/* move one order forward (fills in skipped steps so the tracking line has no gaps) */
async function moveOrder(o, next, note) {
  if (next === "cancelled") return cancelOrder(o, note || "Cancelled by HAG.");
  if (!next || next === o.status) return;
  if (!STATUSES.includes(next)) throw bad("Unknown status");
  if (o.status === "cancelled") throw bad("This order is cancelled");
  if (o.payment_status === "pending" || o.payment_status === "failed") throw bad("This order hasn't been paid yet");
  if (STATUSES.indexOf(next) < STATUSES.indexOf(o.status)) throw bad("An order can only move forward");
  await tx(async () => {
    for (let i = STATUSES.indexOf(o.status) + 1; i <= STATUSES.indexOf(next); i++)
      await addEvent(o.id, STATUSES[i], i === STATUSES.indexOf(next) && note ? note : undefined);
    if (next === "delivered" && o.pay === "cod") await db.prepare("UPDATE orders SET payment_status = 'paid' WHERE id = ?").run(o.id);
  });
}

r.patch("/orders/:no", async (req, res) => {
  const o = await getOrder(clean(req.params.no, 20));
  const next = clean(req.body.status, 30);
  await moveOrder(o, next, clean(req.body.note, 200));     // checks first, so a refused move changes nothing
  if (next === "cancelled" && o.tracking_no && /delhivery/i.test(o.courier) && config.delhivery.enabled) {
    try { await delhivery.cancelShipment(o.tracking_no); await log(req, "order.unship", o.no, `Delhivery AWB ${o.tracking_no} cancelled`); }
    catch (err) { await log(req, "order.unship", o.no, `couldn't cancel Delhivery AWB ${o.tracking_no}: ${err.message}`); }
  }
  const courier = req.body.courier !== undefined ? clean(req.body.courier, 60) : o.courier;
  const trackingNo = req.body.trackingNo !== undefined ? clean(req.body.trackingNo, 60) : o.tracking_no;
  const adminNote = req.body.adminNote !== undefined ? clean(req.body.adminNote, 1000) : o.admin_note;
  await db.prepare("UPDATE orders SET courier = ?, tracking_no = ?, admin_note = ?, updated_at = hag_now() WHERE id = ?")
    .run(courier, trackingNo, adminNote, o.id);

  const changes = [];
  if (next && next !== o.status) changes.push(`status → ${next}`);
  if (courier !== o.courier || trackingNo !== o.tracking_no) changes.push(`courier ${courier || "—"} ${trackingNo || ""}`.trim());
  if (adminNote !== o.admin_note) changes.push("private note updated");
  if (changes.length) await log(req, "order.update", o.no, changes.join(", "));
  if (next && next !== o.status) {
    mailOrderStatus(o.no);
    if (next === "cancelled") sendRestockAlerts();
  }
  const fresh = await getOrder(o.no);
  res.json({ order: await adminOrderOut(fresh) });
});

/* ---------- Delhivery courier ---------- */
r.get("/delhivery", (_req, res) => {
  const d = config.delhivery;
  res.json({ enabled: d.enabled, staging: d.staging, pickup: d.pickup, weight: d.weight });
});

// book the shipment → AWB comes back, order moves to Packed
r.post("/orders/:no/ship", async (req, res) => {
  const o = await getOrder(clean(req.params.no, 20));
  if (o.status === "cancelled") throw bad("This order is cancelled");
  if (o.payment_status === "pending" || o.payment_status === "failed") throw bad("This order hasn't been paid yet");
  if (o.tracking_no) throw bad(`Already booked — AWB ${o.tracking_no}. Cancel that shipment first to book again.`);
  if (STATUSES.indexOf(o.status) >= STATUSES.indexOf("shipped")) throw bad("This order has already shipped");
  const weight = int(req.body.weight ?? config.delhivery.weight, "weight", { min: 50, max: 30000 });
  const mode = req.body.mode === "Express" ? "Express" : req.body.mode === "Surface" ? "Surface" : (o.delivery === "express" ? "Express" : "Surface");
  const items = await db.prepare("SELECT name, size, qty FROM order_items WHERE order_id = ? ORDER BY id").all(o.id);

  const awb = await delhivery.createShipment(o, items, { weight, mode });
  await db.prepare("UPDATE orders SET courier = 'Delhivery', tracking_no = ?, courier_status = 'Manifested', courier_checked_at = hag_now(), updated_at = hag_now() WHERE id = ?")
    .run(awb, o.id);
  if (STATUSES.indexOf(o.status) < STATUSES.indexOf("packed")) {
    await moveOrder(o, "packed", "Packed and booked with Delhivery.");
    mailOrderStatus(o.no);
  }
  await log(req, "order.ship", o.no, `Delhivery ${mode} ${weight} g · AWB ${awb}`);
  res.json({ order: await adminOrderOut(await getOrder(o.no)), awb });
});

// check the courier now (also runs by itself every DELHIVERY_SYNC_MINUTES)
r.post("/orders/:no/track", async (req, res) => {
  const o = await getOrder(clean(req.params.no, 20));
  if (!o.tracking_no || !/delhivery/i.test(o.courier)) throw bad("This order has no Delhivery shipment");
  const fresh = await delhivery.syncOrder(o);
  res.json({ order: await adminOrderOut(fresh) });
});

// cancel the booked shipment (before pickup) — the order itself stays
r.post("/orders/:no/unship", async (req, res) => {
  const o = await getOrder(clean(req.params.no, 20));
  if (!o.tracking_no || !/delhivery/i.test(o.courier)) throw bad("This order has no Delhivery shipment");
  if (STATUSES.indexOf(o.status) >= STATUSES.indexOf("shipped")) throw bad("The courier already has this parcel — it can't be cancelled from here");
  await delhivery.cancelShipment(o.tracking_no);
  await db.prepare("UPDATE orders SET tracking_no = '', courier_status = '', courier_checked_at = NULL, updated_at = hag_now() WHERE id = ?").run(o.id);
  await log(req, "order.unship", o.no, `Delhivery AWB ${o.tracking_no} cancelled`);
  res.json({ order: await adminOrderOut(await getOrder(o.no)) });
});

r.get("/orders/:no/label", async (req, res) => {
  const o = await getOrder(clean(req.params.no, 20));
  if (!o.tracking_no || !/delhivery/i.test(o.courier)) throw bad("This order has no Delhivery shipment");
  const url = await delhivery.labelLink(o.tracking_no);
  if (!url) throw bad("Delhivery didn't send a label link — print it from the Delhivery One panel (Shipments → AWB " + o.tracking_no + ")");
  res.json({ url });
});

// ask the courier to come and collect today's / tomorrow's parcels
r.post("/delhivery/pickup", async (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.date)) ? req.body.date : null;
  const time = /^\d{2}:\d{2}$/.test(String(req.body.time)) ? req.body.time + ":00" : null;
  if (!date) throw bad("Choose a pickup date", { field: "date" });
  if (!time) throw bad("Choose a pickup time", { field: "time" });
  const count = int(req.body.count, "count", { min: 1, max: 500 });
  const out = await delhivery.requestPickup({ date, time, count });
  await log(req, "delhivery.pickup", date, `${count} parcel${count > 1 ? "s" : ""} at ${time.slice(0, 5)}`);
  res.json({ ok: true, pickupId: out.pickup_id || null });
});

/* change many orders at once */
r.post("/orders/bulk", async (req, res) => {
  const nos = Array.isArray(req.body.nos) ? [...new Set(req.body.nos.map((n) => clean(n, 20)).filter(Boolean))].slice(0, 200) : [];
  const next = clean(req.body.status, 30);
  if (!nos.length) throw bad("Select at least one order");
  if (!STATUSES.includes(next) && next !== "cancelled") throw bad("Choose a status");
  let done = 0;
  const failed = [];
  for (const no of nos) {
    try {
      const o = await getOrder(no);
      if (o.status === next) continue;
      await moveOrder(o, next, "");
      mailOrderStatus(no);
      done++;
    } catch (e) { failed.push({ no, error: e.message }); }
  }
  if (done) await log(req, "order.bulk", `${done} order${done > 1 ? "s" : ""}`, `status → ${next}`);
  if (done && next === "cancelled") sendRestockAlerts();
  res.json({ done, failed });
});

/* ---------- products ---------- */
r.get("/products", async (_req, res) => {
  const sold = Object.fromEntries((await db.prepare(`SELECT i.product_id, SUM(i.qty) AS n FROM order_items i JOIN orders o ON o.id = i.order_id
                           WHERE o.status != 'cancelled' GROUP BY i.product_id`).all()).map((x) => [x.product_id, x.n]));
  const waiting = Object.fromEntries((await db.prepare("SELECT product_id, COUNT(*) AS n FROM stock_alerts WHERE notified_at IS NULL GROUP BY product_id").all())
    .map((x) => [x.product_id, x.n]));
  res.json({ products: (await db.prepare("SELECT * FROM products ORDER BY no").all())
    .map((p) => ({ ...productOut(p), sold: sold[p.id] || 0, waiting: waiting[p.id] || 0 })) });
});

/* one checker for both "add" and "edit": missing fields keep their old value */
function productInput(body, old) {
  const catalog = getCatalog();
  const CATS = catalog.fabrics.map((f) => f.key), FIT_LABELS = catalog.fits.map((f) => f.key);
  const pick = (k) => (body[k] !== undefined ? body[k] : undefined);
  const baseName = pick("baseName") !== undefined ? clean(body.baseName, 60) : old && old.name.split(" — ")[0];
  const colour = pick("colour") !== undefined ? clean(body.colour, 40) : old && (old.name.split(" — ")[1] || "");
  if (!baseName || baseName.length < 2) throw bad("Enter the product name", { field: "baseName" });
  if (!colour) throw bad("Enter the colour name", { field: "colour" });
  if (/—/.test(baseName + colour)) throw bad("Please don't use the long dash (—) in names");
  const color = pick("color") !== undefined ? String(body.color) : old && old.color;
  if (!/^#[0-9a-fA-F]{6}$/.test(color || "")) throw bad("Pick a colour for the swatch", { field: "color" });
  const cat = pick("cat") !== undefined ? body.cat : old && old.cat;
  if (!CATS.includes(cat)) throw bad("Choose a fabric", { field: "cat" });
  const fit = pick("fit") !== undefined ? String(body.fit).toUpperCase() : old ? old.fit : "WIDE";
  if (!FIT_LABELS.includes(fit)) throw bad("Choose a fit", { field: "fit" });
  const price = pick("price") !== undefined ? int(body.price, "price", { min: 1, max: 1e6 }) : old && old.price;
  if (!price) throw bad("Enter a price", { field: "price" });
  let mrp = old ? old.mrp || null : null;
  if (pick("mrp") !== undefined) {
    mrp = body.mrp === null || body.mrp === "" || Number(body.mrp) === 0 ? null : int(body.mrp, "mrp", { min: 1, max: 1e6 });
    if (mrp !== null && mrp <= price) throw bad("MRP must be more than the selling price (or leave it empty)", { field: "mrp" });
  }
  const stock = pick("stock") !== undefined ? int(body.stock, "stock", { min: 0, max: 1e5 }) : old ? old.stock : 0;
  const tag = pick("tag") !== undefined ? (clean(body.tag, 20).toUpperCase() || null) : old ? old.tag : null;
  const description = pick("description") !== undefined ? clean(body.description, 1200) : old ? old.description : "";
  const active = pick("active") !== undefined ? (body.active ? 1 : 0) : old ? old.active : 1;
  let images;
  if (pick("images") !== undefined) {
    if (!Array.isArray(body.images)) throw bad("Invalid photos");
    // only our own photos: ones uploaded here (/uploads/…) or shipped with the site (assets/…)
    const OK = /^(\/uploads\/[a-z0-9-]+\.(webp|jpg|png)|assets\/[\w.-]+\.(webp|jpe?g|png))$/;
    images = body.images.map(String).filter((u) => OK.test(u)).slice(0, 5);
  } else images = old ? JSON.parse(old.images || "[]") : [];
  if (!images.length && !(old && old.img)) throw bad("Add at least one photo", { field: "images" });
  return { name: `${baseName} — ${colour}`, color, cat, fit, price, mrp, stock, tag, description, active, images };
}
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

r.post("/products", async (req, res) => {
  const v = productInput(req.body || {}, null);
  let id = slug(v.name) || "product", n = 2;
  while (await db.prepare("SELECT 1 FROM products WHERE id = ?").get(id)) id = `${slug(v.name)}-${n++}`;
  const no = (await db.prepare("SELECT COALESCE(MAX(no),0) + 1 AS n FROM products").get()).n;
  await db.prepare(`INSERT INTO products (id, no, name, cat, color, price, mrp, stock, tag, img, fit, description, images, active)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, no, v.name, v.cat, v.color, v.price, v.mrp, v.stock, v.tag, v.images[0], v.fit, v.description, JSON.stringify(v.images), v.active);
  await log(req, "product.create", v.name, `₹${v.price} · ${v.stock} in stock`);
  res.status(201).json({ product: productOut(await db.prepare("SELECT * FROM products WHERE id = ?").get(id)) });
});

r.patch("/products/:id", async (req, res) => {
  const p = await db.prepare("SELECT * FROM products WHERE id = ?").get(clean(req.params.id, 120));
  if (!p) throw notFound("Product not found");
  const v = productInput(req.body || {}, p);
  const img = v.images[0] || p.img;
  await db.prepare(`UPDATE products SET name = ?, cat = ?, color = ?, price = ?, mrp = ?, stock = ?, tag = ?, img = ?, fit = ?, description = ?,
              images = ?, active = ?, updated_at = hag_now() WHERE id = ?`)
    .run(v.name, v.cat, v.color, v.price, v.mrp, v.stock, v.tag, img, v.fit, v.description, JSON.stringify(v.images), v.active, p.id);
  const changes = [];
  if (v.price !== p.price) changes.push(`price ₹${p.price} → ₹${v.price}`);
  if ((v.mrp || null) !== (p.mrp || null)) changes.push(v.mrp ? `MRP ₹${v.mrp}` : "MRP removed");
  if (v.stock !== p.stock) changes.push(`stock ${p.stock} → ${v.stock}`);
  if (v.active !== p.active) changes.push(v.active ? "shown in shop" : "hidden from shop");
  if (v.name !== p.name) changes.push(`renamed from ${p.name}`);
  const alerted = await sendRestockAlerts();
  if (alerted) changes.push(`back-in-stock email sent to ${alerted}`);
  await log(req, "product.update", v.name, changes.join(", ") || "details edited");
  res.json({ product: productOut(await db.prepare("SELECT * FROM products WHERE id = ?").get(p.id)) });
});

/* delete only if nobody ordered it (order history keeps working); otherwise hide it */
r.delete("/products/:id", async (req, res) => {
  const p = await db.prepare("SELECT * FROM products WHERE id = ?").get(clean(req.params.id, 120));
  if (!p) throw notFound("Product not found");
  if (await db.prepare("SELECT 1 FROM order_items WHERE product_id = ? LIMIT 1").get(p.id))
    throw new HttpError(409, "This product has orders, so it can't be deleted — switch off “In shop” to hide it instead");
  await db.prepare("DELETE FROM products WHERE id = ?").run(p.id);
  await log(req, "product.delete", p.name);
  res.json({ ok: true });
});

/* ---------- photo upload (the admin page shrinks photos to WebP first) ---------- */
r.post("/uploads", async (req, res) => {
  res.status(201).json({ url: saveImage(req.body.data, { maxMb: 6 }) });
});

/* ---------- customers (an account's orders include guest orders made with the same email) ---------- */
const MINE = "(o.user_id = u.id OR (o.user_id IS NULL AND lower(o.email) = u.email))";
const customerList = () => db.prepare(`
  SELECT u.id, u.name, u.email, u.phone, u.role, u.created_at AS joined,
         COUNT(o.id) AS orders, COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total END),0) AS spent,
         MAX(o.created_at) AS "lastOrder"
  FROM users u LEFT JOIN orders o ON ${MINE}
  GROUP BY u.id ORDER BY u.id DESC`).all();

r.get("/customers", async (_req, res) => res.json({ customers: await customerList() }));

r.get("/customers/:id", async (req, res) => {
  const u = await db.prepare("SELECT id, name, email, phone, role, created_at AS joined FROM users WHERE id = ?").get(Number(req.params.id));
  if (!u) throw notFound("Customer not found");
  const orders = (await db.prepare(`SELECT orders.*, ${PIECES} FROM orders WHERE user_id = ? OR (user_id IS NULL AND lower(email) = ?) ORDER BY id DESC`).all(u.id, u.email)).map(listRow);
  const live = orders.filter((o) => o.status !== "cancelled");
  const spent = live.reduce((s, o) => s + o.total, 0);
  const size = await db.prepare(`SELECT i.size, SUM(i.qty) AS n FROM order_items i JOIN orders o ON o.id = i.order_id
                           WHERE (o.user_id = ? OR (o.user_id IS NULL AND lower(o.email) = ?)) AND o.status != 'cancelled'
                           GROUP BY i.size ORDER BY n DESC LIMIT 1`).get(u.id, u.email);
  const subscribed = Boolean(await db.prepare("SELECT 1 FROM subscribers WHERE email = ?").get(u.email));
  res.json({ customer: { ...u, spent, aov: live.length ? Math.round(spent / live.length) : 0, usualSize: size ? size.size : null, subscribed }, orders });
});

/* ---------- coupons ---------- */
r.get("/coupons", async (_req, res) => res.json({
  coupons: await db.prepare(`SELECT c.*, (SELECT COALESCE(SUM(discount),0) FROM orders o WHERE o.coupon = c.code AND o.status != 'cancelled') AS given
                       FROM coupons c ORDER BY created_at DESC, code`).all(),
}));

const dateOrNull = (v, field) => {
  if (v === undefined || v === null || v === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v)) || isNaN(new Date(v))) throw bad("Enter a valid date", { field });
  return String(v);
};

r.post("/coupons", async (req, res) => {
  const code = clean(req.body.code, 30).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length < 3) throw bad("Code needs at least 3 letters or numbers", { field: "code" });
  const percent = int(req.body.percent, "percent", { min: 1, max: 90 });
  const minTotal = req.body.minTotal ? int(req.body.minTotal, "minTotal", { min: 0 }) : 0;
  const maxUses = req.body.maxUses ? int(req.body.maxUses, "maxUses", { min: 1 }) : null;
  const expiresAt = dateOrNull(req.body.expiresAt, "expiresAt");
  const coupon = await db.prepare("INSERT INTO coupons (code, percent, min_total, max_uses, once_per_email, expires_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (code) DO NOTHING RETURNING *")
    .get(code, percent, minTotal, maxUses, req.body.oncePerEmail ? 1 : 0, expiresAt);
  if (!coupon) throw bad("That code already exists", { field: "code" });
  await log(req, "coupon.create", code, `${percent}% off${expiresAt ? " · until " + expiresAt : ""}`);
  res.status(201).json({ coupon });
});

r.patch("/coupons/:code", async (req, res) => {
  const c = await db.prepare("SELECT * FROM coupons WHERE code = ?").get(clean(req.params.code, 40));
  if (!c) throw notFound("Coupon not found");
  const active = req.body.active !== undefined ? (req.body.active ? 1 : 0) : c.active;
  const expiresAt = req.body.expiresAt !== undefined ? dateOrNull(req.body.expiresAt, "expiresAt") : c.expires_at;
  const coupon = await db.prepare("UPDATE coupons SET active = ?, expires_at = ? WHERE code = ? RETURNING *").get(active, expiresAt, c.code);
  await log(req, "coupon.update", c.code, active !== c.active ? (active ? "switched on" : "switched off") : `expiry → ${expiresAt || "none"}`);
  res.json({ coupon });
});

r.delete("/coupons/:code", async (req, res) => {
  const c = await db.prepare("SELECT * FROM coupons WHERE code = ?").get(clean(req.params.code, 40));
  if (!c) throw notFound("Coupon not found");
  if (c.code === config.welcomeCoupon.code) throw new HttpError(409, "The newsletter gives out this code — switch it off instead");
  if (c.uses > 0 || await db.prepare("SELECT 1 FROM orders WHERE coupon = ? LIMIT 1").get(c.code))
    throw new HttpError(409, "This code has been used on orders — switch it off instead");
  await db.prepare("DELETE FROM coupons WHERE code = ?").run(c.code);
  await log(req, "coupon.delete", c.code);
  res.json({ ok: true });
});

/* ---------- newsletter ---------- */
r.get("/subscribers", async (_req, res) => res.json({ subscribers: await db.prepare("SELECT email, created_at FROM subscribers ORDER BY id DESC").all() }));

/* ---------- CSV downloads (open in Excel / Google Sheets) ---------- */
const cell = (v) => {
  if (typeof v === "number") return String(v);
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;          // stops spreadsheet formulas sneaking in
  return `"${s.replace(/"/g, '""')}"`;
};
const toCsv = (cols, rows) => "﻿" + [cols.map(([h]) => cell(h)).join(","), ...rows.map((row) => cols.map(([, f]) => cell(f(row))).join(","))].join("\r\n");
const istDate = (t) => (t ? new Date(new Date(t).getTime() + 5.5 * 36e5).toISOString().slice(0, 16).replace("T", " ") : "");

r.get("/export/:what", async (req, res) => {
  const what = req.params.what;
  let csv;
  if (what === "orders") {
    const { sql, args } = orderQuery(req.query);
    const rows = await db.prepare(sql).all(...args);
    const byOrder = new Map();
    for (const i of await db.prepare("SELECT order_id, name, size, fit, qty FROM order_items WHERE order_id = ANY(?) ORDER BY id").all(rows.map((o) => o.id)))
      byOrder.set(i.order_id, [...(byOrder.get(i.order_id) || []), i]);
    csv = toCsv([
      ["Order", (o) => o.no], ["Date (IST)", (o) => istDate(o.created_at)], ["Name", (o) => o.name], ["Email", (o) => o.email],
      ["Phone", (o) => o.phone], ["Address", (o) => [o.line1, o.line2].filter(Boolean).join(", ")], ["City", (o) => o.city],
      ["State", (o) => o.state], ["Pincode", (o) => o.pincode],
      ["Items", (o) => (byOrder.get(o.id) || []).map((i) => `${i.name} (${i.size}, ${i.fit}) x${i.qty}`).join("; ")],
      ["Subtotal", (o) => o.subtotal], ["Shipping", (o) => o.shipping + o.express], ["Discount", (o) => o.discount],
      ["Coupon", (o) => o.coupon || ""], ["Total", (o) => o.total], ["Delivery", (o) => o.delivery], ["Payment", (o) => o.pay.toUpperCase()],
      ["Payment status", (o) => o.payment_status], ["Status", (o) => o.status], ["Courier", (o) => o.courier], ["Tracking no", (o) => o.tracking_no],
      ["Private note", (o) => o.admin_note],
    ], rows);
  } else if (what === "customers") {
    csv = toCsv([["Name", (c) => c.name], ["Email", (c) => c.email], ["Phone", (c) => c.phone], ["Joined", (c) => istDate(c.joined)],
      ["Orders", (c) => c.orders], ["Spent", (c) => c.spent], ["Last order", (c) => istDate(c.lastOrder)]], (await customerList()).filter((c) => c.role === "customer"));
  } else if (what === "subscribers") {
    csv = toCsv([["Email", (s) => s.email], ["Joined", (s) => istDate(s.created_at)]], await db.prepare("SELECT * FROM subscribers ORDER BY id DESC").all());
  } else if (what === "products") {
    csv = toCsv([["No", (p) => p.no], ["Name", (p) => p.name], ["Fabric", (p) => p.cat], ["Fit", (p) => p.fit], ["Price", (p) => p.price], ["MRP", (p) => p.mrp || ""],
      ["Stock", (p) => p.stock], ["Tag", (p) => p.tag || ""], ["In shop", (p) => (p.active ? "yes" : "no")]], await db.prepare("SELECT * FROM products ORDER BY no").all());
  } else throw notFound();
  await log(req, "export", what);
  res.set({ "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="hag-${what}-${new Date().toISOString().slice(0, 10)}.csv"` });
  res.send(csv);
});

/* ---------- settings ---------- */
// seller details printed on invoices
const BUSINESS = { name: "", address: "", gstin: "", phone: "", email: "" };
const businessDetails = () => ({ ...BUSINESS, ...(getSetting("business") || {}) });
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

r.get("/settings", async (req, res) => {
  res.json({
    shipping: config.shipping, lowStockAt: config.lowStockAt, business: businessDetails(),
    me: { name: req.user.name, email: req.user.email },
    payments: { online: config.razorpay.enabled },
    email: mailStatus(), siteUrl: config.siteUrl,
  });
});

/* send a test email to the admin (checks the SMTP settings in .env) */
r.post("/email-test", async (req, res) => {
  if (!mailStatus().enabled) throw bad("Emails are off — add SMTP_HOST and MAIL_FROM to BACKEND/.env, then restart the server");
  const to = clean(req.body.to, 120).toLowerCase() || req.user.email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) throw bad("Enter a valid email");
  const ok = await sendMail(testMail(to));
  if (!ok) throw bad("The email could not be sent — check the SMTP settings in .env (the server log has the reason)");
  await log(req, "settings.email", "Test email", to);
  res.json({ ok: true, to });
});

r.patch("/settings", async (req, res) => {
  const b = req.body || {};
  if (b.shipping) {
    const s = b.shipping;
    const next = {
      freeAbove: int(s.freeAbove, "freeAbove", { min: 0, max: 1e6 }),
      standard: int(s.standard, "standard", { min: 0, max: 10000 }),
      express: int(s.express, "express", { min: 0, max: 10000 }),
      standardDays: int(s.standardDays, "standardDays", { min: 1, max: 30 }),
      expressDays: int(s.expressDays, "expressDays", { min: 1, max: 30 }),
    };
    if (next.expressDays > next.standardDays) throw bad("Express should be faster than standard delivery", { field: "expressDays" });
    await setSetting("shipping", next);
    Object.assign(config.shipping, next);
    await log(req, "settings.shipping", "Shipping", `free above ₹${next.freeAbove} · ₹${next.standard} standard · +₹${next.express} express`);
  }
  if (b.business) {
    const x = b.business;
    const next = {
      name: clean(x.name, 100), address: clean(x.address, 400),
      gstin: clean(x.gstin, 30).toUpperCase().replace(/\s/g, ""),
      phone: clean(x.phone, 20), email: clean(x.email, 120).toLowerCase(),
    };
    // social profile links (footer + menu): full https links only
    for (const k of ["instagram", "x", "pinterest", "youtube"]) {
      const u = clean(x[k], 200);
      if (u && !/^https:\/\/[^\s"<>]+$/.test(u)) throw bad("Social links must start with https://", { field: k });
      next[k] = u;
    }
    if (next.gstin && !GSTIN.test(next.gstin)) throw bad("That GSTIN doesn't look right — it has 15 characters, like 24ABCDE1234F1Z5", { field: "gstin" });
    if (next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(next.email)) throw bad("Enter a valid email", { field: "email" });
    await setSetting("business", next);
    await log(req, "settings.business", "Business details", next.gstin ? `GSTIN ${next.gstin}` : "updated");
  }
  if (b.lowStockAt !== undefined) {
    const lowStockAt = int(b.lowStockAt, "lowStockAt", { min: 0, max: 1000 });
    await setSetting("lowStockAt", lowStockAt);
    config.lowStockAt = lowStockAt;
    await log(req, "settings.stock", "Low-stock alert", `at ${config.lowStockAt} pieces`);
  }
  res.json({ shipping: config.shipping, lowStockAt: config.lowStockAt, business: businessDetails() });
});

/* change the admin's own password (the one in .env is only used the very first time) */
r.post("/password", async (req, res) => {
  const current = typeof req.body.current === "string" ? req.body.current : "";
  const next = typeof req.body.next === "string" ? req.body.next : "";
  if (!(await checkPassword(current, req.user.password_hash))) throw bad("Your current password isn't right", { field: "current" });
  if (next.length < 10 || next.length > 128 || !/\d/.test(next) || !/[a-zA-Z]/.test(next))
    throw bad("Use at least 10 characters with letters and a number", { field: "next" });
  if (next === current) throw bad("Pick a password different from the current one", { field: "next" });
  await db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(await hashPassword(next), req.user.id);
  await log(req, "settings.password", req.user.email, "password changed");
  res.json({ ok: true });
});

/* ---------- catalog: fabrics, sizes, fits ---------- */
r.get("/catalog", async (_req, res) => res.json({ catalog: getCatalog() }));
r.put("/catalog", async (req, res) => {
  const before = getCatalog();
  const catalog = await saveCatalog(req.body.catalog);
  const diff = (a, b, k) => ({ added: b.filter((x) => !a.some((y) => y[k] === x[k])).length, removed: a.filter((x) => !b.some((y) => y[k] === x[k])).length });
  const parts = [["fabric", "fabrics", "key"], ["size", "sizes", "value"], ["fit", "fits", "key"]].map(([one, many, k]) => {
    const d = diff(before[many], catalog[many], k);
    return [d.added && `+${d.added} ${one}`, d.removed && `−${d.removed} ${one}`].filter(Boolean).join(" ");
  }).filter(Boolean);
  await log(req, "catalog.update", "Catalog", parts.join(", ") || "text edited");
  res.json({ catalog });
});

/* ---------- reviews ---------- */
r.get("/reviews", async (req, res) => {
  const st = ["live", "hidden"].includes(req.query.status) ? req.query.status : "";
  const rows = await db.prepare(`SELECT r.*, p.name AS product, p.img FROM reviews r LEFT JOIN products p ON p.id = r.product_id
                           ${st ? "WHERE r.status = ?" : ""} ORDER BY r.id DESC LIMIT 500`).all(...(st ? [st] : []));
  const counts = Object.fromEntries((await db.prepare("SELECT status, COUNT(*) AS n FROM reviews GROUP BY status").all()).map((x) => [x.status, x.n]));
  const top = (await db.prepare("SELECT MAX(id) AS m FROM reviews").get()).m || 0;
  await setSetting("reviewsSeen", top);
  res.json({
    counts,
    reviews: rows.map((x) => ({ id: x.id, productId: x.product_id, product: x.product || x.product_id, img: x.img, name: x.name,
      rating: x.rating, title: x.title, body: x.body, size: x.size, fitFeel: x.fit_feel, photos: JSON.parse(x.photos || "[]"),
      verified: Boolean(x.verified), status: x.status, reply: x.reply, createdAt: x.created_at })),
  });
});
r.patch("/reviews/:id", async (req, res) => {
  const x = await db.prepare("SELECT * FROM reviews WHERE id = ?").get(Number(req.params.id));
  if (!x) throw notFound("Review not found");
  const status = req.body.status !== undefined ? req.body.status : x.status;
  if (!["live", "hidden"].includes(status)) throw bad("Invalid status");
  const reply = req.body.reply !== undefined ? clean(req.body.reply, 600) : x.reply;
  await db.prepare("UPDATE reviews SET status = ?, reply = ? WHERE id = ?").run(status, reply, x.id);
  await log(req, "review.update", `${x.name} · ${x.rating}★`, [status !== x.status && (status === "hidden" ? "hidden" : "shown"), reply !== x.reply && "reply saved"].filter(Boolean).join(", ") || "saved");
  res.json({ ok: true });
});
r.delete("/reviews/:id", async (req, res) => {
  const x = await db.prepare("SELECT * FROM reviews WHERE id = ?").get(Number(req.params.id));
  if (!x) throw notFound("Review not found");
  await db.prepare("DELETE FROM reviews WHERE id = ?").run(x.id);
  await log(req, "review.delete", `${x.name} · ${x.rating}★`);
  res.json({ ok: true });
});

/* ---------- lookbook (lookbook page + home page strip) ---------- */
const LOOK_IMG = /^(\/uploads\/[a-z0-9-]+\.(webp|jpg|png)|assets\/[\w.-]+\.(webp|jpe?g|png))$/;
r.get("/lookbook", async (_req, res) => res.json({ looks: getSetting("lookbook") || [] }));
r.put("/lookbook", async (req, res) => {
  if (!Array.isArray(req.body.looks)) throw bad("Invalid lookbook");
  const ids = new Set((await db.prepare("SELECT id FROM products").all()).map((p) => p.id));
  const looks = req.body.looks.slice(0, 24).map((l, i) => {
    const img = String(l.img || "");
    if (!LOOK_IMG.test(img)) throw bad(`Look ${i + 1}: add a photo`);
    return { img, title: clean(l.title, 60), caption: clean(l.caption, 160),
             products: (Array.isArray(l.products) ? l.products : []).map(String).filter((id) => ids.has(id)).slice(0, 4) };
  });
  await setSetting("lookbook", looks);
  await log(req, "settings.lookbook", "Lookbook", `${looks.length} look${looks.length === 1 ? "" : "s"}`);
  res.json({ looks });
});

/* ---------- activity log ---------- */
r.get("/activity", async (_req, res) => {
  res.json({ activity: await db.prepare("SELECT who, action, target, detail, at FROM admin_log ORDER BY id DESC LIMIT 300").all() });
});

export default r;
