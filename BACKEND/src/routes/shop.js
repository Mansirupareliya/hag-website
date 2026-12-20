/* /api — products, shop settings, newsletter, coupon check */
import { Router } from "express";
import { db, getSetting } from "../db.js";
import { config } from "../config.js";
import { notFound, email, clean, text, bad } from "../lib/http.js";
import { getSizeChart } from "../lib/sizechart.js";
import { couponFor } from "../lib/orders.js";
import { getCatalog } from "../lib/catalog.js";
import { ratingsByProduct } from "./community.js";

const r = Router();

export const productOut = (p) => {
  let images = [];
  try { images = JSON.parse(p.images || "[]"); } catch {}
  if (!images.length) images = [p.img];
  return {
    id: p.id, no: p.no, name: p.name, cat: p.cat, color: p.color, price: p.price,
    mrp: p.mrp && p.mrp > p.price ? p.mrp : null,
    stock: p.stock, tag: p.tag, img: images[0], images, fit: p.fit, description: p.description || "",
    active: Boolean(p.active),
  };
};

r.get("/config", (_req, res) => {
  res.json({
    shipping: config.shipping,
    catalog: getCatalog(),
    sizeChart: getSizeChart(),
    contact: publicContact(),
    lowStockAt: config.lowStockAt,
    lookbook: getSetting("lookbook") || [],
    payments: { online: config.razorpay.enabled, keyId: config.razorpay.enabled ? config.razorpay.keyId : null },
  });
});

/* the seller's name / email / phone / address from admin → Settings (shown on the Contact page) */
function publicContact() {
  const b = getSetting("business") || {};
  return { name: b.name || "", email: b.email || "", phone: b.phone || "", address: b.address || "",
           social: { instagram: b.instagram || "", x: b.x || "", pinterest: b.pinterest || "", youtube: b.youtube || "" } };
}

/* contact form → admin → Messages */
export const TOPICS = ["Order & delivery", "Return / exchange", "Size help", "Product question", "Wholesale / collab", "Something else"];
r.post("/contact", async (req, res) => {
  const b = req.body || {};
  if (clean(b.website, 50)) return res.status(201).json({ ok: true });     // hidden field only bots fill in
  const name = text(b.name, "name", { min: 2, max: 80, label: "name" });
  const mail = email(b.email);
  const phone = clean(b.phone, 20).replace(/[^\d+ ]/g, "");
  const topic = TOPICS.includes(b.topic) ? b.topic : "Something else";
  const orderNo = clean(b.orderNo, 20).toUpperCase().replace(/[^A-Z0-9#-]/g, "");
  const message = text(b.message, "message", { min: 10, max: 2000, label: "message (at least 10 characters)" });
  if ((message.match(/https?:\/\//gi) || []).length > 3) throw bad("Please remove the links from your message", { field: "message" });
  await db.prepare("INSERT INTO messages (name, email, phone, topic, order_no, message, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(name, mail, phone, topic, orderNo, message, req.user ? req.user.id : null);
  res.status(201).json({ ok: true });
});

r.get("/products", async (_req, res) => {
  const rating = await ratingsByProduct();
  res.json({ products: (await db.prepare("SELECT * FROM products WHERE active = 1 ORDER BY no").all())
    .map((p) => ({ ...productOut(p), rating: rating[p.id] || null })) });
});

r.get("/products/:id", async (req, res) => {
  const p = await db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(clean(req.params.id, 120));
  if (!p) throw notFound("Product not found");
  res.json({ product: productOut(p) });
});

r.post("/newsletter", async (req, res) => {
  const mail = email(req.body.email);
  const { changes } = await db.prepare("INSERT INTO subscribers (email) VALUES (?) ON CONFLICT (email) DO NOTHING").run(mail);
  res.status(changes ? 201 : 200).json({ ok: true, already: !changes, coupon: config.welcomeCoupon.code, percent: config.welcomeCoupon.percent });
});

/* checkout asks this when the shopper types a promo code */
r.post("/coupons/check", async (req, res) => {
  const code = clean(req.body.code, 40).toUpperCase();
  const subtotal = Number(req.body.subtotal) || 0;
  const mail = clean(req.body.email, 254).toLowerCase();
  const { coupon, discount } = await couponFor(code, subtotal, mail);
  res.json({ code: coupon.code, percent: coupon.percent, discount });
});

export default r;
