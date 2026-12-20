/* =========================================================
   Orders: prices are always worked out here on the server from
   the database — never trusted from the browser.
   ========================================================= */
import crypto from "node:crypto";
import { db, tx } from "../db.js";
import { config } from "../config.js";
import { HttpError, bad, notFound } from "./http.js";
import { getCatalog } from "./catalog.js";

export const STATUSES = ["placed", "confirmed", "packed", "shipped", "out_for_delivery", "delivered"];
export const STATUS_LABEL = {
  placed: "ORDER PLACED", confirmed: "CONFIRMED", packed: "PACKED", shipped: "SHIPPED",
  out_for_delivery: "OUT FOR DELIVERY", delivered: "DELIVERED", cancelled: "CANCELLED",
};
const STATUS_NOTE = {
  placed: "We've received your order.",
  confirmed: "Your order is confirmed.",
  packed: "Checked and packed at the HAG studio.",
  shipped: "Handed over to our courier partner.",
  out_for_delivery: "With your delivery partner — arriving today.",
  delivered: "Delivered. Enjoy your new pair ✦",
  cancelled: "This order was cancelled.",
};

/* ---------- coupons ---------- */
// today's date in India (coupons run until the end of their expiry day)
export const todayIST = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
export async function couponFor(code, subtotal, email) {
  if (!code) throw bad("Enter a promo code", { field: "coupon" });
  const c = await db.prepare("SELECT * FROM coupons WHERE code = ? AND active = 1").get(code);
  if (!c) throw bad("This promo code isn't valid", { field: "coupon" });
  if (c.max_uses !== null && c.uses >= c.max_uses) throw bad("This promo code has been used up", { field: "coupon" });
  if (c.expires_at && c.expires_at < todayIST()) throw bad("This promo code has expired", { field: "coupon" });
  if (subtotal < c.min_total) throw bad(`Add items worth ₹${c.min_total.toLocaleString("en-IN")} to use this code`, { field: "coupon" });
  if (c.once_per_email && email &&
      await db.prepare("SELECT 1 FROM orders WHERE coupon = ? AND email = ? AND status != 'cancelled'").get(c.code, email))
    throw bad("You've already used this code", { field: "coupon" });
  return { coupon: c, discount: Math.round((subtotal * c.percent) / 100) };
}

/* ---------- price a bag ---------- */
export async function priceBag(items, { delivery, couponCode, email }) {
  if (!Array.isArray(items) || !items.length) throw bad("Your bag is empty");
  if (items.length > 30) throw bad("Too many items in one order");
  const getP = db.prepare("SELECT * FROM products WHERE id = ? AND active = 1");
  const catalog = getCatalog();
  const SIZES = catalog.sizes.map((s) => s.value), FITS = catalog.fits.map((f) => f.name);
  const merged = new Map();
  for (const it of items) {
    const p = await getP.get(String(it.id || "").slice(0, 120));
    if (!p) throw bad("A product in your bag is no longer available");
    const size = SIZES.includes(it.size) ? it.size : null;
    const fit = FITS.includes(it.fit) ? it.fit : null;
    const qty = Number(it.qty);
    if (!size || !fit || !Number.isInteger(qty) || qty < 1 || qty > 10) throw bad("Please check the size, fit and quantity in your bag");
    const key = `${p.id}|${size}|${fit}`;
    const line = merged.get(key) || { product: p, size, fit, qty: 0 };
    line.qty += qty;
    merged.set(key, line);
  }
  const lines = [...merged.values()];
  // stock check across all lines of the same product
  const need = new Map();
  lines.forEach((l) => need.set(l.product.id, (need.get(l.product.id) || 0) + l.qty));
  for (const [id, qty] of need) {
    const p = lines.find((l) => l.product.id === id).product;
    if (p.stock < qty) throw new HttpError(409, p.stock ? `Only ${p.stock} left of ${p.name}` : `${p.name} is sold out`, { product: id });
  }
  const subtotal = lines.reduce((s, l) => s + l.product.price * l.qty, 0);
  const shipping = subtotal >= config.shipping.freeAbove ? 0 : config.shipping.standard;
  const express = delivery === "express" ? config.shipping.express : 0;
  let discount = 0, coupon = null;
  if (couponCode) {
    const c = await couponFor(couponCode, subtotal, email);
    discount = c.discount;
    coupon = c.coupon.code;
  }
  return { lines, need, subtotal, shipping, express, discount, coupon, total: subtotal + shipping + express - discount };
}

async function newOrderNo() {
  for (;;) {
    const no = "HAG-" + crypto.randomBytes(4).toString("hex").toUpperCase().slice(0, 7);
    if (!(await db.prepare("SELECT 1 FROM orders WHERE no = ?").get(no))) return no;
  }
}

export async function addEvent(orderId, status, note = STATUS_NOTE[status] || "") {
  await db.prepare("INSERT INTO order_events (order_id, status, note) VALUES (?, ?, ?)").run(orderId, status, note);
  await db.prepare("UPDATE orders SET status = ?, updated_at = hag_now() WHERE id = ?").run(status, orderId);
}

/* ---------- create (stock is reserved straight away) ---------- */
export function createOrder({ user, customer, address, delivery, pay, items, couponCode }) {
  return tx(async () => {
    const priced = await priceBag(items, { delivery, couponCode, email: customer.email });
    const no = await newOrderNo();
    const paymentStatus = pay === "cod" ? "cod" : "pending";
    const { id } = await db.prepare(`
      INSERT INTO orders (no, user_id, name, email, phone, line1, line2, city, state, pincode, delivery, pay,
                          payment_status, subtotal, shipping, express, discount, coupon, total, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'placed') RETURNING id`).get(
      no, user ? user.id : null, customer.name, customer.email, customer.phone,
      address.line1, address.line2, address.city, address.state, address.pincode, delivery, pay,
      paymentStatus, priced.subtotal, priced.shipping, priced.express, priced.discount, priced.coupon, priced.total);

    const insItem = db.prepare(`INSERT INTO order_items (order_id, product_id, name, cat, img, size, fit, qty, price)
                                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const l of priced.lines) await insItem.run(id, l.product.id, l.product.name, l.product.cat, l.product.img, l.size, l.fit, l.qty, l.product.price);
    // stock and coupon uses are checked again in the same statement that changes them (safe with many shoppers at once)
    const dec = db.prepare("UPDATE products SET stock = stock - ?, updated_at = hag_now() WHERE id = ? AND stock >= ?");
    for (const [pid, qty] of priced.need) if (!(await dec.run(qty, pid, qty)).changes) throw new HttpError(409, "Stock just changed — please try again");
    if (priced.coupon && !(await db.prepare("UPDATE coupons SET uses = uses + 1 WHERE code = ? AND (max_uses IS NULL OR uses < max_uses)").run(priced.coupon)).changes)
      throw bad("This promo code has been used up", { field: "coupon" });

    await addEvent(id, "placed");
    if (pay === "cod") await addEvent(id, "confirmed", "Cash on delivery confirmed.");
    return getOrder(no);
  });
}

/* guests (no account) get a private key for their order — used in the tracking link */
export const guestKey = (o) => crypto.createHmac("sha256", config.jwtSecret).update(`guest:${o.no}:${o.email}`).digest("hex").slice(0, 32);

/* ---------- cancel (puts the stock back) ---------- */
export function cancelOrder(order, note = "This order was cancelled.") {
  if (["shipped", "out_for_delivery", "delivered", "cancelled"].includes(order.status))
    throw bad(order.status === "cancelled" ? "This order is already cancelled" : "This order has already shipped and can't be cancelled");
  return tx(async () => {
    // lock the order row and look again, so the same order can't be cancelled twice at once
    const fresh = await db.prepare("SELECT status FROM orders WHERE id = ? FOR UPDATE").get(order.id);
    if (!fresh || fresh.status === "cancelled") throw bad("This order is already cancelled");
    const inc = db.prepare("UPDATE products SET stock = stock + ?, updated_at = hag_now() WHERE id = ?");
    for (const i of await db.prepare("SELECT product_id, qty FROM order_items WHERE order_id = ?").all(order.id)) await inc.run(i.qty, i.product_id);
    if (order.coupon) await db.prepare("UPDATE coupons SET uses = GREATEST(uses - 1, 0) WHERE code = ?").run(order.coupon);
    if (order.payment_status === "paid") await db.prepare("UPDATE orders SET payment_status = 'refunded' WHERE id = ?").run(order.id);
    await addEvent(order.id, "cancelled", note);
    return getOrder(order.no);
  });
}

/* ---------- read ---------- */
export async function getOrder(no) {
  const o = await db.prepare("SELECT * FROM orders WHERE no = ?").get(no);
  if (!o) throw notFound("Order not found");
  return o;
}

/* what the shopper (or admin) sees */
export async function orderOut(o) {
  const items = await db.prepare("SELECT product_id AS id, name, cat, img, size, fit, qty, price FROM order_items WHERE order_id = ? ORDER BY id").all(o.id);
  const events = await db.prepare("SELECT status, note, at FROM order_events WHERE order_id = ? ORDER BY id").all(o.id);

  // expected dates for the steps that haven't happened yet
  const t0 = new Date(o.created_at).getTime(), H = 36e5, D = 24 * H;
  const fast = o.delivery === "express";
  const end = t0 + (fast ? config.shipping.expressDays : config.shipping.standardDays) * D;
  const expected = {
    placed: t0, confirmed: t0 + 0.5 * H, packed: t0 + (fast ? 5 * H : D), shipped: t0 + (fast ? 10 * H : 2 * D),
    out_for_delivery: end - 9 * H, delivered: end,
  };
  const happened = new Map(events.map((e) => [e.status, e]));
  const cancelled = o.status === "cancelled";
  const reached = cancelled ? -1 : STATUSES.indexOf(o.status);
  const steps = STATUSES.map((s, i) => {
    const e = happened.get(s);
    return { status: s, label: STATUS_LABEL[s], note: e ? e.note : STATUS_NOTE[s], done: i <= reached || Boolean(e && cancelled),
             at: e ? e.at : null, expected: new Date(expected[s]).toISOString() };
  });

  return {
    no: o.no, status: o.status, statusLabel: STATUS_LABEL[o.status], createdAt: o.created_at, updatedAt: o.updated_at,
    customer: { name: o.name, email: o.email, phone: o.phone },
    address: { line1: o.line1, line2: o.line2, city: o.city, state: o.state, pincode: o.pincode },
    delivery: o.delivery, pay: o.pay, paymentStatus: o.payment_status,
    subtotal: o.subtotal, shipping: o.shipping, express: o.express, discount: o.discount, coupon: o.coupon, total: o.total,
    courier: o.courier, trackingNo: o.tracking_no,
    trackUrl: o.tracking_no && /delhivery/i.test(o.courier) ? `https://www.delhivery.com/track-v2/package/${encodeURIComponent(o.tracking_no)}` : null,
    arrivesBy: new Date(end).toISOString(),
    canCancel: ["placed", "confirmed", "packed"].includes(o.status),
    items, events, steps,
  };
}
