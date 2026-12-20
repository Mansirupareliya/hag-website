/* =========================================================
   Order text messages (SMS) — order placed, packed, and any other
   status listed in SMS_EVENTS. Two providers are supported:
     fast2sms  https://www.fast2sms.com  (India, "Quick SMS" route — no DLT template needed)
     twilio    https://www.twilio.com
     android   free — texts go out from your own phone's SIM through the
               "SMS Gateway for Android" app (https://sms-gate.app)
   With no provider set in .env, messages are only printed to the console.
   ========================================================= */
import { config } from "../config.js";

const rs = (n) => `Rs.${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const firstName = (name) => String(name || "").trim().split(/\s+/)[0] || "there";

/* "Oversized Tee (M) x1 Rs.1,299, Cargo Pant (32) x2 Rs.4,998 +1 more" */
function itemsLine(items, max = 3) {
  const list = items.slice(0, max).map((i) =>
    `${i.name}${i.size ? ` (${i.size})` : ""} x${i.qty} ${rs(i.price * i.qty)}`);
  if (items.length > max) list.push(`+${items.length - max} more`);
  return list.join(", ");
}

/* how the order is paid, in words the shopper understands */
function payLine(o) {
  if (o.pay === "cod" && o.paymentStatus !== "paid") return `Cash on Delivery - please keep ${rs(o.total)} ready`;
  if (o.paymentStatus === "refunded") return `Paid online - ${rs(o.total)} will be refunded in 5-7 working days`;
  return `Paid online (${rs(o.total)} received)`;
}

const HEAD = {
  placed: (o) => `your order #${o.no} is placed. Thank you for shopping with HAG!`,
  confirmed: (o) => `your order #${o.no} is confirmed.`,
  packed: (o) => `your order #${o.no} is packed and ready to ship!`,
  shipped: (o) => `your order #${o.no} has shipped${o.courier ? ` via ${o.courier}` : ""}${o.trackingNo ? ` (AWB ${o.trackingNo})` : ""}.`,
  out_for_delivery: (o) => `your order #${o.no} is out for delivery today. Keep your phone close.`,
  delivered: (o) => `your order #${o.no} has been delivered. Enjoy!`,
  cancelled: (o) => `your order #${o.no} has been cancelled.`,
};

/* the text for one order event (o = orderOut(...)), or null if that event has no SMS */
export function orderSms(o, event, trackUrl) {
  const head = HEAD[event];
  if (!head) return null;
  const lines = [`HAG: Hi ${firstName(o.customer.name)}, ${head(o)}`, `Items: ${itemsLine(o.items)}`];
  if (o.discount > 0) lines.push(`Discount: -${rs(o.discount)}`);
  if (o.shipping + (o.express || 0) > 0) lines.push(`Shipping: ${rs(o.shipping + (o.express || 0))}`);
  lines.push(`Total: ${rs(o.total)}`, `Payment: ${payLine(o)}`);
  if (trackUrl && event !== "cancelled") lines.push(`Track: ${trackUrl}`);
  return lines.join("\n");
}

export const smsFor = (event) => config.sms.events.includes(event);

/* 10-digit Indian mobile → the form each provider wants */
const digits = (p) => String(p || "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");

async function viaFast2sms(to, body) {
  const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
    method: "POST",
    headers: { authorization: config.sms.fast2smsKey, "content-type": "application/json" },
    body: JSON.stringify({ route: "q", message: body, language: "english", flash: 0, numbers: to }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.return !== true) throw new Error(Array.isArray(data.message) ? data.message.join(" ") : data.message || `HTTP ${res.status}`);
}

async function viaTwilio(to, body) {
  const { twilioSid: sid, twilioToken: token, twilioFrom: from } = config.sms;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}` },
    body: new URLSearchParams({ To: `+91${to}`, From: from, Body: body }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || `HTTP ${res.status}`);
  }
}

/* your own Android phone, via the SMS Gateway app's cloud server (free; uses your SIM's SMS pack) */
async function viaAndroid(to, body) {
  const { androidUser: user, androidPass: pass, androidUrl: url } = config.sms;
  const res = await fetch(`${url}/message`, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`, "content-type": "application/json" },
    body: JSON.stringify({ message: body, phoneNumbers: [`+91${to}`] }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || `HTTP ${res.status}`);
  }
}

const SENDERS = { fast2sms: viaFast2sms, twilio: viaTwilio, android: viaAndroid };

export async function sendSms(phone, body) {
  const to = digits(phone);
  if (!body || !/^[6-9]\d{9}$/.test(to)) return false;
  if (!config.sms.enabled) { console.log(`✆  (SMS off) would text ${to}:\n${body}`); return false; }
  try {
    await (SENDERS[config.sms.provider] || viaFast2sms)(to, body);
    return true;
  } catch (err) {
    console.error(`✆  SMS to ${to} failed: ${err.message}`);
    return false;
  }
}

/* fire and forget, like emails: a slow SMS service never delays the shopper or the admin */
export const text = (phone, body) => { sendSms(phone, body).catch(() => {}); };
