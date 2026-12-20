/* =========================================================
   HAG™ — Admin dashboard (admin.html)
   Log in with the ADMIN_EMAIL / ADMIN_PASSWORD from BACKEND/.env
   (then change the password in Settings).
   ========================================================= */
(() => {
  const API = window.HAGAPI;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const day = (t) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const time = (t) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hourCycle: "h12" });
  const ago = (t) => {
    const s = (Date.now() - new Date(t)) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + " min ago";
    if (s < 86400) return Math.floor(s / 3600) + " h ago";
    if (s < 7 * 86400) return Math.floor(s / 86400) + " d ago";
    return day(t);
  };

  const STATUSES = ["placed", "confirmed", "packed", "shipped", "out_for_delivery", "delivered"];
  const LABEL = { placed: "Placed", confirmed: "Confirmed", packed: "Packed", shipped: "Shipped", out_for_delivery: "Out for delivery", delivered: "Delivered", cancelled: "Cancelled" };
  const PAY = { cod: "COD", pending: "Awaiting payment", paid: "Paid", failed: "Payment failed", refunded: "Refunded" };
  const PAY_METHOD = { cod: "Cash on delivery", upi: "UPI", card: "Card" };
  const badge = (s) => `<span class="ad-badge st-${s}">${LABEL[s] || s}</span>`;
  const payBadge = (s) => `<span class="ad-badge pay-${s}">${PAY[s] || s}</span>`;

  function toast(msg, bad) {
    const t = $("#toast");
    t.textContent = msg;
    t.className = "ad-toast show" + (bad ? " bad" : "");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (t.className = "ad-toast"), 3200);
  }
  // two-click confirm for anything that can't be undone
  function sure(btn, label) {
    if (btn.dataset.sure === "1") return true;
    btn.dataset.sure = "1";
    const old = btn.textContent;
    btn.textContent = label;
    setTimeout(() => { btn.dataset.sure = ""; btn.textContent = old; }, 4000);
    return false;
  }
  const fieldError = (form, err) => {
    $$(".ad-field.bad", form).forEach((x) => x.classList.remove("bad"));
    if (err.field && form[err.field]) { const box = form[err.field].closest(".ad-field"); if (box) box.classList.add("bad"); }
  };

  /* ---------- login ---------- */
  let me = null;
  async function boot() {
    let user = null;
    try { user = (await API.get("/auth/me")).user; } catch (e) {}
    if (user && user.role === "admin") return start(user);
    $("#login").hidden = false;
    $("#app").hidden = true;
    if (user) $("#loginError").textContent = `${user.email} is a customer account — log in with the admin account.`;
  }
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget, err = $("#loginError");
    err.textContent = "";
    try {
      const { user } = await API.post("/auth/login", { email: f.email.value.trim(), password: f.password.value, remember: false });
      if (user.role !== "admin") { await API.post("/auth/logout"); err.textContent = "This account isn't an admin."; return; }
      f.reset();
      start(user);
    } catch (ex) { err.textContent = ex.message; }
  });
  $("#logout").addEventListener("click", async () => {
    await API.post("/auth/logout").catch(() => {});
    localStorage.removeItem("hagUser");
    location.reload();
  });

  function start(user) {
    me = user;
    $("#login").hidden = true;
    $("#app").hidden = false;
    $("#meName").textContent = user.name;
    show(location.hash.slice(1) || "overview");
    pulse();
  }

  /* ---------- views ---------- */
  const loaders = { overview, orders, products, catalog: catalogView, customers, messages, reviews, lookbook, coupons, subscribers, settings, activity };
  function show(view) {
    if (!loaders[view]) view = "overview";
    $$("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
    const nb = $(`#nav [data-view="${view}"]`).cloneNode(true);
    nb.querySelectorAll("i, b").forEach((x) => x.remove());
    $("#where").textContent = nb.textContent.trim();
    menu(false);
    $$(".ad-view").forEach((v) => (v.hidden = v.dataset.view !== view));
    history.replaceState(null, "", "#" + view);
    loaders[view]();
  }
  $("#nav").addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (b) show(b.dataset.view); });
  // phone / tablet menu
  function menu(open) {
    document.body.classList.toggle("nav-open", open);
    $("#burger").setAttribute("aria-expanded", open);
  }
  $("#burger").addEventListener("click", () => menu(!document.body.classList.contains("nav-open")));
  addEventListener("keydown", (e) => { if (e.key === "Escape") menu(false); });
  matchMedia("(min-width: 901px)").addEventListener("change", (m) => m.matches && menu(false));
  document.addEventListener("click", (e) => { if (e.target.closest("[data-refresh]")) overview(); });
  document.addEventListener("click", (e) => { const g = e.target.closest("[data-goto]"); if (g) { closeDrawer(); show(g.dataset.goto); } });
  const fail = (box) => (err) => { $(box).innerHTML = `<p class="ad-empty">${esc(err.message)}</p>`; if (err.status === 401) boot(); };
  const segment = (id, key, onChange) => $(id).addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    $$(`${id} button`).forEach((x) => x.classList.toggle("on", x === b));
    onChange(b.dataset[key]);
  });

  /* ---------- new-order alert: checks once a minute ---------- */
  let lastSeen;
  async function pulse() {
    try {
      const p = await API.get("/admin/pulse");
      $("#navToShip").textContent = p.toShip || "";
      $("#navMsgs").textContent = p.newMessages || "";
      $("#navReviews").textContent = p.newReviews || "";
      if (p.last) {
        if (lastSeen && lastSeen !== p.last.no) {
          toast(`New order ✦ #${p.last.no} · ${p.last.name} · ${inr(p.last.total)}`);
          document.title = "● New order — HAG™ Admin";
          const v = $(".ad-view:not([hidden])").dataset.view;
          if (v === "overview" || v === "orders") loaders[v]();
        }
        lastSeen = p.last.no;
      }
    } catch (e) { if (e.status === 401) return boot(); }
    clearTimeout(pulse.t);
    pulse.t = setTimeout(pulse, 60000);
  }
  addEventListener("focus", () => { document.title = "HAG™ — Admin"; });

  /* ---------- overview ---------- */
  let days = 7;
  segment("#range", "days", (d) => { days = Number(d); overview(); });

  const change = (now, before) => {
    if (!before) return now ? `<em class="up">new</em>` : "";
    const pct = Math.round(((now - before) / before) * 100);
    return `<em class="${pct >= 0 ? "up" : "down"}">${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct)}%</em>`;
  };
  // horizontal bars, e.g. sales by fabric
  const bars = (rows, { label = (r) => r.key, value = (r) => r.revenue, text = (r) => inr(r.revenue) } = {}) => {
    if (!rows.length) return `<p class="ad-empty sm">No sales in this period yet.</p>`;
    const max = Math.max(1, ...rows.map(value));
    return rows.map((r) => `<div class="ad-hbar"><span>${esc(label(r))}</span><i><b style="width:${(value(r) / max) * 100}%"></b></i><small>${text(r)}</small></div>`).join("");
  };

  async function overview() {
    try {
      const s = await API.get(`/admin/stats?days=${days}`);
      const h = new Date().getHours();
      $("#hello").textContent = `${h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"}, ${me ? me.name.split(" ")[0] : ""} — here's the last ${days} days.`;
      $("#navToShip").textContent = s.toShip || "";
      $("#navLow").textContent = s.lowStock.length || "";
      const P = s.period;
      $("#stats").innerHTML = [
        ["REVENUE", inr(P.revenue), change(P.revenue, s.prev.revenue), true],
        ["ORDERS", P.orders, change(P.orders, s.prev.orders)],
        ["AVG. ORDER", inr(P.aov), ""],
        ["PIECES SOLD", P.pieces, ""],
        ["TO SHIP", s.toShip, s.toShip ? `<em class="warn">needs you</em>` : ""],
        ["REPEAT BUYERS", s.repeatRate + "%", `<em>${s.customers} accounts</em>`],
      ].map(([k, v, c, lime]) => `<div class="ad-stat${lime ? " lime" : ""}"><small>${k}</small><b>${v}</b>${c || ""}</div>`).join("");

      // sales chart for the chosen range
      const list = [...Array(days)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - days + 1 + i); return d.toISOString().slice(0, 10); });
      const by = new Map(s.series.map((r) => [r.day, r]));
      const max = Math.max(1, ...s.series.map((r) => r.revenue));
      const every = days === 7 ? 1 : days === 30 ? 5 : 15;
      $("#chartHint").textContent = `${inr(P.revenue)} · ${P.orders} orders${P.discounts ? ` · ${inr(P.discounts)} in discounts` : ""}`;
      $("#chart").className = "ad-chart" + (days > 7 ? " dense" : "");
      $("#chart").innerHTML = list.map((d, i) => {
        const r = by.get(d) || { orders: 0, revenue: 0 };
        const dt = new Date(d);
        const lab = days === 7 ? dt.toLocaleDateString("en-IN", { weekday: "short" }) : dt.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
        return `<div class="ad-bar" title="${day(d)} — ${r.orders} orders · ${inr(r.revenue)}"><span style="--h:${(r.revenue / max) * 100}%">${days === 7 ? `<em>${r.revenue ? inr(r.revenue) : ""}</em>` : ""}</span><small>${(days - 1 - i) % every === 0 ? lab : ""}</small></div>`;
      }).join("");

      // to-do list
      const st = Object.fromEntries(s.byStatus.map((x) => [x.status, x.n]));
      const todo = [
        [st.placed, "new order(s) to confirm", "orders", "placed"],
        [st.confirmed, "order(s) to pack", "orders", "confirmed"],
        [st.packed, "order(s) to hand to the courier", "orders", "packed"],
        [s.lowStock.filter((p) => p.stock === 0).length, "product(s) sold out", "products", "out"],
        [s.lowStock.filter((p) => p.stock > 0).length, `product(s) at ${s.lowStockAt} or fewer pieces`, "products", "low"],
      ].filter(([n]) => n);
      $("#todo").innerHTML = todo.length
        ? todo.map(([n, txt, view, f]) => `<button class="ad-todo" data-todo="${view}" data-f="${f}"><b>${n}</b><span>${txt}</span><i>→</i></button>`).join("")
        : `<p class="ad-empty sm">All caught up ✦</p>`;

      $("#topProducts").innerHTML = s.topProducts.length
        ? s.topProducts.map((p, i) => `<div class="ad-top"><span class="ad-rank">${i + 1}</span><img src="${esc(p.img)}" alt="" /><div><b>${esc(p.name)}</b><small>${p.qty} sold · ${inr(p.revenue)}</small></div></div>`).join("")
        : `<p class="ad-empty sm">No sales in this period yet.</p>`;
      await loadCatalog();
      $("#byFabric").innerHTML = bars(s.byFabric, { label: (r) => fabricName(r.key), text: (r) => `${inr(r.revenue)} · ${r.qty} pcs` });
      const known = catalog.sizes.map((z) => z.value);
      const sizes = known.map((k) => s.bySize.find((r) => r.key === k) || { key: k, qty: 0 })
        .concat(s.bySize.filter((r) => !known.includes(r.key)));     // sizes since removed from the catalog
      $("#bySize").innerHTML = s.bySize.length ? bars(sizes, { value: (r) => r.qty, text: (r) => r.qty + " pcs" }) : bars([]);
      $("#byPay").innerHTML = bars(s.byPay, { label: (r) => PAY_METHOD[r.key] || r.key, text: (r) => `${r.orders} · ${inr(r.revenue)}` });
      $("#byState").innerHTML = bars(s.byState, { value: (r) => r.orders, text: (r) => `${r.orders} · ${inr(r.revenue)}` });
      $("#byColour").innerHTML = bars(s.byColour || [], { value: (r) => r.qty, text: (r) => `${r.qty} pcs · ${inr(r.revenue)}` });
      $("#byCoupon").innerHTML = (s.byCoupon || []).length
        ? bars(s.byCoupon, { value: (r) => r.orders, text: (r) => `${r.orders} order${r.orders > 1 ? "s" : ""} · −${inr(r.discount)}` })
        : `<p class="ad-empty sm">No coupons used in this period.</p>`;
      const rv = s.reviews || {};
      $("#revStats").innerHTML = `
        <div class="ad-row"><span>Average rating</span><b>${rv.count ? `${rv.avg}★` : "—"}</b></div>
        <div class="ad-row"><span>Reviews shown</span><b>${rv.count || 0}</b></div>
        <div class="ad-row"><span>Waiting for “back in stock”</span><b class="${s.waitingAlerts ? "warn" : ""}">${s.waitingAlerts || 0}</b></div>
        <button class="ad-btn sm ghost" data-goto="reviews" type="button">Open reviews →</button>`;
      $("#lowStock").innerHTML = s.lowStock.length
        ? s.lowStock.map((p) => `<div class="ad-row"><span>${esc(p.name)}</span><b class="${p.stock ? "warn" : "out"}">${p.stock ? p.stock + " left" : "SOLD OUT"}</b></div>`).join("")
        : `<p class="ad-empty sm">All products have more than ${s.lowStockAt} in stock ✦</p>`;
      $("#recent").innerHTML = orderTable(s.recent);
    } catch (e) { fail("#stats")(e); }
  }
  $("#todo").addEventListener("click", (e) => {
    const b = e.target.closest("[data-todo]");
    if (!b) return;
    if (b.dataset.todo === "orders") { $("#orderStatus").value = b.dataset.f; show("orders"); }
    else { productShow = b.dataset.f; $$("#productShow button").forEach((x) => x.classList.toggle("on", x.dataset.show === productShow)); show("products"); }
  });

  /* ---------- orders ---------- */
  const orderTable = (list, pick) => list.length ? `
    <table class="ad-table clickable"><thead><tr>${pick ? `<th class="ad-pick"><input type="checkbox" id="pickAll" aria-label="Select all" /></th>` : ""}<th>Order</th><th>Customer</th><th>Date</th><th>Pcs</th><th>Total</th><th>Payment</th><th>Status</th></tr></thead>
    <tbody>${list.map((o) => `<tr data-order="${esc(o.no)}">
      ${pick ? `<td class="ad-pick"><input type="checkbox" data-pick="${esc(o.no)}" ${picked.has(o.no) ? "checked" : ""} aria-label="Select #${esc(o.no)}" /></td>` : ""}
      <td><b>#${esc(o.no)}</b>${o.delivery === "express" ? ' <span class="ad-chip">EXPRESS</span>' : ""}${o.hasNote ? ' <span class="ad-chip note" title="Has a private note">✎</span>' : ""}</td>
      <td>${esc(o.name)}<small>${esc(o.email)}</small></td><td>${day(o.createdAt)}<small>${ago(o.createdAt)}</small></td><td>${o.pieces}</td><td><b>${inr(o.total)}</b></td>
      <td>${payBadge(o.paymentStatus)}<small>${PAY_METHOD[o.pay] || ""}</small></td><td>${badge(o.status)}</td></tr>`).join("")}</tbody></table>`
    : `<p class="ad-empty">No orders found.</p>`;

  const picked = new Set();
  let searchT, orderList = [];
  const orderParams = () => new URLSearchParams({
    status: $("#orderStatus").value, pay: $("#orderPay").value, q: $("#orderSearch").value.trim(),
    from: $("#orderFrom").value, to: $("#orderTo").value,
  }).toString();
  async function orders() {
    try {
      const qs = orderParams();
      $("#exportOrders").href = `/api/admin/export/orders?${qs}`;
      const { orders: list } = await API.get(`/admin/orders?${qs}`);
      orderList = list;
      [...picked].forEach((no) => { if (!list.some((o) => o.no === no)) picked.delete(no); });
      $("#orders").innerHTML = orderTable(list, true);
      const total = list.filter((o) => o.status !== "cancelled").reduce((s, o) => s + o.total, 0);
      $("#ordersFoot").textContent = list.length ? `${list.length} order${list.length > 1 ? "s" : ""} · ${inr(total)} (not counting cancelled)` : "";
      drawBulk();
    } catch (e) { fail("#orders")(e); }
  }
  $("#orderSearch").addEventListener("input", () => { clearTimeout(searchT); searchT = setTimeout(orders, 250); });
  ["#orderStatus", "#orderPay", "#orderFrom", "#orderTo"].forEach((s) => $(s).addEventListener("change", orders));

  // ticking boxes must not open the order
  $("#orders").addEventListener("click", (e) => { if (e.target.closest(".ad-pick")) e.stopPropagation(); }, true);
  $("#orders").addEventListener("change", (e) => {
    if (e.target.id === "pickAll") { orderList.forEach((o) => (e.target.checked ? picked.add(o.no) : picked.delete(o.no))); $$("[data-pick]").forEach((b) => (b.checked = e.target.checked)); }
    else if (e.target.dataset.pick) e.target.checked ? picked.add(e.target.dataset.pick) : picked.delete(e.target.dataset.pick);
    drawBulk();
  });
  function drawBulk() {
    $("#bulkBar").hidden = !picked.size;
    $("#bulkCount").textContent = `${picked.size} selected`;
    const all = $("#pickAll");
    if (all) all.checked = orderList.length > 0 && orderList.every((o) => picked.has(o.no));
  }
  $("#bulkClear").addEventListener("click", () => { picked.clear(); $$("[data-pick]").forEach((b) => (b.checked = false)); drawBulk(); });
  $("#bulkApply").addEventListener("click", async (e) => {
    const status = $("#bulkStatus").value;
    if (!status) return toast("Choose what to move the orders to", true);
    if (status === "cancelled" && !sure(e.currentTarget, "Click again to cancel them")) return;
    try {
      const r = await API.post("/admin/orders/bulk", { nos: [...picked], status });
      picked.clear();
      $("#bulkStatus").value = "";
      toast(r.failed.length ? `${r.done} updated · ${r.failed.length} skipped (${r.failed[0].no}: ${r.failed[0].error})` : `${r.done} order${r.done === 1 ? "" : "s"} updated ✦`, r.failed.length && !r.done);
      orders();
      pulse();
    } catch (ex) { toast(ex.message, true); }
  });
  document.addEventListener("click", (e) => { const r = e.target.closest("tr[data-order]"); if (r) openOrder(r.dataset.order); });

  /* ---------- side drawer ---------- */
  function openDrawer(kicker, title) {
    const drawer = $("#drawer");
    drawer.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
    $("#dKicker").textContent = kicker;
    $("#dTitle").textContent = title;
    $("#dBody").scrollTop = 0;
  }
  function closeDrawer() { $("#drawer").classList.remove("open"); $("#drawer").setAttribute("aria-hidden", "true"); }
  $("#drawer").addEventListener("click", (e) => e.target.closest("[data-close]") && closeDrawer());
  addEventListener("keydown", (e) => e.key === "Escape" && closeDrawer());
  function refreshList() { loaders[$(".ad-view:not([hidden])").dataset.view](); }

  /* ---------- one order ---------- */
  async function openOrder(no) {
    openDrawer("ORDER", "#" + no);
    $("#dBody").innerHTML = `<p class="ad-empty">Loading…</p>`;
    try { drawOrder((await API.get(`/admin/orders/${encodeURIComponent(no)}`)).order); }
    catch (e) { $("#dBody").innerHTML = `<p class="ad-empty">${esc(e.message)}</p>`; }
  }
  function drawOrder(o) {
    const at = STATUSES.indexOf(o.status);
    const next = o.status === "cancelled" ? [] : STATUSES.slice(at + 1);
    const unpaid = o.paymentStatus === "pending" || o.paymentStatus === "failed";
    $("#dKicker").textContent = `PLACED ${time(o.createdAt).toUpperCase()}`;
    const a = o.address;
    const addr = `${a.line1}${a.line2 ? ", " + a.line2 : ""}, ${a.city}, ${a.state} – ${a.pincode}`;
    $("#dBody").innerHTML = `
      <div class="ad-dtop">${badge(o.status)} ${payBadge(o.paymentStatus)} <span class="ad-chip">${o.delivery.toUpperCase()}</span>
        <span class="grow"></span>
        <a class="ad-btn ghost sm" href="invoice.html?no=${encodeURIComponent(o.no)}" target="_blank" rel="noopener">⎙ Invoice</a>
        <a class="ad-btn ghost sm" href="invoice.html?no=${encodeURIComponent(o.no)}&slip=1" target="_blank" rel="noopener">⎙ Packing slip</a>
      </div>

      <form class="ad-card ad-move" id="moveForm">
        <h2>UPDATE ORDER</h2>
        ${o.status === "cancelled" ? `<p class="ad-empty sm">This order is cancelled.</p>` : unpaid ? `<p class="ad-warn">Waiting for online payment — it can be moved on once paid.</p>` : ""}
        <div class="ad-grid2">
          <label class="ad-field"><span>Move to</span>
            <select name="status" ${next.length && !unpaid ? "" : "disabled"}>
              <option value="">— keep ${LABEL[o.status]} —</option>
              ${next.map((s) => `<option value="${s}">${LABEL[s]}</option>`).join("")}
            </select></label>
          <label class="ad-field"><span>Note for the customer (optional)</span><input name="note" maxlength="200" placeholder="e.g. Packed with extra care" /></label>
          <label class="ad-field"><span>Courier</span><input name="courier" maxlength="60" value="${esc(o.courier)}" placeholder="Delhivery, Blue Dart…" list="couriers" /></label>
          <label class="ad-field"><span>Tracking / AWB no.</span><input name="trackingNo" maxlength="60" value="${esc(o.trackingNo)}" /></label>
        </div>
        <datalist id="couriers"><option>Delhivery</option><option>Blue Dart</option><option>DTDC</option><option>Ekart</option><option>Xpressbees</option><option>Shadowfax</option><option>India Post</option></datalist>
        <label class="ad-field full"><span>Private note (only admins see this)</span>
          <textarea name="adminNote" rows="2" maxlength="1000" placeholder="e.g. Customer called — deliver after 6 pm">${esc(o.adminNote || "")}</textarea></label>
        <div class="ad-actions">
          <button class="ad-btn lime" type="submit">SAVE</button>
          ${o.canCancel ? `<button class="ad-btn danger" type="button" id="cancelOrder">Cancel order</button>` : ""}
        </div>
      </form>

      <div class="ad-card" id="dvCard"></div>

      <div class="ad-card"><h2>TRACKING</h2>
        <ol class="ad-steps">${o.steps.map((s) => `<li class="${s.done ? "done" : ""}"><b>${s.label}</b><span>${s.done ? time(s.at) : "expected " + day(s.expected)}</span></li>`).join("")}
        ${o.status === "cancelled" ? `<li class="done x"><b>CANCELLED</b><span>${time(o.updatedAt)}</span></li>` : ""}</ol>
      </div>

      <div class="ad-card"><h2>ITEMS</h2>
        ${o.items.map((i) => `<div class="ad-item"><img src="${esc(i.img)}" alt="" /><div><b>${esc(i.name)}</b><small>${esc(i.size)} · ${esc(i.fit)} · ${i.qty} × ${inr(i.price)}</small></div><b>${inr(i.qty * i.price)}</b></div>`).join("")}
        <div class="ad-sum"><span>Subtotal</span><span>${inr(o.subtotal)}</span></div>
        <div class="ad-sum"><span>Shipping</span><span>${o.shipping ? inr(o.shipping) : "Free"}</span></div>
        ${o.express ? `<div class="ad-sum"><span>Express</span><span>${inr(o.express)}</span></div>` : ""}
        ${o.discount ? `<div class="ad-sum"><span>Discount (${esc(o.coupon)})</span><span>−${inr(o.discount)}</span></div>` : ""}
        <div class="ad-sum total"><span>Total</span><b>${inr(o.total)}</b></div>
      </div>

      <div class="ad-card"><h2>CUSTOMER ${o.previousOrders ? `<span class="ad-chip lime">${o.previousOrders} earlier order${o.previousOrders > 1 ? "s" : ""}</span>` : `<span class="ad-chip">FIRST ORDER</span>`}</h2>
        <p class="ad-addr"><b>${esc(o.customer.name)}</b><br />${esc(o.customer.email)} · +91 ${esc(o.customer.phone)}<br /><br />${esc(addr)}</p>
        <div class="ad-actions">
          <a class="ad-btn ghost sm" href="tel:+91${esc(o.customer.phone)}">☎ Call</a>
          <a class="ad-btn ghost sm" href="https://wa.me/91${esc(o.customer.phone)}" target="_blank" rel="noopener">WhatsApp</a>
          <a class="ad-btn ghost sm" href="mailto:${esc(o.customer.email)}?subject=${encodeURIComponent("Your HAG order #" + o.no)}">✉ Email</a>
          <button class="ad-btn ghost sm" type="button" id="copyAddr">Copy address</button>
        </div>
        <p class="ad-hint">Payment: ${PAY_METHOD[o.pay] || o.pay}${o.razorpayPaymentId ? " · Razorpay " + esc(o.razorpayPaymentId) : ""}</p>
      </div>`;

    drawDelhivery(o, unpaid);

    $("#copyAddr").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(`${o.customer.name}\n${addr}\n+91 ${o.customer.phone}`); toast("Address copied"); }
      catch (e) { toast("Couldn't copy", true); }
    });
    $("#moveForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      try {
        const { order } = await API.patch(`/admin/orders/${encodeURIComponent(o.no)}`, {
          status: f.status.value || undefined, note: f.note.value, courier: f.courier.value, trackingNo: f.trackingNo.value, adminNote: f.adminNote.value,
        });
        toast(f.status.value ? "Saved ✦ The customer's tracking is updated" : "Saved ✦");
        drawOrder({ ...o, ...order });
        refreshList();
        pulse();
      } catch (ex) { toast(ex.message, true); }
    });
    const c = $("#cancelOrder");
    if (c) c.addEventListener("click", async () => {
      if (!sure(c, "Click again to cancel")) return;
      try {
        const { order } = await API.patch(`/admin/orders/${encodeURIComponent(o.no)}`, { status: "cancelled", note: "Cancelled by HAG." });
        toast("Order cancelled — stock returned");
        drawOrder({ ...o, ...order });
        refreshList();
        pulse();
      } catch (ex) { toast(ex.message, true); }
    });
  }

  /* ---------- Delhivery courier (inside one order) ---------- */
  let dvConf = null;
  const dvSettings = () => dvConf || (dvConf = API.get("/admin/delhivery").catch(() => ({ enabled: false })));
  const todayLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

  async function drawDelhivery(o, unpaid) {
    const box = $("#dvCard");
    if (!box) return;
    const dv = await dvSettings();
    if (!dv.enabled) {
      box.innerHTML = `<h2>DELHIVERY</h2><p class="ad-hint">Not connected — add <b>DELHIVERY_TOKEN</b> and <b>DELHIVERY_PICKUP</b> to the server settings to book shipments and track them automatically.</p>`;
      return;
    }
    const redraw = (order) => { drawOrder({ ...o, ...order }); refreshList(); pulse(); };
    const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (ex) { toast(ex.message, true); } btn.disabled = false; };
    const test = dv.staging ? ` <span class="ad-chip">TEST</span>` : "";
    const shipped = ["shipped", "out_for_delivery", "delivered"].includes(o.status);

    if (o.delhivery) {
      box.innerHTML = `<h2>DELHIVERY${test}</h2>
        <p class="ad-addr">AWB <b>${esc(o.delhivery.awb)}</b><br />
          ${o.courierStatus ? esc(o.courierStatus) : "Waiting for the first scan"}${o.courierCheckedAt ? ` <small>· checked ${time(o.courierCheckedAt)}</small>` : ""}</p>
        <div class="ad-actions">
          <button class="ad-btn ghost sm" type="button" id="dvLabel">⎙ Label</button>
          <button class="ad-btn ghost sm" type="button" id="dvTrack">↻ Track now</button>
          <a class="ad-btn ghost sm" href="${esc(o.delhivery.trackUrl)}" target="_blank" rel="noopener">Open on Delhivery</a>
          ${shipped || o.status === "cancelled" ? "" : `<button class="ad-btn danger sm" type="button" id="dvCancel">Cancel shipment</button>`}
        </div>
        ${shipped || o.status === "cancelled" ? "" : pickupForm()}
        <p class="ad-hint">Tracking updates by itself — the order moves to Shipped, Out for delivery and Delivered as Delhivery scans the parcel.</p>`;
      $("#dvLabel").addEventListener("click", (e) => busy(e.currentTarget, async () => {
        const { url } = await API.get(`/admin/orders/${encodeURIComponent(o.no)}/label`);
        window.open(url, "_blank", "noopener");
      }));
      $("#dvTrack").addEventListener("click", (e) => busy(e.currentTarget, async () => {
        const { order } = await API.post(`/admin/orders/${encodeURIComponent(o.no)}/track`, {});
        toast(order.status !== o.status ? "Tracking updated ✦ Order moved on" : "Tracking checked ✦");
        redraw(order);
      }));
      const c = $("#dvCancel");
      if (c) c.addEventListener("click", () => {
        if (!sure(c, "Click again to cancel the shipment")) return;
        busy(c, async () => {
          const { order } = await API.post(`/admin/orders/${encodeURIComponent(o.no)}/unship`, {});
          toast("Shipment cancelled — the order is kept");
          redraw(order);
        });
      });
      bindPickup();
      return;
    }

    if (o.status === "cancelled" || shipped) {
      box.innerHTML = `<h2>DELHIVERY${test}</h2><p class="ad-hint">${o.status === "cancelled" ? "Cancelled orders can't be shipped." : "Shipped without a Delhivery booking."}</p>`;
      return;
    }
    box.innerHTML = `<h2>DELHIVERY${test}</h2>
      ${unpaid ? `<p class="ad-warn">Waiting for online payment — book the shipment once it's paid.</p>` : ""}
      <form id="dvShip">
        <div class="ad-grid2">
          <label class="ad-field"><span>Parcel weight (grams)</span><input name="weight" type="number" min="50" max="30000" step="10" value="${dv.weight}" /></label>
          <label class="ad-field"><span>Mode</span><select name="mode">
            <option value="Surface" ${o.delivery === "express" ? "" : "selected"}>Surface (standard)</option>
            <option value="Express" ${o.delivery === "express" ? "selected" : ""}>Express (air)</option></select></label>
        </div>
        <p class="ad-hint">${o.pay === "cod" && o.paymentStatus !== "paid" ? `Cash on delivery — the courier collects <b>${inr(o.total)}</b>.` : "Prepaid — the courier collects nothing."} Pickup from “${esc(dv.pickup)}”.</p>
        <div class="ad-actions"><button class="ad-btn lime" type="submit" ${unpaid ? "disabled" : ""}>BOOK DELHIVERY SHIPMENT</button></div>
      </form>`;
    $("#dvShip").addEventListener("submit", (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      busy(f.querySelector("button"), async () => {
        const { order, awb } = await API.post(`/admin/orders/${encodeURIComponent(o.no)}/ship`, { weight: Number(f.weight.value), mode: f.mode.value });
        toast(`Booked ✦ AWB ${awb}`);
        redraw(order);
      });
    });
  }

  function pickupForm() {
    return `<form id="dvPickup" class="ad-move">
        <p class="ad-hint"><b>Request a pickup</b> — Delhivery comes to collect all parcels booked for that day.</p>
        <div class="ad-grid2">
          <label class="ad-field"><span>Date</span><input name="date" type="date" min="${todayLocal()}" value="${todayLocal()}" /></label>
          <label class="ad-field"><span>Time</span><input name="time" type="time" value="14:00" /></label>
          <label class="ad-field"><span>Number of parcels</span><input name="count" type="number" min="1" max="500" value="1" /></label>
        </div>
        <div class="ad-actions"><button class="ad-btn ghost sm" type="submit">Request pickup</button></div>
      </form>`;
  }
  function bindPickup() {
    const f = $("#dvPickup");
    if (!f) return;
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const b = f.querySelector("button");
      b.disabled = true;
      try {
        await API.post("/admin/delhivery/pickup", { date: f.date.value, time: f.time.value, count: Number(f.count.value) });
        toast("Pickup requested ✦");
      } catch (ex) { toast(ex.message, true); }
      b.disabled = false;
    });
  }

  /* ---------- products ---------- */
  let productList = [], productCat = "", productShow = "", lowAt = 5;
  segment("#productCat", "cat", (v) => { productCat = v; drawProducts(); });
  segment("#productShow", "show", (v) => { productShow = v; drawProducts(); });
  $("#productSearch").addEventListener("input", () => drawProducts());

  async function products() {
    try {
      const [{ products: list }, st] = await Promise.all([API.get("/admin/products"), API.get("/admin/settings").catch(() => null), loadCatalog(true)]);
      if (productCat && !catalog.fabrics.some((f) => f.key === productCat)) productCat = "";
      $("#productCat").innerHTML = `<button data-cat="" class="${productCat ? "" : "on"}">All</button>` +
        catalog.fabrics.map((f) => `<button data-cat="${esc(f.key)}" class="${productCat === f.key ? "on" : ""}">${esc(f.name)}</button>`).join("");
      if (st) lowAt = st.lowStockAt;
      productList = list;
      $("#navLow").textContent = list.filter((p) => p.active && p.stock <= lowAt).length || "";
      drawProducts();
    } catch (e) { fail("#products")(e); }
  }
  function drawProducts() {
    const q = $("#productSearch").value.trim().toLowerCase();
    const list = productList.filter((p) =>
      (!productCat || p.cat === productCat) &&
      (!q || p.name.toLowerCase().includes(q) || (p.tag || "").toLowerCase().includes(q)) &&
      (productShow === "low" ? p.stock > 0 && p.stock <= lowAt : productShow === "out" ? p.stock === 0 : productShow === "hidden" ? !p.active : true));
    const units = list.reduce((s, p) => s + p.stock, 0), value = list.reduce((s, p) => s + p.stock * p.price, 0);
    $("#products").innerHTML = list.length ? `<table class="ad-table"><thead><tr><th></th><th>Product</th><th>Price ₹</th><th>Stock</th><th>Tag</th><th>Sold</th><th>In shop</th><th></th></tr></thead><tbody>
      ${list.map((p) => `<tr data-pid="${esc(p.id)}" class="${p.active ? "" : "off"}">
        <td><span class="ad-thumb"><img src="${esc(p.img)}" alt="" loading="lazy" /><i class="ad-dot" style="background:${esc(p.color)}"></i></span></td>
        <td><b>${esc(p.name)}</b><small>${esc(fabricName(p.cat).toLowerCase())} · ${esc(fitName(p.fit).toLowerCase())} · ${p.images.length} photo${p.images.length > 1 ? "s" : ""}</small></td>
        <td><input class="ad-input sm" name="price" type="number" min="1" value="${p.price}" /></td>
        <td><input class="ad-input sm ${p.stock === 0 ? "out" : p.stock <= lowAt ? "warn" : ""}" name="stock" type="number" min="0" value="${p.stock}" />${p.waiting ? `<small class="ad-wait" title="Emailed automatically when you add stock">🔔 ${p.waiting} waiting</small>` : ""}</td>
        <td><input class="ad-input sm" name="tag" maxlength="20" value="${esc(p.tag || "")}" placeholder="—" /></td>
        <td>${p.sold}</td>
        <td><label class="ad-switch"><input type="checkbox" name="active" ${p.active ? "checked" : ""} /><i></i></label></td>
        <td class="ad-rowbtns"><button class="ad-btn sm" data-save>Save</button><button class="ad-btn sm ghost" data-edit>Edit</button></td></tr>`).join("")}</tbody>
      <tfoot><tr><td></td><td colspan="7"><small>${list.length} product${list.length > 1 ? "s" : ""} · ${units} pieces in stock · stock worth ${inr(value)}</small></td></tr></tfoot></table>`
      : `<p class="ad-empty">${productList.length ? "No products match." : "No products yet — press “+ Add product”."}</p>`;
  }
  $("#products").addEventListener("click", async (e) => {
    const ed = e.target.closest("[data-edit]");
    if (ed) return openProduct(productList.find((p) => p.id === ed.closest("tr").dataset.pid));
    const b = e.target.closest("[data-save]");
    if (!b) return;
    const row = b.closest("tr"), v = (n) => $(`[name="${n}"]`, row);
    try {
      const { product } = await API.patch(`/admin/products/${encodeURIComponent(row.dataset.pid)}`, {
        price: Number(v("price").value), stock: Number(v("stock").value), tag: v("tag").value, active: v("active").checked,
      });
      Object.assign(productList.find((p) => p.id === product.id), product);
      drawProducts();
      toast("Product saved ✦ The shop shows it right away");
    } catch (ex) { toast(ex.message, true); }
  });

  /* ---------- add / edit / duplicate a product (opens in the side drawer) ---------- */
  $("#addProduct").addEventListener("click", () => openProduct(null));

  // copy = start a new listing filled in from p (e.g. the same pant in a new colour)
  function openProduct(p, copy = false) {
    const isNew = !p || copy;
    const [base, colour] = p ? p.name.split(" — ") : ["", ""];
    let photos = p ? [...p.images] : [];
    openDrawer(copy ? "COPY OF NO. " + String(p.no).padStart(2, "0") : isNew ? "NEW LISTING" : `PRODUCT NO. ${String(p.no).padStart(2, "0")}`,
               copy ? "NEW COLOUR" : isNew ? "ADD PRODUCT" : "EDIT PRODUCT");
    $("#dBody").innerHTML = `
      <form class="ad-pform" id="pForm" novalidate>
        <div class="ad-card ad-preview">
          <div class="ad-pv-img"><img id="pvImg" alt="" /><span class="ad-pv-empty" id="pvEmpty">No photo yet</span><b class="ad-pv-tag" id="pvTag"></b></div>
          <div class="ad-pv-info"><small id="pvCat"></small><b id="pvName"></b><span id="pvColour"></span><em id="pvPrice"></em></div>
        </div>
        ${copy ? `<p class="ad-warn">Copied from ${esc(p.name)} — change the colour name, swatch and photos, then publish.</p>` : ""}

        <div class="ad-card">
          <h2>PHOTOS <small class="ad-hint">up to 5 · the first one is the main photo</small></h2>
          <div class="ad-photos" id="photos"></div>
          <label class="ad-drop" id="drop">
            <input type="file" id="fileIn" accept="image/jpeg,image/png,image/webp" multiple hidden />
            <b>＋ Add photos</b><span>Click or drop JPG / PNG / WebP here</span>
          </label>
        </div>

        <div class="ad-card">
          <h2>DETAILS</h2>
          <div class="ad-grid2">
            <label class="ad-field"><span>Product name</span><input name="baseName" maxlength="60" placeholder="Stripe Track" value="${esc(base)}" required /></label>
            <label class="ad-field"><span>Colour name</span><input name="colour" maxlength="40" placeholder="Jet Black" value="${copy ? "" : esc(colour || "")}" required /></label>
            <label class="ad-field"><span>Fabric <a href="#catalog" data-goto="catalog" class="ad-mini">edit list</a></span><select name="cat">${catalog.fabrics.map((c) => `<option value="${esc(c.key)}" ${p && p.cat === c.key ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
            <label class="ad-field"><span>Swatch colour</span><span class="ad-colour"><input type="color" name="color" value="${esc(p ? p.color : "#111111")}" /><code id="hex">${esc(p ? p.color : "#111111")}</code></span></label>
            <label class="ad-field"><span>Fit <a href="#catalog" data-goto="catalog" class="ad-mini">edit list</a></span><select name="fit">${catalog.fits.map((f) => `<option value="${esc(f.key)}" ${p && p.fit === f.key ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select></label>
            <label class="ad-field"><span>Tag (optional)</span><input name="tag" maxlength="20" placeholder="NEW, BESTSELLER, LTD…" value="${esc(p && !copy && p.tag || "")}" /></label>
          </div>
          <label class="ad-field full"><span>Description (optional — otherwise the fabric's text is used)</span>
            <textarea name="description" rows="4" maxlength="1200" placeholder="Tell shoppers what makes this pair special…">${esc(p ? p.description : "")}</textarea></label>
        </div>

        <div class="ad-card">
          <h2>PRICE &amp; STOCK</h2>
          <div class="ad-grid2">
            <label class="ad-field"><span>Selling price ₹</span><input name="price" type="number" min="1" step="1" placeholder="1999" value="${p ? p.price : ""}" required /></label>
            <label class="ad-field"><span>MRP ₹ <em class="ad-off" id="pvOff"></em></span><input name="mrp" type="number" min="1" step="1" placeholder="Optional, e.g. 2999" value="${p && p.mrp ? p.mrp : ""}" /></label>
            <label class="ad-field"><span>Stock (pieces)</span><input name="stock" type="number" min="0" step="1" placeholder="20" value="${p && !copy ? p.stock : ""}" /></label>
          </div>
          <label class="ad-check"><input type="checkbox" name="active" ${!p || copy || p.active ? "checked" : ""} /> Show in the shop</label>
          ${p && !copy ? `<p class="ad-hint">${p.sold} sold so far.</p>` : ""}
        </div>

        <p class="ad-error" id="pError" role="alert"></p>
        <div class="ad-actions sticky">
          <button class="ad-btn lime" type="submit">${isNew ? "PUBLISH PRODUCT" : "SAVE CHANGES"}</button>
          ${isNew ? "" : `<button class="ad-btn ghost" type="button" id="dupProduct" title="Start a new listing from this one">⧉ Duplicate</button>
          <a class="ad-btn ghost" href="product.html?id=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">View ↗</a>
          <button class="ad-btn danger" type="button" id="delProduct">Delete</button>`}
        </div>
      </form>`;

    const f = $("#pForm");
    const preview = () => {
      $("#pvName").textContent = f.baseName.value || "Product name";
      $("#pvColour").innerHTML = `<i class="ad-dot" style="background:${esc(f.color.value)}"></i>${esc(f.colour.value || "Colour")}`;
      $("#pvCat").textContent = f.cat.value.toUpperCase() + " · " + f.fit.options[f.fit.selectedIndex].text.toUpperCase();
      $("#pvPrice").textContent = f.price.value ? inr(f.price.value) : "₹—";
      const mrp = Number(f.mrp.value), pr = Number(f.price.value);
      $("#pvOff").textContent = mrp > pr && pr ? `${Math.round((1 - pr / mrp) * 100)}% OFF` : "";
      $("#pvTag").textContent = f.tag.value.toUpperCase();
      $("#pvTag").hidden = !f.tag.value;
      $("#hex").textContent = f.color.value;
      $("#pvImg").src = photos[0] || "";
      $("#pvImg").hidden = !photos[0];
      $("#pvEmpty").hidden = !!photos[0];
    };
    const drawPhotos = () => {
      $("#photos").innerHTML = photos.map((u, i) => `
        <div class="ad-photo${i === 0 ? " main" : ""}" data-i="${i}">
          <img src="${esc(u)}" alt="" />
          ${i === 0 ? '<b class="ad-ph-main">MAIN</b>' : `<button type="button" class="ad-ph-btn" data-main="${i}" title="Make main photo">★</button>`}
          <button type="button" class="ad-ph-btn x" data-del="${i}" title="Remove">×</button>
        </div>`).join("");
      $("#drop").hidden = photos.length >= 5;
      preview();
    };
    drawPhotos();
    f.addEventListener("input", preview);
    f.addEventListener("change", preview);

    $("#photos").addEventListener("click", (e) => {
      const m = e.target.closest("[data-main]"), d = e.target.closest("[data-del]");
      if (m) { const [x] = photos.splice(+m.dataset.main, 1); photos.unshift(x); drawPhotos(); }
      if (d) { photos.splice(+d.dataset.del, 1); drawPhotos(); }
    });

    // upload: shrink to max 1600px WebP in the browser, then send
    async function addFiles(files) {
      for (const file of [...files].slice(0, 5 - photos.length)) {
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast(`${file.name}: use JPG, PNG or WebP`, true); continue; }
        const slot = document.createElement("div");
        slot.className = "ad-photo loading";
        $("#photos").appendChild(slot);
        try {
          const data = await shrink(file);
          const { url } = await API.post("/admin/uploads", { data });
          photos.push(url);
        } catch (err) { toast(err.message, true); }
        slot.remove();
        drawPhotos();
      }
    }
    $("#fileIn").addEventListener("change", (e) => { addFiles(e.target.files); e.target.value = ""; });
    const drop = $("#drop");
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); addFiles(e.dataTransfer.files); });

    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      $("#pError").textContent = "";
      const body = {
        baseName: f.baseName.value.trim(), colour: f.colour.value.trim(), color: f.color.value, cat: f.cat.value, fit: f.fit.value,
        tag: f.tag.value.trim(), description: f.description.value.trim(), price: Number(f.price.value), mrp: f.mrp.value ? Number(f.mrp.value) : null, stock: Number(f.stock.value || 0),
        active: f.active.checked, images: photos,
      };
      if (!photos.length) { $("#pError").textContent = "Add at least one photo"; return; }
      const btn = $("[type=submit]", f);
      btn.disabled = true;
      try {
        const { product } = isNew ? await API.post("/admin/products", body) : await API.patch(`/admin/products/${encodeURIComponent(p.id)}`, body);
        toast(isNew ? "Product published ✦ It's live in the shop" : "Changes saved ✦ The shop is updated");
        await products();
        openProduct(productList.find((x) => x.id === product.id) || product);
      } catch (err) {
        $("#pError").textContent = err.message;
        fieldError(f, err);
      }
      btn.disabled = false;
    });

    const dup = $("#dupProduct");
    if (dup) dup.addEventListener("click", () => openProduct(p, true));
    const del = $("#delProduct");
    if (del) del.addEventListener("click", async () => {
      if (!sure(del, "Click again to delete")) return;
      try {
        await API.del(`/admin/products/${encodeURIComponent(p.id)}`);
        toast("Product deleted");
        closeDrawer();
        products();
      } catch (err) { $("#pError").textContent = err.message; }
    });
  }

  function shrink(file) {
    return new Promise((resolve, reject) => {
      // read as a data: URL (the site's security policy doesn't allow blob: images)
      const fail = () => reject(new Error(`${file.name} couldn't be read`));
      const reader = new FileReader();
      reader.onerror = fail;
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 1600, k = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          const webp = c.toDataURL("image/webp", 0.86);
          // very old browsers can't make WebP: fall back to JPEG
          resolve(webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/jpeg", 0.88));
        };
        img.onerror = fail;
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------- catalog: fabrics, sizes and fits ---------- */
  let catalog = { fabrics: [], sizes: [], fits: [] }, catalogAt = 0;
  async function loadCatalog(force) {
    if (!force && catalogAt && Date.now() - catalogAt < 60000) return catalog;
    catalog = (await API.get("/admin/catalog")).catalog;
    catalogAt = Date.now();
    return catalog;
  }
  const fabricName = (key) => ((catalog.fabrics.find((f) => f.key === key) || {}).name || key || "").toUpperCase();
  const fitName = (key) => (catalog.fits.find((f) => f.key === key) || {}).name || key || "";

  let draft = null, usage = { cat: {}, fit: {} };
  const dirty = () => JSON.stringify(draft) !== JSON.stringify(catalog);
  async function catalogView() {
    try {
      const [, { products: list }] = await Promise.all([loadCatalog(true), API.get("/admin/products")]);
      usage = { cat: {}, fit: {} };
      list.forEach((p) => { usage.cat[p.cat] = (usage.cat[p.cat] || 0) + 1; usage.fit[p.fit] = (usage.fit[p.fit] || 0) + 1; });
      draft = JSON.parse(JSON.stringify(catalog));
      drawCatalog();
    } catch (e) { fail("#catFabrics")(e); }
    loadSizeChart();
  }

  /* ---------- size chart (Size guide page) ---------- */
  let sizeChart = null;
  async function loadSizeChart() {
    try { sizeChart = (await API.get("/admin/size-chart")).sizeChart; drawSizeChart(); }
    catch (e) { fail("#sizeChart")(e); }
  }
  const scIn = (s, k, v, ph) => `<input class="ad-input" type="number" step="0.5" min="10" max="80" data-sc="${esc(s)}" data-k="${k}" value="${v ?? ""}" placeholder="${ph}" />`;
  function drawSizeChart() {
    const sizes = Object.keys(sizeChart.rows);
    $("#scModel").value = sizeChart.model || "";
    $("#scState").textContent = "";
    $("#sizeChart").innerHTML = `<div class="ad-sc">
      <div class="ad-sc-row head"><span>Size</span><span>Waist from – to</span><span>Hip from – to</span><span>Length</span><span>Inseam</span></div>
      ${sizes.map((s) => { const r = sizeChart.rows[s] || {}; const w = r.waist || [], h = r.hip || [];
        return `<div class="ad-sc-row"><b>${esc(s)}</b>
          <span class="pair">${scIn(s, "w0", w[0], "28")}<i>–</i>${scIn(s, "w1", w[1], "30")}</span>
          <span class="pair">${scIn(s, "h0", h[0], "37")}<i>–</i>${scIn(s, "h1", h[1], "39")}</span>
          <span>${scIn(s, "len", r.length, "41")}</span><span>${scIn(s, "ins", r.inseam, "29.5")}</span></div>`; }).join("")}
    </div>${sizes.length ? "" : `<p class="ad-empty">Add a size above first.</p>`}
    <p class="ad-hint">Leave every box of a size empty to hide it from the chart. New sizes saved above appear here after saving.</p>`;
  }
  $("#sizeChart").addEventListener("input", () => { $("#scState").textContent = "Unsaved changes"; });
  $("#scModel").addEventListener("input", () => { $("#scState").textContent = "Unsaved changes"; });
  $("#scSave").addEventListener("click", async () => {
    const rows = {};
    for (const s of Object.keys(sizeChart.rows)) {
      const v = (k) => $(`#sizeChart [data-sc="${CSS.escape(s)}"][data-k="${k}"]`).value.trim();
      const all = ["w0", "w1", "h0", "h1", "len", "ins"].map(v);
      if (all.every((x) => x === "")) continue;
      if (all.some((x) => x === "")) return toast(`${s}: fill in all four measurements (or leave all empty)`, true);
      const n = all.map(Number);
      rows[s] = { waist: [n[0], n[1]], hip: [n[2], n[3]], length: n[4], inseam: n[5] };
    }
    try {
      sizeChart = (await API.put("/admin/size-chart", { sizeChart: { rows, model: $("#scModel").value } })).sizeChart;
      drawSizeChart();
      toast("Saved ✦ The size guide uses the new chart now");
    } catch (ex) { toast(ex.message, true); }
  });

  /* ---------- reviews ---------- */
  let revStatus = "";
  segment("#revFilter", "st", (v) => { revStatus = v; reviews(); });
  const FEEL = { small: "Runs small", true: "True to size", large: "Runs large" };
  async function reviews() {
    try {
      const { reviews: list, counts } = await API.get("/admin/reviews" + (revStatus ? `?status=${revStatus}` : ""));
      $$("#revFilter [data-n]").forEach((n) => { n.textContent = n.dataset.n === "all" ? ((counts.live || 0) + (counts.hidden || 0)) || "" : counts[n.dataset.n] || ""; });
      $("#navReviews").textContent = "";
      $("#reviewsList").innerHTML = list.length ? list.map((r) => `
        <article class="ad-rev ${r.status}" data-id="${r.id}">
          <header>
            <a class="ad-rev-prod" href="product.html?id=${encodeURIComponent(r.productId)}#reviews" target="_blank" rel="noopener"><img src="${esc(r.img || "")}" alt="" /><span>${esc(r.product)}</span></a>
            <span class="ad-rev-stars" aria-label="${r.rating} stars">${"★".repeat(r.rating)}<i>${"★".repeat(5 - r.rating)}</i></span>
            ${r.status === "hidden" ? `<span class="ad-chip">HIDDEN</span>` : ""}
          </header>
          <p class="ad-rev-who"><b>${esc(r.name)}</b>${r.verified ? ` <span class="ad-chip lime">✓ VERIFIED BUYER</span>` : ""} · ${day(r.createdAt)} · ${ago(r.createdAt)}
            ${r.size ? ` · size ${esc(r.size)}` : ""}${r.fitFeel ? ` · ${FEEL[r.fitFeel]}` : ""}</p>
          ${r.title ? `<h3>${esc(r.title)}</h3>` : ""}
          <p class="ad-rev-body">${esc(r.body)}</p>
          ${r.photos.length ? `<div class="ad-rev-photos">${r.photos.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="" /></a>`).join("")}</div>` : ""}
          <label class="ad-field"><span>Your public reply (optional)</span><textarea class="ad-input" rows="2" maxlength="600" data-reply placeholder="Thanks so much — tag us when you wear it!">${esc(r.reply)}</textarea></label>
          <footer>
            <button class="ad-btn sm" data-rsave>Save reply</button>
            <button class="ad-btn sm ghost" data-rtoggle>${r.status === "hidden" ? "Show on site" : "Hide from site"}</button>
            <button class="ad-btn sm ghost" data-rdel>Delete</button>
          </footer>
        </article>`).join("") : `<div class="ad-card"><p class="ad-empty">No reviews ${revStatus === "hidden" ? "hidden" : "yet"}. They appear here as soon as customers write them.</p></div>`;
    } catch (e) { fail("#reviewsList")(e); }
  }
  $("#reviewsList").addEventListener("click", async (e) => {
    const card = e.target.closest(".ad-rev");
    if (!card) return;
    const id = card.dataset.id;
    try {
      if (e.target.closest("[data-rsave]")) { await API.patch(`/admin/reviews/${id}`, { reply: $("[data-reply]", card).value }); toast("Reply saved ✦ It shows under the review"); }
      else if (e.target.closest("[data-rtoggle]")) { await API.patch(`/admin/reviews/${id}`, { status: card.classList.contains("hidden") ? "live" : "hidden" }); toast(card.classList.contains("hidden") ? "Review is shown again" : "Review hidden from the shop"); }
      else if (e.target.closest("[data-rdel]")) { const b = e.target.closest("[data-rdel]"); if (!sure(b, "Click again to delete")) return; await API.del(`/admin/reviews/${id}`); toast("Review deleted"); }
      else return;
      reviews();
    } catch (ex) { toast(ex.message, true); }
  });

  /* ---------- lookbook ---------- */
  let looks = [], looksSaved = "[]", lkProducts = [];
  const lkDirty = () => JSON.stringify(looks) !== looksSaved;
  const lkState = () => { $("#lkState").textContent = lkDirty() ? "Unsaved changes" : "All saved"; $("#lkBar").classList.toggle("dirty", lkDirty()); };
  async function lookbook() {
    try {
      const [{ looks: l }, { products: p }] = await Promise.all([API.get("/admin/lookbook"), API.get("/admin/products")]);
      looks = l; looksSaved = JSON.stringify(l); lkProducts = p;
      drawLooks();
    } catch (e) { fail("#looks")(e); }
  }
  function drawLooks() {
    $("#looks").innerHTML = looks.length ? looks.map((l, i) => `
      <div class="ad-look" data-i="${i}">
        <label class="ad-look-img">${l.img ? `<img src="${esc(l.img)}" alt="" />` : `<span>+ Add photo</span>`}
          <input type="file" accept="image/jpeg,image/png,image/webp" hidden data-lkimg /></label>
        <div class="ad-look-body">
          <div class="ad-look-top"><b class="ad-rank">${String(i + 1).padStart(2, "0")}</b>
            <span class="ad-rowtools">
              <button type="button" class="ad-icon" data-lkmove="-1" ${i === 0 ? "disabled" : ""} title="Move up">↑</button>
              <button type="button" class="ad-icon" data-lkmove="1" ${i === looks.length - 1 ? "disabled" : ""} title="Move down">↓</button>
              <button type="button" class="ad-icon x" data-lkdel title="Remove">×</button></span></div>
          <label class="ad-field"><span>Title</span><input class="ad-input" data-lk="title" maxlength="60" value="${esc(l.title)}" placeholder="e.g. Weekend uniform" /></label>
          <label class="ad-field"><span>Caption</span><input class="ad-input" data-lk="caption" maxlength="160" value="${esc(l.caption)}" placeholder="Grey Melange track + white tee + chunky sneakers" /></label>
          <div class="ad-field"><span>Products in this look (up to 4)</span>
            <div class="ad-look-prods">${lkProducts.map((p) => `<label class="${l.products.includes(p.id) ? "on" : ""}"><input type="checkbox" data-lkprod="${esc(p.id)}" ${l.products.includes(p.id) ? "checked" : ""} />
              <i class="ad-dot" style="background:${esc(p.color)}"></i>${esc(p.name)}</label>`).join("")}</div></div>
        </div>
      </div>`).join("") : `<div class="ad-card"><p class="ad-empty">No looks yet — the Lookbook page shows your product photos until you add some. Press “+ Add look”.</p></div>`;
    lkState();
  }
  $("#lkAdd").addEventListener("click", () => { looks.push({ img: "", title: "", caption: "", products: [] }); drawLooks(); $("#looks").lastElementChild.scrollIntoView({ behavior: "smooth", block: "center" }); });
  $("#looks").addEventListener("input", (e) => {
    const el = e.target.closest("[data-lk]");
    if (el) { looks[+el.closest(".ad-look").dataset.i][el.dataset.lk] = el.value; lkState(); }
  });
  $("#looks").addEventListener("change", async (e) => {
    const look = e.target.closest(".ad-look");
    if (!look) return;
    const L = looks[+look.dataset.i];
    if (e.target.matches("[data-lkprod]")) {
      const id = e.target.dataset.lkprod;
      if (e.target.checked) { if (L.products.length >= 4) { e.target.checked = false; return toast("Up to 4 products per look", true); } L.products.push(id); }
      else L.products = L.products.filter((x) => x !== id);
      e.target.parentElement.classList.toggle("on", e.target.checked);
      return lkState();
    }
    if (e.target.matches("[data-lkimg]") && e.target.files[0]) {
      look.classList.add("busy");
      try { L.img = (await API.post("/admin/uploads", { data: await shrink(e.target.files[0]) })).url; drawLooks(); }
      catch (ex) { toast(ex.message, true); }
      look.classList.remove("busy");
    }
  });
  $("#looks").addEventListener("click", (e) => {
    const look = e.target.closest(".ad-look");
    if (!look) return;
    const i = +look.dataset.i;
    const mv = e.target.closest("[data-lkmove]");
    if (mv) { const j = i + +mv.dataset.lkmove; [looks[i], looks[j]] = [looks[j], looks[i]]; return drawLooks(); }
    const del = e.target.closest("[data-lkdel]");
    if (del) { if (!sure(del, "Sure?")) return; looks.splice(i, 1); drawLooks(); }
  });
  $("#lkSave").addEventListener("click", async () => {
    const missing = looks.findIndex((l) => !l.img);
    if (missing >= 0) return toast(`Look ${missing + 1}: add a photo first`, true);
    try {
      looks = (await API.put("/admin/lookbook", { looks })).looks;
      looksSaved = JSON.stringify(looks);
      drawLooks();
      toast("Lookbook saved ✦ The site shows the new looks now");
    } catch (ex) { toast(ex.message, true); }
  });

  /* ---------- messages (Contact page) ---------- */
  let msgStatus = "new";
  segment("#msgFilter", "st", (v) => { msgStatus = v; messages(); });
  async function messages() {
    try {
      const { messages: list, counts } = await API.get("/admin/messages" + (msgStatus ? `?status=${msgStatus}` : ""));
      $$("#msgFilter [data-n]").forEach((n) => { n.textContent = counts[n.dataset.n] || ""; });
      $("#navMsgs").textContent = counts.new || "";
      $("#messages").innerHTML = list.length ? list.map((m) => {
        const subject = encodeURIComponent(`Re: ${m.topic}${m.orderNo ? " — order " + m.orderNo : ""} · HAG™`);
        const body = encodeURIComponent(`Hi ${m.name.split(" ")[0]},\n\n\n\n— Team HAG™\n\n> ${m.message.replace(/\n/g, "\n> ")}`);
        return `<article class="ad-msg ${m.status}" data-id="${m.id}">
          <header><div><b>${esc(m.name)}</b>${m.customer ? ' <span class="ad-chip lime">CUSTOMER</span>' : ""}
            <small><a href="mailto:${esc(m.email)}">${esc(m.email)}</a>${m.phone ? ` · <a href="tel:${esc(m.phone)}">${esc(m.phone)}</a>` : ""}</small></div>
            <div class="ad-msg-meta"><span class="ad-chip">${esc(m.topic).toUpperCase()}</span>${m.orderNo ? `<span class="ad-chip lime">#${esc(m.orderNo)}</span>` : ""}
            <small>${day(m.createdAt)} · ${ago(m.createdAt)}</small></div></header>
          <p>${esc(m.message)}</p>
          <footer>
            <a class="ad-btn sm lime" href="mailto:${esc(m.email)}?subject=${subject}&body=${body}" data-reply>Reply by email</a>
            ${m.status !== "done" ? `<button class="ad-btn sm" data-msg="done">Mark done</button>` : `<button class="ad-btn sm ghost" data-msg="new">Reopen</button>`}
            ${m.status === "new" ? `<button class="ad-btn sm ghost" data-msg="read">Mark read</button>` : ""}
            <button class="ad-btn sm ghost" data-msgdel>Delete</button>
          </footer></article>`; }).join("")
        : `<div class="ad-card"><p class="ad-empty">${msgStatus === "new" ? "No new messages — all caught up ✦" : "Nothing here."}</p></div>`;
    } catch (e) { fail("#messages")(e); }
  }
  $("#messages").addEventListener("click", async (e) => {
    const card = e.target.closest(".ad-msg");
    if (!card) return;
    const id = card.dataset.id, st = e.target.closest("[data-msg]"), del = e.target.closest("[data-msgdel]");
    try {
      if (e.target.closest("[data-reply]") && card.classList.contains("new")) await API.patch(`/admin/messages/${id}`, { status: "read" });
      else if (st) await API.patch(`/admin/messages/${id}`, { status: st.dataset.msg });
      else if (del) { if (!sure(del, "Click again to delete")) return; await API.del(`/admin/messages/${id}`); toast("Message deleted"); }
      else return;
      messages();
    } catch (ex) { toast(ex.message, true); }
  });
  const moveBtns = (list, i, n, used) => `
    <span class="ad-rowtools">
      <button type="button" class="ad-icon" data-move="${list}:${i}:-1" ${i === 0 ? "disabled" : ""} title="Move up">↑</button>
      <button type="button" class="ad-icon" data-move="${list}:${i}:1" ${i === n - 1 ? "disabled" : ""} title="Move down">↓</button>
      <button type="button" class="ad-icon x" data-remove="${list}:${i}" ${used || n === 1 ? "disabled" : ""}
        title="${used ? `Used by ${used} product${used > 1 ? "s" : ""} — change them first` : n === 1 ? "Keep at least one" : "Remove"}">×</button>
    </span>`;
  const inp = (list, i, k, v, attrs = "") => `<input class="ad-input" data-list="${list}" data-i="${i}" data-k="${k}" value="${esc(v)}" ${attrs} />`;
  function drawCatalog() {
    const D = draft;
    $("#catFabrics").innerHTML = D.fabrics.map((f, i) => {
      const used = usage.cat[f.key] || 0;
      return `<div class="ad-catfab">
        <div class="ad-catfab-head"><b class="ad-rank">${String(i + 1).padStart(2, "0")}</b>
          <label class="ad-field grow"><span>Name</span>${inp("fabrics", i, "name", f.name, 'maxlength="30" placeholder="e.g. Terry"')}</label>
          <span class="ad-chip ${used ? "lime" : ""}">${used ? used + " product" + (used > 1 ? "s" : "") : f.key && catalog.fabrics.some((o) => o.key === f.key) ? "no products" : "NEW"}</span>
          ${moveBtns("fabrics", i, D.fabrics.length, used)}</div>
        <div class="ad-grid2">
          <label class="ad-field"><span>Short line (home page card)</span>${inp("fabrics", i, "tagline", f.tagline, 'maxlength="80" placeholder="soft, everyday, all-season."')}</label>
          <label class="ad-field"><span>Heading (product page)</span>${inp("fabrics", i, "title", f.title, 'maxlength="80" placeholder="Soft brushed cotton"')}</label>
        </div>
        <div class="ad-grid2">
          <label class="ad-field"><span>Fabric &amp; feel</span><textarea class="ad-input" rows="3" maxlength="600" data-list="fabrics" data-i="${i}" data-k="text">${esc(f.text)}</textarea></label>
          <label class="ad-field"><span>Care</span><textarea class="ad-input" rows="3" maxlength="300" data-list="fabrics" data-i="${i}" data-k="care">${esc(f.care)}</textarea></label>
        </div>
      </div>`;
    }).join("");
    $("#catSizes").innerHTML = D.sizes.map((s, i) => `<div class="ad-catrow">
        <b class="ad-rank">${i + 1}</b>${inp("sizes", i, "value", s.value, 'maxlength="10" placeholder="XL"')}
        ${inp("sizes", i, "note", s.note, 'maxlength="40" placeholder=\'e.g. Waist 34–36"\'')}${moveBtns("sizes", i, D.sizes.length, 0)}</div>`).join("");
    $("#catFits").innerHTML = D.fits.map((f, i) => {
      const used = usage.fit[f.key] || 0;
      return `<div class="ad-catrow">
        <b class="ad-rank">${i + 1}</b>${inp("fits", i, "name", f.name, 'maxlength="30" placeholder="Bootcut"')}
        ${inp("fits", i, "note", f.note, 'maxlength="40" placeholder="Flared below the knee"')}
        <span class="ad-chip ${used ? "lime" : ""}" title="Products with this fit">${used}</span>${moveBtns("fits", i, D.fits.length, used)}</div>`;
    }).join("");
    catState();
  }
  function catState() {
    const d = dirty();
    $("#catBar").classList.toggle("dirty", d);
    $("#catState").textContent = d ? "Unsaved changes" : "All saved";
  }
  $("[data-view=catalog]", $(".ad-main")).addEventListener("input", (e) => {
    const t = e.target.closest("[data-list]");
    if (!t || !draft) return;
    draft[t.dataset.list][+t.dataset.i][t.dataset.k] = t.dataset.k === "value" ? t.value.toUpperCase() : t.value;
    catState();
  });
  $("[data-view=catalog]", $(".ad-main")).addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]"), mv = e.target.closest("[data-move]"), rm = e.target.closest("[data-remove]");
    if (add) {
      const l = add.dataset.add;
      draft[l].push(l === "fabrics" ? { key: "", name: "", tagline: "", title: "", text: "", care: "" } : l === "sizes" ? { value: "", note: "" } : { key: "", name: "", note: "" });
      drawCatalog();
      const all = $$(`[data-list="${l}"][data-k="${l === "sizes" ? "value" : "name"}"]`);
      all[all.length - 1].focus();
    } else if (mv) {
      const [l, i, d] = mv.dataset.move.split(":"), a = +i, b = a + +d;
      [draft[l][a], draft[l][b]] = [draft[l][b], draft[l][a]];
      drawCatalog();
    } else if (rm) {
      const [l, i] = rm.dataset.remove.split(":");
      draft[l].splice(+i, 1);
      drawCatalog();
    }
  });
  $("#catReset").addEventListener("click", () => { draft = JSON.parse(JSON.stringify(catalog)); drawCatalog(); });
  $("#catSave").addEventListener("click", async () => {
    try {
      catalog = (await API.put("/admin/catalog", { catalog: draft })).catalog;
      catalogAt = Date.now();
      draft = JSON.parse(JSON.stringify(catalog));
      drawCatalog();
      toast("Saved ✦ The shop shows the new fabrics, sizes and fits now");
    } catch (ex) { toast(ex.message, true); }
  });
  addEventListener("beforeunload", (e) => { if (draft && dirty() && !$('[data-view="catalog"].ad-view').hidden) e.preventDefault(); });

  /* ---------- customers ---------- */
  let customerList = [], customerSort = "new";
  segment("#customerSort", "sort", (v) => { customerSort = v; drawCustomers(); });
  $("#customerSearch").addEventListener("input", () => drawCustomers());
  async function customers() {
    try {
      customerList = (await API.get("/admin/customers")).customers;
      drawCustomers();
    } catch (e) { fail("#customers")(e); }
  }
  function drawCustomers() {
    const q = $("#customerSearch").value.trim().toLowerCase();
    const list = customerList
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.email.includes(q) || (c.phone || "").includes(q))
      .sort((a, b) => customerSort === "spent" ? b.spent - a.spent : customerSort === "orders" ? b.orders - a.orders : b.id - a.id);
    $("#customers").innerHTML = list.length ? `<table class="ad-table clickable"><thead><tr><th>Name</th><th>Email</th><th>Mobile</th><th>Joined</th><th>Orders</th><th>Spent</th><th>Last order</th></tr></thead><tbody>
      ${list.map((c) => `<tr data-customer="${c.id}"><td><b>${esc(c.name)}</b>${c.role === "admin" ? ' <span class="ad-chip">ADMIN</span>' : ""}</td><td>${esc(c.email)}</td><td>${c.phone ? "+91 " + esc(c.phone) : "—"}</td>
        <td>${day(c.joined)}</td><td>${c.orders}</td><td><b>${inr(c.spent)}</b></td><td>${c.lastOrder ? ago(c.lastOrder) : "—"}</td></tr>`).join("")}
      </tbody></table>` : `<p class="ad-empty">${customerList.length ? "No customers match." : "No customers yet."}</p>`;
  }
  $("#customers").addEventListener("click", (e) => { const r = e.target.closest("tr[data-customer]"); if (r) openCustomer(r.dataset.customer); });
  async function openCustomer(id) {
    openDrawer("CUSTOMER", "…");
    $("#dBody").innerHTML = `<p class="ad-empty">Loading…</p>`;
    try {
      const { customer: c, orders: list } = await API.get(`/admin/customers/${encodeURIComponent(id)}`);
      $("#dTitle").textContent = c.name.toUpperCase();
      $("#dKicker").textContent = `CUSTOMER SINCE ${day(c.joined).toUpperCase()}`;
      $("#dBody").innerHTML = `
        <div class="ad-stats mini">
          <div class="ad-stat lime"><small>SPENT</small><b>${inr(c.spent)}</b></div>
          <div class="ad-stat"><small>ORDERS</small><b>${list.length}</b></div>
          <div class="ad-stat"><small>AVG. ORDER</small><b>${inr(c.aov)}</b></div>
          <div class="ad-stat"><small>USUAL SIZE</small><b>${c.usualSize || "—"}</b></div>
        </div>
        <div class="ad-card"><h2>CONTACT</h2>
          <p class="ad-addr">${esc(c.email)}<br />${c.phone ? "+91 " + esc(c.phone) : "No mobile saved"}<br />${c.subscribed ? "✦ Subscribed to the newsletter" : "Not on the newsletter"}</p>
          <div class="ad-actions">
            ${c.phone ? `<a class="ad-btn ghost sm" href="tel:+91${esc(c.phone)}">☎ Call</a><a class="ad-btn ghost sm" href="https://wa.me/91${esc(c.phone)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
            <a class="ad-btn ghost sm" href="mailto:${esc(c.email)}">✉ Email</a>
          </div>
        </div>
        <div class="ad-card flush"><h2 class="pad">ORDERS</h2>${orderTable(list)}</div>`;
    } catch (e) { $("#dBody").innerHTML = `<p class="ad-empty">${esc(e.message)}</p>`; }
  }

  /* ---------- coupons ---------- */
  const today = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  async function coupons() {
    try {
      const { coupons: list } = await API.get("/admin/coupons");
      $("#coupons").innerHTML = list.length ? `<table class="ad-table"><thead><tr><th>Code</th><th>Off</th><th>Min. order</th><th>Used</th><th>Discount given</th><th>Rule</th><th>Valid until</th><th>Active</th><th></th></tr></thead><tbody>
        ${list.map((c) => {
          const expired = c.expires_at && c.expires_at < today();
          return `<tr data-code="${esc(c.code)}" class="${c.active && !expired ? "" : "off"}"><td><b>${esc(c.code)}</b>${expired ? ' <span class="ad-chip">EXPIRED</span>' : ""}</td><td>${c.percent}%</td><td>${c.min_total ? inr(c.min_total) : "—"}</td>
          <td>${c.uses}${c.max_uses ? " / " + c.max_uses : ""}</td><td>${inr(c.given)}</td><td>${c.once_per_email ? "Once per customer" : "—"}</td>
          <td><input class="ad-input sm date" type="date" value="${esc(c.expires_at || "")}" data-expiry /></td>
          <td><label class="ad-switch"><input type="checkbox" ${c.active ? "checked" : ""} data-coupon /><i></i></label></td>
          <td>${c.uses || c.code === "WELCOME10" ? "" : `<button class="ad-btn sm danger" data-delcoupon>Delete</button>`}</td></tr>`;
        }).join("")}
        </tbody></table>` : `<p class="ad-empty">No coupons yet.</p>`;
    } catch (e) { fail("#coupons")(e); }
  }
  $("#coupons").addEventListener("change", async (e) => {
    const box = e.target.closest("[data-coupon]"), exp = e.target.closest("[data-expiry]");
    if (!box && !exp) return;
    const code = e.target.closest("tr").dataset.code;
    try {
      await API.patch(`/admin/coupons/${encodeURIComponent(code)}`, box ? { active: box.checked } : { expiresAt: exp.value || null });
      toast(box ? (box.checked ? "Coupon switched on" : "Coupon switched off") : exp.value ? `${code} now runs until ${day(exp.value)}` : `${code} no longer expires`);
      coupons();
    } catch (ex) { toast(ex.message, true); coupons(); }
  });
  $("#coupons").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-delcoupon]");
    if (!b || !sure(b, "Sure?")) return;
    try { await API.del(`/admin/coupons/${encodeURIComponent(b.closest("tr").dataset.code)}`); toast("Coupon deleted"); coupons(); }
    catch (ex) { toast(ex.message, true); }
  });
  $("#couponForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    try {
      await API.post("/admin/coupons", {
        code: f.code.value, percent: Number(f.percent.value), minTotal: Number(f.minTotal.value) || 0,
        maxUses: Number(f.maxUses.value) || null, oncePerEmail: f.oncePerEmail.checked, expiresAt: f.expiresAt.value || null,
      });
      f.reset();
      fieldError(f, {});
      toast("Coupon created ✦");
      coupons();
    } catch (ex) { toast(ex.message, true); fieldError(f, ex); }
  });

  /* ---------- newsletter ---------- */
  let emails = [];
  async function subscribers() {
    try {
      const { subscribers: list } = await API.get("/admin/subscribers");
      emails = list.map((s) => s.email);
      $("#subscribers").innerHTML = list.length ? `<table class="ad-table"><thead><tr><th>Email</th><th>Joined</th></tr></thead><tbody>
        ${list.map((s) => `<tr><td>${esc(s.email)}</td><td>${day(s.created_at)}</td></tr>`).join("")}</tbody></table>` : `<p class="ad-empty">No subscribers yet.</p>`;
    } catch (e) { fail("#subscribers")(e); }
  }
  $("#copyEmails").addEventListener("click", async () => {
    if (!emails.length) return toast("No emails to copy", true);
    try { await navigator.clipboard.writeText(emails.join(", ")); toast(`${emails.length} emails copied`); }
    catch (e) { toast("Couldn't copy — use Export CSV instead", true); }
  });

  /* ---------- settings ---------- */
  async function settings() {
    try {
      const s = await API.get("/admin/settings");
      const f = $("#shipForm");
      ["freeAbove", "standard", "express", "standardDays", "expressDays"].forEach((k) => (f[k].value = s.shipping[k]));
      $("#stockForm").lowStockAt.value = s.lowStockAt;
      const bf = $("#bizForm");
      ["name", "gstin", "phone", "email", "address", "instagram", "x", "pinterest", "youtube"].forEach((k) => (bf[k].value = s.business[k] || ""));
      const em = s.email || {};
      $("#emailState").innerHTML = em.enabled
        ? `<p class="ad-ok">✓ Emails are ON · sent from <b>${esc(em.from)}</b>${em.notify ? ` · new-order alerts go to <b>${esc(em.notify)}</b>` : ""}</p>`
        : `<p class="ad-warnbox"><b>Emails are off.</b> To switch them on, add your email account's SMTP details to <code>BACKEND/.env</code>
             (<code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code>, <code>SMTP_PASS</code>, <code>MAIL_FROM</code>) and restart the server.
             Until then, orders still work — the emails are just skipped.</p>`;
      $("#emailTest").hidden = !em.enabled;
      $("#emailTest").to.value = $("#emailTest").to.value || s.me.email;
      // preview with the latest order, if there is one
      API.get("/admin/pulse").then((p) => {
        if (!p.last) return;
        $("#bizPreview").href = `invoice.html?no=${encodeURIComponent(p.last.no)}`;
        $("#bizPreview").hidden = false;
      }).catch(() => {});
      shipPreview();
      $("#meInfo").textContent = `Logged in as ${s.me.name} · ${s.me.email}`;
      $("#payInfo").innerHTML = s.payments.online
        ? `<p class="ad-addr"><span class="ad-badge pay-paid">ONLINE ON</span><br /><br />UPI and cards are taken through Razorpay. Cash on delivery is on too.</p>`
        : `<p class="ad-addr"><span class="ad-badge pay-cod">COD ONLY</span><br /><br />To take UPI and card payments, add your Razorpay keys to <code>BACKEND/.env</code> and restart the server (see README).</p>`;
    } catch (e) { toast(e.message, true); }
  }
  function shipPreview() {
    const f = $("#shipForm"), v = (k) => Number(f[k].value) || 0;
    $("#shipPreview").textContent = `Shoppers see: free shipping from ${inr(v("freeAbove"))}, otherwise ${inr(v("standard"))} · arrives in ${v("standardDays")} days, or ${v("expressDays")} days with express (+${inr(v("express"))}).`;
  }
  $("#shipForm").addEventListener("input", shipPreview);
  $("#shipForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget, v = (k) => Number(f[k].value);
    try {
      await API.patch("/admin/settings", { shipping: { freeAbove: v("freeAbove"), standard: v("standard"), express: v("express"), standardDays: v("standardDays"), expressDays: v("expressDays") } });
      fieldError(f, {});
      toast("Shipping saved ✦ Checkout uses the new rates now");
    } catch (ex) { toast(ex.message, true); fieldError(f, ex); }
  });
  $("#stockForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const s = await API.patch("/admin/settings", { lowStockAt: Number(e.currentTarget.lowStockAt.value) });
      lowAt = s.lowStockAt;
      toast(`You'll be warned at ${s.lowStockAt} pieces or fewer`);
    } catch (ex) { toast(ex.message, true); }
  });
  $("#bizForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget, err = $("#bizError");
    err.textContent = "";
    try {
      const { business: b } = await API.patch("/admin/settings", { business: {
        name: f.name.value, gstin: f.gstin.value, phone: f.phone.value, email: f.email.value, address: f.address.value,
        instagram: f.instagram.value.trim(), x: f.x.value.trim(), pinterest: f.pinterest.value.trim(), youtube: f.youtube.value.trim() } });
      f.gstin.value = b.gstin;
      fieldError(f, {});
      toast("Business details saved ✦ New invoices show them");
    } catch (ex) { err.textContent = ex.message; fieldError(f, ex); }
  });
  $("#emailTest").addEventListener("submit", async (e) => {
    e.preventDefault();
    const b = $("button", e.currentTarget);
    b.disabled = true; b.textContent = "SENDING…";
    try { const r = await API.post("/admin/email-test", { to: e.currentTarget.to.value.trim() }); toast(`Test email sent to ${r.to} ✦ Check the inbox (and spam)`); }
    catch (ex) { toast(ex.message, true); }
    b.disabled = false; b.textContent = "SEND TEST";
  });
  $("#pwForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget, err = $("#pwError");
    err.textContent = "";
    fieldError(f, {});
    if (f.next.value !== f.again.value) { err.textContent = "The two new passwords don't match"; fieldError(f, { field: "again" }); return; }
    try {
      await API.post("/admin/password", { current: f.current.value, next: f.next.value });
      f.reset();
      toast("Password changed ✦ Use the new one next time you log in");
    } catch (ex) { err.textContent = ex.message; fieldError(f, ex); }
  });

  /* ---------- activity log ---------- */
  const ACTION = {
    "order.update": "Updated order", "order.bulk": "Bulk-updated", "product.create": "Added product", "product.update": "Edited product",
    "product.delete": "Deleted product", "coupon.create": "Created coupon", "coupon.update": "Changed coupon", "coupon.delete": "Deleted coupon",
    "settings.shipping": "Changed settings", "catalog.update": "Changed catalog", "settings.stock": "Changed settings", "settings.password": "Changed password", "settings.business": "Changed settings", export: "Downloaded CSV",
    "review.update": "Changed review", "review.delete": "Deleted review", "settings.lookbook": "Changed lookbook", "settings.email": "Sent test email",
    "message.done": "Answered message", "message.delete": "Deleted message", "settings.sizechart": "Changed size chart",
  };
  async function activity() {
    try {
      const { activity: list } = await API.get("/admin/activity");
      $("#activity").innerHTML = list.length ? `<table class="ad-table"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead><tbody>
        ${list.map((a) => `<tr><td>${time(a.at)}<small>${ago(a.at)}</small></td><td>${esc(a.who)}</td>
          <td><span class="ad-act ${esc(a.action.split(".")[0])}">${esc(ACTION[a.action] || a.action)}</span> <b>${a.action.startsWith("order.update") ? "#" : ""}${esc(a.target)}</b></td>
          <td><small class="plain">${esc(a.detail)}</small></td></tr>`).join("")}</tbody></table>`
        : `<p class="ad-empty">Nothing yet — changes you make will show up here.</p>`;
    } catch (e) { fail("#activity")(e); }
  }

  boot();
})();
