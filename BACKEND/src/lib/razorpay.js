/* =========================================================
   Razorpay (UPI / cards). Switched on only when RAZORPAY_KEY_ID and
   RAZORPAY_KEY_SECRET are in .env. Use test keys (rzp_test_…) first.
   ========================================================= */
import crypto from "node:crypto";
import { config } from "../config.js";
import { HttpError } from "./http.js";

export async function createRazorpayOrder({ amount, receipt }) {
  const { keyId, keySecret } = config.razorpay;
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64"),
    },
    body: JSON.stringify({ amount: amount * 100, currency: "INR", receipt }),   // paise
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("Razorpay order failed:", data);
    throw new HttpError(502, "Couldn't start the payment — please try again");
  }
  return data;   // { id: "order_…", amount, currency, … }
}

/* ask Razorpay itself whether an order has been paid — used when the browser didn't
   report back (popup closed, connection lost, bank redirect). Returns the payment or null. */
export async function findPaidPayment(orderId, amountRupees) {
  if (!orderId || !config.razorpay.enabled) return null;
  const { keyId, keySecret } = config.razorpay;
  const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`, {
    headers: { Authorization: "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64") },
  });
  if (!res.ok) {
    console.error("Razorpay payment lookup failed:", res.status, await res.text().catch(() => ""));
    return null;
  }
  const { items = [] } = await res.json().catch(() => ({}));
  return items.find((p) => (p.status === "captured" || p.status === "authorized") && p.amount === amountRupees * 100) || null;
}

/* the signature Razorpay sends back must match — otherwise it isn't a real payment */
export function signatureOk({ orderId, paymentId, signature }) {
  if (!orderId || !paymentId || !signature) return false;
  const expected = crypto.createHmac("sha256", config.razorpay.keySecret).update(`${orderId}|${paymentId}`).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
