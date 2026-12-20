/* HAG™ — printable invoice / packing slip for one order (opened from the admin) */
(() => {
  const params = new URLSearchParams(location.search);
  const no = params.get("no") || "";
  const slip = params.get("slip") === "1";
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
  const date = (t) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const PAY = { cod: "Cash on delivery", upi: "UPI", card: "Card" };
  const PAID = { cod: "To be collected", pending: "Awaiting payment", paid: "Paid", failed: "Payment failed", refunded: "Refunded" };

  $("#print").addEventListener("click", () => print());
  const other = new URLSearchParams({ no, ...(slip ? {} : { slip: "1" }) });
  $("#swap").href = "invoice.html?" + other;
  $("#swap").textContent = slip ? "Invoice" : "Packing slip";

  Promise.all([HAGAPI.get(`/admin/orders/${encodeURIComponent(no)}`), HAGAPI.get("/admin/settings").catch(() => ({}))]).then(([{ order: o }, st]) => {
    const biz = st.business || {};
    const title = slip ? "PACKING SLIP" : biz.gstin ? "TAX INVOICE" : "INVOICE";
    // seller block: whatever the admin filled in under Settings → Business details
    const seller = [
      biz.name ? `<b>${esc(biz.name)}</b>` : "",
      biz.address ? esc(biz.address).replace(/\n/g, "<br />") : "",
      biz.gstin && !slip ? `GSTIN: <b>${esc(biz.gstin)}</b>` : "",
      [biz.phone, biz.email].filter(Boolean).map(esc).join(" · "),
    ].filter(Boolean).join("<br />") || "Wide-leg stripe track pants";
    const contact = [biz.phone, biz.email].filter(Boolean).map(esc).join(" · ") || esc(location.host);
    document.title = `HAG™ — ${slip ? "Packing slip" : "Invoice"} #${o.no}`;
    const a = o.address;
    const addr = `${esc(o.customer.name)}<br />${esc(a.line1)}${a.line2 ? "<br />" + esc(a.line2) : ""}<br />${esc(a.city)}, ${esc(a.state)} – ${esc(a.pincode)}<br />+91 ${esc(o.customer.phone)}`;
    const pieces = o.items.reduce((s, i) => s + i.qty, 0);

    $("#sheet").innerHTML = `
      <div class="top">
        <div><div class="logo"><img src="assets/hag-logo.svg" alt="HAG" /><sup>™</sup></div><p class="seller">${seller}</p></div>
        <div class="doc"><h1>${title}</h1><div class="big">#${esc(o.no)}</div>
          <p style="margin:6px 0 8px">${date(o.createdAt)}</p><span class="tag">${o.delivery === "express" ? "EXPRESS" : "STANDARD"} DELIVERY</span></div>
      </div>

      <div class="meta">
        <div><small>${slip ? "Ship to" : "Bill & ship to"}</small><p>${addr}</p></div>
        <div><small>Contact</small><p>${esc(o.customer.email)}<br />+91 ${esc(o.customer.phone)}</p></div>
        <div><small>Payment</small><p>${PAY[o.pay] || esc(o.pay)}<br /><b>${PAID[o.paymentStatus] || esc(o.paymentStatus)}${o.pay === "cod" && o.paymentStatus === "cod" ? ": " + inr(o.total) : ""}</b>
          ${o.courier ? `<br /><br /><small>Courier</small><br />${esc(o.courier)} ${esc(o.trackingNo)}` : ""}</p></div>
      </div>

      <table>
        <thead><tr>${slip ? '<th class="c">✓</th>' : ""}<th>Item</th><th>Size</th><th>Fit</th><th class="c">Qty</th>${slip ? "" : '<th class="r">Price</th><th class="r">Amount</th>'}</tr></thead>
        <tbody>${o.items.map((i) => `<tr>${slip ? '<td class="c"><span class="box"></span></td>' : ""}
          <td><b>${esc(i.name)}</b><small>${esc(i.cat)}</small></td><td>${esc(i.size)}</td><td>${esc(i.fit)}</td><td class="c">${i.qty}</td>
          ${slip ? "" : `<td class="r">${inr(i.price)}</td><td class="r">${inr(i.price * i.qty)}</td>`}</tr>`).join("")}</tbody>
      </table>

      ${slip ? `<p style="margin-top:16px"><b>${pieces} piece${pieces > 1 ? "s" : ""}</b> in this parcel.</p>
        ${o.pay === "cod" && o.paymentStatus === "cod" ? `<div class="notes"><span class="big">COLLECT ${inr(o.total)} CASH</span></div>` : ""}`
      : `<div class="sum">
          <div><span>Subtotal</span><span>${inr(o.subtotal)}</span></div>
          <div><span>Shipping</span><span>${o.shipping ? inr(o.shipping) : "Free"}</span></div>
          ${o.express ? `<div><span>Express delivery</span><span>${inr(o.express)}</span></div>` : ""}
          ${o.discount ? `<div><span>Discount (${esc(o.coupon)})</span><span>−${inr(o.discount)}</span></div>` : ""}
          <div class="total"><span>Total</span><b>${inr(o.total)}</b></div>
        </div>`}

      <div class="notes">${slip ? `Thank you for wearing HAG™. Questions about your order? ${contact !== esc(location.host) ? "Reach us at " + contact + "." : "Just reply to your order email."}`
        : `Prices include all taxes${biz.gstin ? " (GST)" : ""}. Thank you for shopping with HAG™ — define your style, own your identity.`}</div>
      <div class="foot"><span>${biz.name ? esc(biz.name) : "HAG™"}${biz.gstin && !slip ? " · GSTIN " + esc(biz.gstin) : ""}</span><span>Order #${esc(o.no)} · ${pieces} piece${pieces > 1 ? "s" : ""}</span></div>`;
  }).catch((e) => {
    $("#sheet").innerHTML = `<p class="err">${esc(e.status === 401 || e.status === 403 ? "Please log in to the admin dashboard first." : e.message)}</p>`;
  });
})();
