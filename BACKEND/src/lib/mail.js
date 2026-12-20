/* =========================================================
   Emails — order confirmation, shipping updates, back-in-stock
   alerts and the "new order" note to the shop.
   Works only when SMTP_HOST + MAIL_FROM are set in .env; without
   them every email is skipped (and noted in the server log).
   Sending never blocks or breaks an order: failures are logged.
   ========================================================= */
import nodemailer from "nodemailer";
import fs from "node:fs";
import path from "node:path";
import { config, FRONTEND_DIR } from "../config.js";
import { getSetting } from "../db.js";

const LOGO_PNG = path.join(FRONTEND_DIR, "assets", "hag-logo-white.png");   // white HAG logo for the black email header
const LOGO_CID = "hag-logo@hag";

let transport = null;
const transporter = () => transport ||= nodemailer.createTransport({
  host: config.mail.host, port: config.mail.port, secure: config.mail.port === 465,
  auth: config.mail.user ? { user: config.mail.user, pass: config.mail.pass } : undefined,
});

export const mailStatus = () => ({ enabled: config.mail.enabled, from: config.mail.enabled ? config.mail.from : "", notify: shopEmail() });

/* where "new order" alerts go: ORDER_ALERT_EMAIL → business email (admin → Settings) → admin login email */
export function shopEmail() {
  return config.mail.notify || (getSetting("business") || {}).email || config.admin.email || "";
}

export async function sendMail({ to, subject, html, text, attachments: extra = [] }) {
  if (!to) return false;
  if (!config.mail.enabled) {
    console.log(`✉  (emails off) would send to ${to}: ${subject}${extra.length ? ` + ${extra.map((a) => a.filename).join(", ")}` : ""}`);
    return false;
  }
  try {
    // the logo travels inside the email (Gmail and others don't show SVG or images from localhost)
    const attachments = html.includes(`cid:${LOGO_CID}`) && fs.existsSync(LOGO_PNG)
      ? [{ filename: "hag-logo.png", path: LOGO_PNG, cid: LOGO_CID }, ...extra] : extra;
    await transporter().sendMail({ from: config.mail.from, to, subject, html, text: text || toText(html), attachments });
    return true;
  } catch (err) {
    console.error(`✉  email to ${to} failed: ${err.message}`);
    return false;
  }
}
/* fire and forget: used inside requests so a slow mail server never delays the shopper */
export const send = (msg) => { sendMail(msg).catch(() => {}); };

/* ---------- building blocks ---------- */
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const day = (t) => new Date(t).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const abs = (u) => (/^https?:/.test(u) ? u : `${config.siteUrl}/${String(u).replace(/^\//, "")}`);
const toText = (html) => html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<br\s*\/?>/g, "\n").replace(/<\/(p|tr|h1|h2|div)>/g, "\n")
  .replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/\n{3,}/g, "\n\n").trim();

const button = (href, label) =>
  `<a href="${esc(href)}" style="display:inline-block;background:#D7FF3A;color:#0b0b0b;text-decoration:none;font:700 13px/1 Arial,sans-serif;letter-spacing:.08em;padding:15px 26px;border-radius:10px">${esc(label)} →</a>`;

function layout(kicker, title, body) {
  const biz = getSetting("business") || {};
  const foot = [biz.name || "HAG™", biz.email, biz.phone].filter(Boolean).map(esc).join(" · ");
  return `<!DOCTYPE html><html><body style="margin:0;background:#eeeee8;padding:28px 12px;font-family:Arial,Helvetica,sans-serif;color:#0b0b0b">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fafaf6;border-radius:14px;overflow:hidden">
    <tr><td style="background:#0b0b0b;padding:22px 28px"><img src="cid:${LOGO_CID}" alt="HAG™" width="150" height="20" style="display:inline-block;border:0;vertical-align:top" /><sup style="font:700 10px/1 Arial,sans-serif;color:#fff;margin-left:3px">™</sup></td></tr>
    <tr><td style="padding:30px 28px 8px">
      <p style="margin:0 0 8px;font:700 11px/1 Arial,sans-serif;letter-spacing:.16em;color:#7a7a72">${esc(kicker)}</p>
      <h1 style="margin:0 0 18px;font:900 30px/1.05 Impact,Arial Black,sans-serif;text-transform:uppercase">${esc(title)}</h1>
      ${body}
    </td></tr>
    <tr><td style="padding:22px 28px 28px;font:12px/1.6 Arial,sans-serif;color:#7a7a72;border-top:1px solid #e4e4dc">
      ${foot}<br />HAG — DEFINE YOUR STYLE, OWN YOUR IDENTITY.
    </td></tr>
  </table></td></tr></table></body></html>`;
}

function itemsTable(o) {
  const rows = o.items.map((i) => `<tr>
      <td style="padding:10px 0;border-bottom:1px solid #e4e4dc;font:14px/1.4 Arial,sans-serif"><b>${esc(i.name)}</b><br /><span style="color:#7a7a72;font-size:12px">Size ${esc(i.size)} · ${esc(i.fit)} · Qty ${i.qty}</span></td>
      <td align="right" style="padding:10px 0;border-bottom:1px solid #e4e4dc;font:700 14px Arial,sans-serif;white-space:nowrap">${inr(i.price * i.qty)}</td></tr>`).join("");
  const line = (k, v, strong) => `<tr><td style="padding:4px 0;font:${strong ? "700 15px" : "13px"} Arial,sans-serif;color:${strong ? "#0b0b0b" : "#55554f"}">${k}</td><td align="right" style="padding:4px 0;font:${strong ? "700 15px" : "13px"} Arial,sans-serif">${v}</td></tr>`;
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:6px 0 4px">${rows}</table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:8px 0 18px">
      ${line("Subtotal", inr(o.subtotal))}
      ${o.discount ? line(`Discount${o.coupon ? " (" + esc(o.coupon) + ")" : ""}`, "−" + inr(o.discount)) : ""}
      ${line("Shipping", o.shipping ? inr(o.shipping) : "Free")}
      ${o.express ? line("Express delivery", inr(o.express)) : ""}
      ${line("Total", inr(o.total), true)}
    </table>`;
}
const address = (o) => {
  const a = o.address;
  return `<p style="margin:0 0 20px;font:13px/1.6 Arial,sans-serif;color:#55554f"><b style="color:#0b0b0b">Delivering to</b><br />${esc(o.customer.name)} · ${esc(o.customer.phone)}<br />
    ${esc(a.line1)}${a.line2 ? ", " + esc(a.line2) : ""}<br />${esc(a.city)}, ${esc(a.state)} – ${esc(a.pincode)}</p>`;
};
const PAY = { cod: "Cash on delivery", upi: "UPI", card: "Card" };

/* ---------- the emails ---------- */
export function orderPlacedMail(o, trackUrl) {
  const first = o.customer.name.split(" ")[0];
  return {
    to: o.customer.email,
    subject: `Order confirmed ✦ #${o.no} — HAG™`,
    html: layout(`ORDER #${o.no}`, `Thanks, ${first}!`, `
      <p style="margin:0 0 18px;font:15px/1.6 Arial,sans-serif">Your order is in. We'll pack it at the HAG studio and email you again when it ships.
        <br /><b>Expected by ${day(o.arrivesBy)}</b> · ${PAY[o.pay]}${o.pay === "cod" ? ` — keep ${inr(o.total)} ready` : ""}.
        <br /><span style="color:#55554f">Your invoice is attached to this email (PDF).</span></p>
      ${itemsTable(o)}${address(o)}
      <p style="margin:0 0 26px">${button(trackUrl, "TRACK YOUR ORDER")}</p>`),
  };
}

export function newOrderMail(o, adminUrl) {
  return {
    to: shopEmail(),
    subject: `New order #${o.no} · ${inr(o.total)} · ${o.customer.name}`,
    html: layout("NEW ORDER", `#${o.no} · ${inr(o.total)}`, `
      <p style="margin:0 0 16px;font:14px/1.6 Arial,sans-serif"><b>${esc(o.customer.name)}</b> · ${esc(o.customer.email)} · ${esc(o.customer.phone)}<br />
        ${PAY[o.pay]} · ${o.delivery === "express" ? "EXPRESS" : "Standard"} delivery</p>
      ${itemsTable(o)}${address(o)}
      <p style="margin:0 0 26px">${button(adminUrl, "OPEN IN ADMIN")}</p>`),
  };
}

const STATUS_MAIL = {
  shipped: ["Your order has shipped", "It's on its way! Your HAG pair has left the studio."],
  out_for_delivery: ["Arriving today", "Your order is out for delivery — keep your phone close."],
  delivered: ["Delivered ✦", "Your order has been delivered. Enjoy your new pair — and tag us when you wear it."],
  cancelled: ["Order cancelled", "Your order has been cancelled."],
};
export const statusMailFor = (status) => Boolean(STATUS_MAIL[status]);
export function statusMail(o, trackUrl, reviewUrl) {
  const [title, lead] = STATUS_MAIL[o.status];
  const refund = o.status === "cancelled" && o.paymentStatus === "refunded"
    ? `<p style="margin:0 0 18px;font:14px/1.6 Arial,sans-serif">Your payment of <b>${inr(o.total)}</b> will be refunded to the original payment method within 5–7 working days.</p>` : "";
  const courier = o.status === "shipped" && (o.courier || o.trackingNo)
    ? `<p style="margin:0 0 18px;padding:14px 16px;background:#fff;border-radius:10px;font:14px/1.6 Arial,sans-serif">Courier: <b>${esc(o.courier || "—")}</b><br />Tracking (AWB) no: <b>${esc(o.trackingNo || "—")}</b></p>` : "";
  return {
    to: o.customer.email,
    subject: `${title} — order #${o.no} · HAG™`,
    html: layout(`ORDER #${o.no}`, title, `
      <p style="margin:0 0 18px;font:15px/1.6 Arial,sans-serif">${lead}</p>${courier}${refund}
      ${o.status === "cancelled" ? itemsTable(o) : ""}
      <p style="margin:0 0 26px">${o.status === "delivered" && reviewUrl ? button(reviewUrl, "WRITE A REVIEW") : button(trackUrl, o.status === "cancelled" ? "SEE ORDER" : "TRACK YOUR ORDER")}</p>`),
  };
}

export function backInStockMail(p, email) {
  const url = abs(`product.html?id=${encodeURIComponent(p.id)}`);
  return {
    to: email,
    subject: `Back in stock: ${p.name} — HAG™`,
    html: layout("BACK IN STOCK", "It's back.", `
      <p style="margin:0 0 18px;font:15px/1.6 Arial,sans-serif">You asked us to tell you — <b>${esc(p.name)}</b> is available again. Popular sizes go fast.</p>
      <p style="margin:0 0 22px"><img src="${esc(abs(p.img))}" alt="" width="240" style="border-radius:10px;max-width:100%" /></p>
      <p style="margin:0 0 26px">${button(url, `SHOP NOW · ${inr(p.price)}`)}</p>`),
  };
}

export function testMail(to) {
  return { to, subject: "Test email from your HAG™ shop", html: layout("ALL SET", "Emails work ✦", `
    <p style="margin:0 0 26px;font:15px/1.6 Arial,sans-serif">If you can read this, your shop can send order confirmations, shipping updates and back-in-stock alerts.</p>`) };
}

export { abs as absUrl };
