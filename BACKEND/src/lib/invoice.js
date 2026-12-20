/* =========================================================
   Invoice PDF for one order — attached to the order
   confirmation email. Same content as FRONTEND/invoice.html
   (seller details come from admin → Settings → Business details).
   Amounts are written "Rs." because the built-in PDF fonts
   have no ₹ sign.
   ========================================================= */
import PDFDocument from "pdfkit";
import fs from "node:fs";
import path from "node:path";
import { FRONTEND_DIR } from "../config.js";
import { getSetting } from "../db.js";

const LOGO_PNG = path.join(FRONTEND_DIR, "assets", "hag-logo-white.png");
const INK = "#0b0b0b", MUTED = "#6b6b64", LINE = "#dcdcd4", LIME = "#D7FF3A";
const PAY = { cod: "Cash on delivery", upi: "UPI", card: "Card" };
const PAID = { cod: "To be collected", pending: "Awaiting payment", paid: "Paid", failed: "Payment failed", refunded: "Refunded" };

const rs = (n) => "Rs. " + Number(n || 0).toLocaleString("en-IN");
const date = (t) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

/* resolves to the PDF as a Buffer */
export function invoicePdf(o) {
  return new Promise((resolve, reject) => {
    const biz = getSetting("business") || {};
    const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: `HAG Invoice #${o.no}`, Author: biz.name || "HAG" } });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const L = 40, R = doc.page.width - 40, W = R - L;

    /* ---- black header: logo + document title ---- */
    doc.rect(0, 0, doc.page.width, 96).fill(INK);
    if (fs.existsSync(LOGO_PNG)) doc.image(LOGO_PNG, L, 36, { height: 22 });
    else doc.font("Helvetica-Bold").fontSize(26).fillColor("#fff").text("HAG", L, 34);
    doc.font("Helvetica-Bold").fontSize(20).fillColor("#fff")
      .text(biz.gstin ? "TAX INVOICE" : "INVOICE", L, 30, { width: W, align: "right" });
    doc.font("Helvetica").fontSize(11).fillColor(LIME).text(`#${o.no}  ·  ${date(o.createdAt)}`, L, 56, { width: W, align: "right" });

    /* ---- seller ---- */
    let y = 116;
    const seller = [biz.name, biz.address, biz.gstin ? `GSTIN: ${biz.gstin}` : "", [biz.phone, biz.email].filter(Boolean).join(" · ")]
      .filter(Boolean).join("\n") || "HAG™ — wide-leg stripe track pants";
    doc.font("Helvetica").fontSize(9.5).fillColor(MUTED).text(seller, L, y, { width: W / 2 });
    doc.font("Helvetica-Bold").fontSize(9).fillColor(INK)
      .text(`${o.delivery === "express" ? "EXPRESS" : "STANDARD"} DELIVERY`, L, y, { width: W, align: "right" });
    y = Math.max(doc.y, y + 14) + 18;

    /* ---- bill to / contact / payment ---- */
    const a = o.address, col = W / 3;
    const block = (x, label, body) => {
      doc.font("Helvetica-Bold").fontSize(8).fillColor(MUTED).text(label.toUpperCase(), x, y, { width: col - 12, characterSpacing: 1 });
      doc.font("Helvetica").fontSize(10).fillColor(INK).text(body, x, y + 14, { width: col - 12, lineGap: 2 });
      return doc.y;
    };
    const bottom = Math.max(
      block(L, "Bill & ship to", [o.customer.name, a.line1, a.line2, `${a.city}, ${a.state} – ${a.pincode}`].filter(Boolean).join("\n")),
      block(L + col, "Contact", `${o.customer.email}\n+91 ${o.customer.phone}`),
      block(L + 2 * col, "Payment", `${PAY[o.pay] || o.pay}\n${PAID[o.paymentStatus] || o.paymentStatus}`
        + (o.pay === "cod" && o.paymentStatus === "cod" ? `: ${rs(o.total)}` : "")),
    );
    y = bottom + 22;

    /* ---- items table ---- */
    const cols = [
      { k: "Item", x: L, w: 210 }, { k: "Size", x: L + 210, w: 50 }, { k: "Fit", x: L + 260, w: 70 },
      { k: "Qty", x: L + 330, w: 35, align: "center" }, { k: "Price", x: L + 365, w: 75, align: "right" },
      { k: "Amount", x: L + 440, w: W - 440, align: "right" },
    ];
    doc.rect(L, y, W, 22).fill("#f0f0ea");
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor(INK);
    for (const c of cols) doc.text(c.k.toUpperCase(), c.x + 6, y + 7, { width: c.w - 12, align: c.align || "left", characterSpacing: .6 });
    y += 30;

    for (const i of o.items) {
      if (y > doc.page.height - 200) { doc.addPage(); y = 50; }
      const cells = [null, i.size, i.fit, String(i.qty), rs(i.price), rs(i.price * i.qty)];
      doc.font("Helvetica-Bold").fontSize(10).fillColor(INK).text(i.name, L + 6, y, { width: 198 });
      if (i.cat) doc.font("Helvetica").fontSize(8.5).fillColor(MUTED).text(i.cat, L + 6, doc.y + 1, { width: 198 });
      const rowEnd = doc.y;
      doc.font("Helvetica").fontSize(10).fillColor(INK);
      cols.forEach((c, n) => { if (n) doc.text(cells[n], c.x + 6, y, { width: c.w - 12, align: c.align || "left" }); });
      y = Math.max(rowEnd, y + 14) + 8;
      doc.moveTo(L, y).lineTo(R, y).lineWidth(.6).strokeColor(LINE).stroke();
      y += 10;
    }

    /* ---- totals ---- */
    const sumX = L + W - 220;
    const line = (k, v, strong) => {
      doc.font(strong ? "Helvetica-Bold" : "Helvetica").fontSize(strong ? 12 : 10).fillColor(strong ? INK : MUTED)
        .text(k, sumX, y, { width: 120 });
      doc.fillColor(INK).text(v, sumX + 120, y, { width: 100, align: "right" });
      y += strong ? 22 : 17;
    };
    y += 4;
    line("Subtotal", rs(o.subtotal));
    line("Shipping", o.shipping ? rs(o.shipping) : "Free");
    if (o.express) line("Express delivery", rs(o.express));
    if (o.discount) line(`Discount${o.coupon ? ` (${o.coupon})` : ""}`, "- " + rs(o.discount));
    doc.moveTo(sumX, y).lineTo(R, y).lineWidth(1).strokeColor(INK).stroke();
    y += 8;
    line("Total", rs(o.total), true);

    /* ---- notes + footer ---- */
    y += 18;
    doc.font("Helvetica").fontSize(9).fillColor(MUTED)
      .text(`Prices include all taxes${biz.gstin ? " (GST)" : ""}. Thank you for shopping with HAG™ — define your style, own your identity.`, L, y, { width: W });
    const pieces = o.items.reduce((s, i) => s + i.qty, 0);
    doc.page.margins.bottom = 0;              // the footer sits in the margin: don't let it start a new page
    const fy = doc.page.height - 50;
    doc.moveTo(L, fy - 8).lineTo(R, fy - 8).lineWidth(.6).strokeColor(LINE).stroke();
    doc.fontSize(8.5).fillColor(MUTED)
      .text(`${biz.name || "HAG™"}${biz.gstin ? " · GSTIN " + biz.gstin : ""}`, L, fy, { width: W / 2, lineBreak: false })
      .text(`Order #${o.no} · ${pieces} piece${pieces > 1 ? "s" : ""}`, L + W / 2, fy, { width: W / 2, align: "right", lineBreak: false });

    doc.end();
  });
}
