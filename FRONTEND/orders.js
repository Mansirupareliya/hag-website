/* =========================================================
   HAG™ — My orders (orders.html)
   Every order of the logged-in customer: current and previous,
   each with its tracking line, courier / AWB and full history.
   Guests are asked to log in, or to track one order by number.
   ========================================================= */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const API = window.HAGAPI;
  const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const day = (t) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const shortDay = (t) => new Date(t).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  const when = (t) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hourCycle: "h12" });

  const SHORT = { placed: "Placed", confirmed: "Confirmed", packed: "Packed", shipped: "Shipped", out_for_delivery: "Out for delivery", delivered: "Delivered", cancelled: "Cancelled" };
  const PAY = { upi: "UPI", card: "Card", cod: "Cash on delivery" };
  const PAY_STATE = { cod: "pay on delivery", pending: "awaiting payment", paid: "paid", failed: "payment failed", refunded: "refunded" };
  const isCurrent = (o) => o.status !== "delivered" && o.status !== "cancelled";

  let orders = [], filter = "all";
  const list = $("#odList");

  /* ---------- load ---------- */
  async function load() {
    const u = window.HAGAccount && window.HAGAccount.current();
    if (!u) return drawGuest();
    try {
      orders = (await API.get("/orders/mine")).orders;
      draw();
    } catch (e) {
      if (e.status === 401) return drawGuest();
      list.innerHTML = `<p class="od-empty">Couldn't load your orders — ${esc(e.message)}. <button type="button" class="od-link" id="odRetry">Try again</button></p>`;
      $("#odRetry").addEventListener("click", load);
    }
  }

  function drawGuest() {
    $("#odTabs").hidden = true;
    list.innerHTML = `
      <div class="hp-card od-guest">
        <h2>Log in to see all your orders</h2>
        <p>Your account keeps every order — current and previous — with live tracking for each one.</p>
        <div class="sg-actions">
          <button class="hp-btn ink" type="button" data-open-account>LOG IN / SIGN UP →</button>
          <button class="hp-btn ghost" type="button" data-track-order>TRACK ONE ORDER WITHOUT LOGIN</button>
        </div>
        <p class="od-hint">Ordered as a guest? Use “Track one order” with your order number and mobile number.</p>
      </div>`;
  }

  /* ---------- list ---------- */
  function draw() {
    const cur = orders.filter(isCurrent), prev = orders.filter((o) => !isCurrent(o));
    $("#cAll").textContent = orders.length;
    $("#cCur").textContent = cur.length;
    $("#cPrev").textContent = prev.length;
    $("#odTabs").hidden = !orders.length;
    $$("#odTabs button").forEach((b) => b.classList.toggle("on", b.dataset.f === filter));

    if (!orders.length) {
      list.innerHTML = `<div class="hp-card od-guest"><h2>No orders yet</h2><p>Your first pair is waiting.</p>
        <div class="sg-actions"><a class="hp-btn ink" href="index.html#collection">SHOP TRACK PANTS →</a></div></div>`;
      return;
    }
    const section = (title, rows, note) => rows.length ? `
      <section class="od-section">
        <h2 class="od-h mono">${title} <span>${rows.length}</span></h2>
        ${rows.map(card).join("")}
      </section>` : filter !== "all" ? `<p class="od-empty">${note}</p>` : "";
    list.innerHTML =
      (filter !== "previous" ? section("CURRENT ORDERS", cur, "Nothing on its way right now.") : "") +
      (filter !== "current" ? section("PREVIOUS ORDERS", prev, "No delivered or cancelled orders yet.") : "");
  }

  /* one order */
  function card(o) {
    const cancelled = o.status === "cancelled";
    const done = o.status === "delivered";
    let at = 0;
    o.steps.forEach((s, n) => { if (s.done) at = n; });
    const deliveredStep = o.steps[o.steps.length - 1];
    const pieces = o.items.reduce((n, i) => n + i.qty, 0);
    const headline = cancelled ? `Cancelled on ${shortDay(o.updatedAt)}`
      : done ? `Delivered on ${shortDay(deliveredStep.at)}`
      : o.status === "out_for_delivery" ? "Arriving today"
      : `Arriving by ${shortDay(o.arrivesBy)}`;

    return `
      <article class="od-card ${cancelled ? "x" : done ? "ok" : "live"}" data-no="${esc(o.no)}">
        <header class="od-top">
          <div>
            <p class="od-no mono">#${esc(o.no)}</p>
            <small>${day(o.createdAt)} · ${pieces} pc · ${inr(o.total)}</small>
          </div>
          <span class="od-badge s-${esc(o.status)}">${SHORT[o.status] || esc(o.status)}</span>
        </header>

        <h3 class="od-head">${headline}</h3>

        <ol class="od-steps ${cancelled ? "x" : ""}" style="--fill:${at / (o.steps.length - 1)}">
          ${o.steps.map((s, n) => `<li class="${s.done ? "done" : ""} ${n === at && !done && !cancelled ? "now" : ""}"><i></i><span>${SHORT[s.status]}</span></li>`).join("")}
        </ol>

        ${o.trackingNo ? `<p class="od-awb mono">${esc(o.courier || "Courier")} · AWB <b>${esc(o.trackingNo)}</b>
          ${o.trackUrl ? `<a href="${esc(o.trackUrl)}" target="_blank" rel="noopener">TRACK ON DELHIVERY ↗</a>` : ""}</p>` : ""}

        <div class="od-items">
          ${o.items.map((i) => {
            const [base, colour] = i.name.split(" — ");
            return `<a class="od-item" href="product.html?id=${encodeURIComponent(i.id)}">
              <span class="od-img"><img src="${esc(i.img)}" alt="" loading="lazy" />${i.qty > 1 ? `<b>${i.qty}</b>` : ""}</span>
              <span><strong>${esc(base)}</strong><small>${esc(colour || "")}${colour ? " · " : ""}${esc(i.size)} · ${esc(i.fit)}</small></span>
              <em>${inr(i.price * i.qty)}</em></a>`;
          }).join("")}
        </div>

        <details class="od-more">
          <summary class="mono">FULL TRACKING &amp; DETAILS</summary>
          <ol class="od-timeline">
            ${o.steps.map((s) => `<li class="${s.done ? "done" : ""}">
              <b>${SHORT[s.status]}</b>
              <p>${s.done ? esc(s.note) : "&nbsp;"}</p>
              <time>${s.done ? when(s.at) : cancelled ? "—" : "Expected " + shortDay(s.expected)}</time></li>`).join("")}
            ${cancelled ? `<li class="done x"><b>Cancelled</b><p>${esc((o.events.find((e) => e.status === "cancelled") || {}).note || "")}</p><time>${when(o.updatedAt)}</time></li>` : ""}
          </ol>
          <div class="od-info">
            <div><small class="mono">DELIVERING TO</small>
              <p><b>${esc(o.customer.name)}</b><br />${esc(o.address.line1)}${o.address.line2 ? ", " + esc(o.address.line2) : ""}<br />
                ${esc(o.address.city)}, ${esc(o.address.state)} – ${esc(o.address.pincode)}<br />+91 ${esc(o.customer.phone)}</p></div>
            <div><small class="mono">PAYMENT</small>
              <p><b>${PAY[o.pay] || esc(o.pay)}</b> · ${PAY_STATE[o.paymentStatus] || esc(o.paymentStatus)}</p>
              <div class="od-sum"><span>Subtotal</span><span>${inr(o.subtotal)}</span></div>
              <div class="od-sum"><span>Shipping</span><span>${o.shipping ? inr(o.shipping) : "Free"}</span></div>
              ${o.express ? `<div class="od-sum"><span>Express</span><span>${inr(o.express)}</span></div>` : ""}
              ${o.discount ? `<div class="od-sum"><span>Discount (${esc(o.coupon)})</span><span>−${inr(o.discount)}</span></div>` : ""}
              <div class="od-sum total"><span>Total</span><b>${inr(o.total)}</b></div></div>
          </div>
        </details>

        <footer class="od-actions">
          <a class="od-link" href="contact.html?topic=order">Need help with this order?</a>
          ${o.canCancel ? `<button type="button" class="od-cancel" data-cancel="${esc(o.no)}">Cancel order</button>` : ""}
        </footer>
      </article>`;
  }

  /* ---------- actions ---------- */
  $("#odTabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (!b) return;
    filter = b.dataset.f;
    draw();
  });

  list.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-cancel]");
    if (!b) return;
    if (b.dataset.sure !== "1") {                          // ask once: tap again to confirm
      b.dataset.sure = "1"; b.textContent = "Tap again to cancel";
      clearTimeout(b.t); b.t = setTimeout(() => { b.dataset.sure = ""; b.textContent = "Cancel order"; }, 4000);
      return;
    }
    clearTimeout(b.t);
    b.disabled = true; b.textContent = "Cancelling…";
    try {
      const { order } = await API.post(`/orders/${encodeURIComponent(b.dataset.cancel)}/cancel`);
      orders = orders.map((x) => (x.no === order.no ? order : x));
      draw();
    } catch (err) {
      b.disabled = false; b.dataset.sure = ""; b.textContent = err.message;
    }
  });

  // log in ([data-open-account], help.js) and track-one-order ([data-track-order], account.js) open the account drawer;
  // reload when the login changes
  addEventListener("hag:user", load);
  // fresh tracking when the shopper comes back to the tab
  document.addEventListener("visibilitychange", () => { if (!document.hidden && orders.length) load(); });

  load();
})();
