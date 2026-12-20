/* =========================================================
   Delhivery courier (B2C / Delhivery One API).
   Switched on only when DELHIVERY_TOKEN and DELHIVERY_PICKUP are in .env.
   DELHIVERY_ENV=staging uses Delhivery's test server (ask your Delhivery
   account manager for a staging token first).

   What it does:
     - pincode check at checkout (serviceable? cash on delivery allowed?)
     - book a shipment from the admin → AWB number comes back
     - request a pickup, cancel a shipment, shipping label
     - tracking: every DELHIVERY_SYNC_MINUTES the open shipments are checked
       and the order moves on by itself (Shipped → Out for delivery → Delivered)
   ========================================================= */
import { db, tx } from "../db.js";
import { config } from "../config.js";
import { HttpError } from "./http.js";
import { STATUSES, addEvent } from "./orders.js";
import { mailOrderStatus } from "./notify.js";

const dv = config.delhivery;
const base = () => (dv.staging ? "https://staging-express.delhivery.com" : "https://track.delhivery.com");
export const trackUrl = (awb) => `https://www.delhivery.com/track-v2/package/${encodeURIComponent(awb)}`;

async function call(path, { method = "GET", json, form } = {}) {
  if (!dv.enabled) throw new HttpError(400, "Delhivery isn't set up — add DELHIVERY_TOKEN and DELHIVERY_PICKUP to .env");
  const headers = { Authorization: `Token ${dv.token}`, Accept: "application/json" };
  let body;
  if (json) { headers["Content-Type"] = "application/json"; body = JSON.stringify(json); }
  if (form) { headers["Content-Type"] = "application/x-www-form-urlencoded"; body = new URLSearchParams(form).toString(); }
  let res;
  try {
    res = await fetch(base() + path, { method, headers, body, signal: AbortSignal.timeout(20000) });
  } catch (err) {
    console.error("Delhivery unreachable:", err.message);
    throw new HttpError(502, "Couldn't reach Delhivery — please try again");
  }
  const raw = await res.text();
  let data;
  try { data = JSON.parse(raw); } catch { data = { raw }; }
  if (res.status === 401 || res.status === 403) throw new HttpError(502, "Delhivery refused the token — check DELHIVERY_TOKEN (and DELHIVERY_ENV)");
  if (!res.ok) {
    console.error(`Delhivery ${method} ${path} → ${res.status}`, raw.slice(0, 500));
    throw new HttpError(502, `Delhivery error (${res.status}) — please try again`);
  }
  return data;
}

/* ---------- pincode: can Delhivery deliver here, and is COD allowed? ---------- */
const pinCache = new Map();   // pincode → { at, result }
export async function checkPincode(pin) {
  const hit = pinCache.get(pin);
  if (hit && Date.now() - hit.at < 12 * 36e5) return hit.result;
  const data = await call(`/c/api/pin-codes/json/?filter_codes=${encodeURIComponent(pin)}`);
  const p = data.delivery_codes && data.delivery_codes[0] && data.delivery_codes[0].postal_code;
  const embargo = p && /embargo/i.test(String(p.remarks || ""));
  const result = p
    ? { serviceable: !embargo && (p.pre_paid === "Y" || p.cash === "Y"), prepaid: !embargo && p.pre_paid === "Y", cod: !embargo && p.cash === "Y",
        city: p.city || "", state: p.state_code || "" }
    : { serviceable: false, prepaid: false, cod: false, city: "", state: "" };
  pinCache.set(pin, { at: Date.now(), result });
  return result;
}

/* used when an order is placed: only a clear "no" from Delhivery blocks it —
   if Delhivery can't be reached, the order still goes through */
export async function pincodeProblem(pin, pay) {
  if (!dv.enabled) return null;
  let r;
  try { r = await checkPincode(pin); } catch { return null; }
  if (!r.serviceable) return "Sorry, we can't deliver to this pincode yet";
  if (pay === "cod" && !r.cod) return "Cash on delivery isn't available for this pincode — please pay online";
  if (pay !== "cod" && !r.prepaid) return "Online-paid delivery isn't available for this pincode — please choose Cash on delivery";
  return null;
}

/* ---------- book a shipment ---------- */
export async function createShipment(o, items, { weight, mode }) {
  const cod = o.pay === "cod" && o.payment_status !== "paid";
  const shipment = {
    name: o.name,
    add: [o.line1, o.line2].filter(Boolean).join(", "),
    pin: o.pincode,
    city: o.city,
    state: o.state,
    country: "India",
    phone: o.phone,
    order: o.no,
    payment_mode: cod ? "COD" : "Prepaid",
    cod_amount: cod ? String(o.total) : "0",
    total_amount: String(o.total),
    products_desc: items.map((i) => `${i.name} (${i.size}) x${i.qty}`).join(", ").slice(0, 250),
    quantity: String(items.reduce((n, i) => n + i.qty, 0)),
    weight: String(weight),               // grams
    shipping_mode: mode === "Express" ? "Express" : "Surface",
    seller_name: "HAG",
    waybill: "",                          // empty = Delhivery assigns the AWB
  };
  const data = await call("/api/cmu/create.json", {
    method: "POST",
    form: { format: "json", data: JSON.stringify({ shipments: [shipment], pickup_location: { name: dv.pickup } }) },
  });
  const pkg = data.packages && data.packages[0];
  if (!pkg || !pkg.waybill || (pkg.status && String(pkg.status).toLowerCase() !== "success")) {
    const why = (pkg && [].concat(pkg.remarks || []).join(" ")) || data.rmk || "no AWB returned";
    console.error("Delhivery booking failed:", JSON.stringify(data).slice(0, 800));
    throw new HttpError(400, `Delhivery didn't accept this shipment: ${why}`);
  }
  return String(pkg.waybill);
}

/* ---------- pickup request: the courier comes to collect ---------- */
export async function requestPickup({ date, time, count }) {
  const data = await call("/fm/request/new/", {
    method: "POST",
    json: { pickup_location: dv.pickup, pickup_date: date, pickup_time: time, expected_package_count: count },
  });
  if (data.pickup_id || data.success) return data;
  const why = data.error || data.prepaid || data.message || JSON.stringify(data).slice(0, 200);
  throw new HttpError(400, `Delhivery didn't accept the pickup: ${typeof why === "string" ? why : JSON.stringify(why)}`);
}

/* ---------- cancel a booked shipment (before it's picked up) ---------- */
export async function cancelShipment(awb) {
  const data = await call("/api/p/edit", { method: "POST", json: { waybill: awb, cancellation: "true" } });
  if (data.status === false || data.error) throw new HttpError(400, `Delhivery couldn't cancel ${awb}: ${data.remark || data.error || "refused"}`);
  return data;
}

/* ---------- shipping label (PDF link) ---------- */
export async function labelLink(awb) {
  const data = await call(`/api/p/packing_slip?wbns=${encodeURIComponent(awb)}&pdf=true`);
  const pkg = data.packages && data.packages[0];
  return (pkg && (pkg.pdf_download_link || pkg.pdf_link)) || null;
}

/* ---------- tracking ---------- */
export async function track(awb) {
  const data = await call(`/api/v1/packages/json/?waybill=${encodeURIComponent(awb)}`);
  const s = data.ShipmentData && data.ShipmentData[0] && data.ShipmentData[0].Shipment;
  if (!s) return null;
  const st = s.Status || {};
  return {
    status: String(st.Status || ""),          // Manifested, Not Picked, In Transit, Pending, Dispatched, Delivered, RTO…
    type: String(st.StatusType || ""),        // UD (on its way), DL (delivered), RT (returning), CN (cancelled), PP/PU (pickup)
    at: st.StatusDateTime || null,
    where: String(st.StatusLocation || ""),
    note: String(st.Instructions || ""),
  };
}

/* Delhivery scan → our order step (null = don't move the order) */
function stepFor(t) {
  const s = t.status.toLowerCase();
  if (t.type === "DL" && s.includes("delivered")) return "delivered";
  if (t.type === "UD" && s.includes("dispatched")) return "out_for_delivery";
  if (t.type === "UD" && (s.includes("in transit") || s.includes("pending") || s.includes("reached"))) return "shipped";
  return null;   // manifested / not picked yet / returning / cancelled — admin sees it, order stays
}

/* check one order's shipment and move the order forward if the courier has */
export async function syncOrder(o) {
  if (!dv.enabled || !o.tracking_no || !/delhivery/i.test(o.courier) || o.status === "cancelled" || o.status === "delivered") return o;
  const t = await track(o.tracking_no);
  if (!t) return o;
  const label = [t.status, t.where, t.note].filter(Boolean).join(" · ").slice(0, 200);
  await db.prepare("UPDATE orders SET courier_status = ?, courier_checked_at = hag_now() WHERE id = ?").run(label, o.id);

  const next = stepFor(t);
  const from = STATUSES.indexOf(o.status), to = next ? STATUSES.indexOf(next) : -1;
  if (to > from && o.payment_status !== "pending" && o.payment_status !== "failed") {
    await tx(async () => {
      for (let i = from + 1; i <= to; i++)
        await addEvent(o.id, STATUSES[i], i === to && t.where ? `${STATUSES[i] === "delivered" ? "Delivered" : "Delhivery"} · ${t.where}` : undefined);
      if (next === "delivered" && o.pay === "cod") await db.prepare("UPDATE orders SET payment_status = 'paid' WHERE id = ?").run(o.id);
    });
    mailOrderStatus(o.no);
  }
  return db.prepare("SELECT * FROM orders WHERE id = ?").get(o.id);
}

/* all open Delhivery shipments — runs on a timer */
export async function syncAll() {
  const open = await db.prepare(`SELECT * FROM orders WHERE tracking_no != '' AND lower(courier) LIKE '%delhivery%'
    AND status IN ('confirmed','packed','shipped','out_for_delivery') ORDER BY id LIMIT 300`).all();
  let moved = 0;
  for (const o of open) {
    try { const n = await syncOrder(o); if (n && n.status !== o.status) moved++; }
    catch (err) { console.error(`Delhivery tracking ${o.no}:`, err.message); }
  }
  if (moved) console.log(`Delhivery: ${moved} order${moved > 1 ? "s" : ""} moved on`);
}

export function startTrackingTimer() {
  if (!dv.enabled) return;
  const every = Math.max(5, dv.syncMinutes) * 60e3;
  setTimeout(() => syncAll().catch(() => {}), 60e3);            // shortly after start
  setInterval(() => syncAll().catch(() => {}), every).unref();
}
