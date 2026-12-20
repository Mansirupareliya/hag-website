/* /api/orders + /api/payments */
import crypto from "node:crypto";
import { Router } from "express";
import { db } from "../db.js";
import { config } from "../config.js";
import { requireUser } from "../lib/auth.js";
import { HttpError, bad, notFound, email, phone, text, oneOf, clean } from "../lib/http.js";
import { createOrder, cancelOrder, getOrder, orderOut, addEvent, guestKey } from "../lib/orders.js";
import { mailOrderPlaced, mailOrderStatus, sendRestockAlerts } from "../lib/notify.js";
import { createRazorpayOrder, findPaidPayment, signatureOk } from "../lib/razorpay.js";
import { checkPincode, pincodeProblem } from "../lib/delhivery.js";

const r = Router();

const INDIAN_STATES = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand",
  "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha",
  "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];

/* only the owner (or an admin) may see an order; guests get a one-time key for theirs */
function canSee(req, o, key) {
  if (req.user && (req.user.role === "admin" || o.user_id === req.user.id)) return true;
  return Boolean(key) && o.user_id === null && key === guestKey(o);
}

/* ---------- can we deliver to this pincode? (checkout asks as soon as it's typed) ---------- */
r.get("/pincode/:pin", async (req, res) => {
  const pin = String(req.params.pin);
  if (!/^[1-9]\d{5}$/.test(pin)) throw bad("Enter a 6-digit pincode", { field: "pincode" });
  if (!config.delhivery.enabled) return res.json({ checked: false });
  try { res.json({ checked: true, ...(await checkPincode(pin)) }); }
  catch { res.json({ checked: false }); }       // courier unreachable: don't block the shopper
});

/* ---------- place an order ---------- */
r.post("/orders", async (req, res) => {
  const b = req.body || {};
  const c = b.customer || {}, a = b.address || {};
  const customer = {
    name: text(c.name, "name", { min: 2, max: 80, label: "name" }),
    email: email(c.email),
    phone: phone(c.phone),
  };
  const address = {
    line1: text(a.line1, "line1", { min: 4, max: 160, label: "address" }),
    line2: clean(a.line2, 160),
    city: text(a.city, "city", { min: 2, max: 60, label: "city" }),
    state: oneOf(a.state, INDIAN_STATES, "state"),
    pincode: /^[1-9]\d{5}$/.test(String(a.pincode)) ? String(a.pincode) : (() => { throw bad("Enter a 6-digit pincode", { field: "pincode" }); })(),
  };
  const delivery = oneOf(b.delivery, ["standard", "express"], "delivery");
  const pay = oneOf(b.pay, ["upi", "card", "cod"], "payment method");
  if (pay !== "cod" && !config.razorpay.enabled) throw bad("Online payment isn't set up yet — please choose Cash on delivery", { field: "pay" });
  const noDelivery = await pincodeProblem(address.pincode, pay);
  if (noDelivery) throw bad(noDelivery, { field: /pay|Cash/.test(noDelivery) ? "pay" : "pincode" });

  const order = await createOrder({ user: req.user, customer, address, delivery, pay, items: b.items, couponCode: clean(b.coupon, 40).toUpperCase() || null });

  let razorpay = null;
  if (pay !== "cod") {
    try {
      const rp = await createRazorpayOrder({ amount: order.total, receipt: order.no });
      await db.prepare("UPDATE orders SET razorpay_order_id = ? WHERE id = ?").run(rp.id, order.id);
      razorpay = { keyId: config.razorpay.keyId, orderId: rp.id, amount: rp.amount, currency: rp.currency };
    } catch (err) {
      await cancelOrder(order, "Payment could not be started.");
      throw err;
    }
  }
  if (pay === "cod") mailOrderPlaced(order.no);           // online orders: once the payment is confirmed
  res.status(201).json({ order: await orderOut(await getOrder(order.no)), razorpay, key: order.user_id ? null : guestKey(order) });
});

/* ---------- confirm an online payment ---------- */
r.post("/payments/verify", async (req, res) => {
  const o = await getOrder(clean(req.body.orderNo, 20));
  if (!canSee(req, o, req.body.key)) throw notFound("Order not found");
  if (o.payment_status === "paid") return res.json({ order: await orderOut(o), paid: true });

  // 1) the browser brought Razorpay's signed reply
  let paymentId = null;
  if (req.body.razorpay_signature) {
    const ok = o.razorpay_order_id === req.body.razorpay_order_id && signatureOk({
      orderId: req.body.razorpay_order_id, paymentId: req.body.razorpay_payment_id, signature: req.body.razorpay_signature,
    });
    if (ok) paymentId = clean(req.body.razorpay_payment_id, 60);
  }
  // 2) otherwise (popup closed, bank redirect, lost connection…) ask Razorpay directly
  if (!paymentId && o.razorpay_order_id) {
    const p = await findPaidPayment(o.razorpay_order_id, o.total);
    if (p) paymentId = p.id;
  }

  if (!paymentId) {
    // only a forged / mismatched signature counts as failed; "not paid yet" leaves the order waiting
    if (req.body.razorpay_signature) {
      await db.prepare("UPDATE orders SET payment_status = 'failed' WHERE id = ? AND payment_status = 'pending'").run(o.id);
      throw new HttpError(400, "We couldn't confirm this payment. If money was taken, it will be refunded.");
    }
    return res.json({ order: await orderOut(o), paid: false });
  }
  await markPaid(o, paymentId);
  res.json({ order: await orderOut(await getOrder(o.no)), paid: true });
});

/* only the first confirmation counts (a double click or a retry can't add the event or the email twice) */
async function markPaid(o, paymentId) {
  const { changes } = await db.prepare("UPDATE orders SET payment_status = 'paid', razorpay_payment_id = ? WHERE id = ? AND payment_status != 'paid'")
    .run(paymentId, o.id);
  if (changes) {
    await addEvent(o.id, "confirmed", "Payment received.");
    mailOrderPlaced(o.no);
  }
}

/* ---------- my orders ---------- */
r.get("/orders/mine", requireUser, async (req, res) => {
  const rows = await db.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC").all(req.user.id);
  res.json({ orders: await Promise.all(rows.map(orderOut)) });
});

/* ---------- track an order without logging in: order number + the mobile number it was placed with ---------- */
r.post("/orders/lookup", async (req, res) => {
  const no = clean(req.body.no, 20).toUpperCase().replace(/^#/, "");
  const digits = String(req.body.phone || "").replace(/\D/g, "").slice(-10);
  if (!no) throw bad("Enter your order number", { field: "no" });
  if (digits.length !== 10) throw bad("Enter the 10-digit mobile number used for the order", { field: "phone" });
  const o = await db.prepare("SELECT * FROM orders WHERE upper(no) = ?").get(no.startsWith("HAG-") ? no : "HAG-" + no);
  // one message for both "no such order" and "wrong phone", so order numbers can't be probed
  if (!o || String(o.phone).replace(/\D/g, "").slice(-10) !== digits) throw notFound("We couldn't find an order with that number and mobile — check both and try again");
  res.json({ order: await orderOut(o), key: o.user_id ? null : guestKey(o) });
});

r.get("/orders/:no", async (req, res) => {
  const o = await getOrder(clean(req.params.no, 20));
  if (!canSee(req, o, req.query.key)) throw notFound("Order not found");
  res.json({ order: await orderOut(o) });
});

r.post("/orders/:no/cancel", requireUser, async (req, res) => {
  const o = await getOrder(clean(req.params.no, 20));
  if (!canSee(req, o)) throw notFound("Order not found");
  const done = await cancelOrder(o, "Cancelled by you.");
  mailOrderStatus(o.no);
  sendRestockAlerts();
  res.json({ order: await orderOut(done) });
});

export default r;
