/* when to send which email (see mail.js for the emails themselves) */
import { db } from "../db.js";
import { getOrder, orderOut, guestKey } from "./orders.js";
import { orderSms, smsFor, text } from "./sms.js";
import { invoicePdf } from "./invoice.js";
import { send, orderPlacedMail, newOrderMail, statusMail, statusMailFor, backInStockMail, absUrl } from "./mail.js";

/* opens the tracking view of the order (guests get their private key in the link) */
export const trackUrl = (row) =>
  absUrl(`index.html?track=${encodeURIComponent(row.no)}${row.user_id ? "" : `&key=${guestKey(row)}`}`);

/* a new order: confirmation to the shopper + alert to the shop */
export async function mailOrderPlaced(no) {
  try {
    const row = await getOrder(no), o = await orderOut(row);
    // the shopper's confirmation carries the invoice as a PDF (if the PDF fails, the email still goes, without it)
    const mail = orderPlacedMail(o, trackUrl(row));
    try { mail.attachments = [{ filename: `HAG-invoice-${o.no}.pdf`, content: await invoicePdf(o), contentType: "application/pdf" }]; }
    catch (err) { console.error(`invoice PDF for #${o.no}:`, err.message); }
    send(mail);
    send(newOrderMail(o, absUrl("admin.html#orders")));
    if (smsFor("placed")) text(o.customer.phone, orderSms(o, "placed", trackUrl(row)));
  } catch (err) { console.error("order email:", err.message); }
}

/* shipped / out for delivery / delivered / cancelled (email) — plus a text for any status in SMS_EVENTS */
export async function mailOrderStatus(no) {
  try {
    const row = await getOrder(no), o = await orderOut(row);
    if (smsFor(o.status)) text(o.customer.phone, orderSms(o, o.status, trackUrl(row)));
    if (!statusMailFor(o.status)) return;
    const first = o.items[0];
    send(statusMail(o, trackUrl(row), first ? absUrl(`product.html?id=${encodeURIComponent(first.id)}#reviews`) : null));
  } catch (err) { console.error("status email:", err.message); }
}

/* everyone waiting for a product that is in stock again gets one email */
// (marking and picking happen in one statement, so two at once never email anyone twice)
export async function sendRestockAlerts() {
  try {
    const due = await db.prepare(`UPDATE stock_alerts a SET notified_at = hag_now() FROM products p
                                   WHERE p.id = a.product_id AND a.notified_at IS NULL AND p.stock > 0 AND p.active = 1
                                   RETURNING a.email, a.product_id`).all();
    const product = db.prepare("SELECT * FROM products WHERE id = ?");
    for (const a of due) send(backInStockMail(await product.get(a.product_id), a.email));
    return due.length;
  } catch (err) {
    console.error("restock emails:", err.message);
    return 0;
  }
}
