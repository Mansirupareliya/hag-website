/* =========================================================
   HAG™ — wishlist (♥ save for later)
   Saved in this browser for everyone; when logged in it is also
   kept in the account, so it follows the shopper to other devices.
   Any element with data-wish="<product id>" becomes a heart button.
   Needs products.js (and account.js for the logged-in sync).
   ========================================================= */
(() => {
  const H = window.HAG, API = window.HAGAPI;
  const $ = (s, c = document) => c.querySelector(s);
  const KEY = "hagWish";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const HEART = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.4-9.3C1.4 8.2 3.3 4.8 6.7 4.5c2-.2 3.9.9 5.3 2.7 1.4-1.8 3.3-2.9 5.3-2.7 3.4.3 5.3 3.7 4.1 6.7-1.9 4.7-9.4 9.3-9.4 9.3z"/></svg>`;

  let ids = [];
  try { const a = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(a)) ids = a.filter((x) => typeof x === "string"); } catch (e) {}

  const loggedIn = () => Boolean(window.HAGAccount && window.HAGAccount.current());
  const has = (id) => ids.includes(id);
  function store(push = true) {
    try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch (e) {}
    paint();
    if (push && loggedIn() && API) API.put("/wishlist", { ids }).catch(() => {});
  }
  function toast(msg) {
    const t = $("#toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove("show"), 2200);
  }
  function toggle(id) {
    const p = H.products.find((x) => x.id === id);
    if (has(id)) { ids = ids.filter((x) => x !== id); toast("Removed from your wishlist"); }
    else { ids = [...ids, id]; toast(`♥ Saved${p ? " — " + p.name.split(" — ")[1] : ""}${loggedIn() ? "" : " · log in to keep it on every device"}`); }
    store();
  }

  /* logged in: merge this browser's hearts with the account's */
  async function sync() {
    if (!loggedIn() || !API) return;
    try {
      const { ids: saved } = await API.get("/wishlist");
      const merged = [...new Set([...saved, ...ids])];
      const changed = merged.length !== saved.length;
      ids = merged;
      store(changed);
    } catch (e) {}
  }

  /* ---------- heart buttons + nav count ---------- */
  function paint() {
    document.querySelectorAll("[data-wish]").forEach((b) => {
      const on = has(b.dataset.wish);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on);
      b.setAttribute("aria-label", on ? "Remove from wishlist" : "Save to wishlist");
      if (!b.firstElementChild) b.innerHTML = HEART;
    });
    const live = ids.filter((id) => H.products.some((p) => p.id === id));
    const n = $("#wishCount");
    if (n) { n.textContent = live.length; n.hidden = !live.length; }
    if (wrap.classList.contains("open")) draw();
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-wish]");
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    toggle(b.dataset.wish);
    b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop");
  }, true);   // capture: runs before the card's own "open product" click

  /* nav button (next to the bag) */
  const cartBtn = $("#cartBtn");
  if (cartBtn && !$("#wishBtn")) {
    const b = document.createElement("button");
    b.className = "circle-btn wish-btn magnetic";
    b.id = "wishBtn";
    b.setAttribute("aria-label", "Wishlist");
    b.innerHTML = `${HEART}<span class="cart-count wish-count" id="wishCount" hidden>0</span>`;
    cartBtn.before(b);
    b.addEventListener("click", () => open());
  }

  /* pages with the ☰ menu: account + wishlist live inside the menu, only the bag stays in the header
     (the header buttons stay in the page, hidden by CSS, so their counters keep working) */
  const menuLinks = $("#menu .menu-links"), menuBtn = $("#menuBtn");
  if (menuLinks && menuBtn && !$("#menuActs")) {
    const USER = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>`;
    const acts = document.createElement("div");
    acts.className = "menu-acts";
    acts.id = "menuActs";
    acts.innerHTML = `
      <button type="button" class="ma-btn" data-ma="account">${USER}<span id="maAccLabel">Log in / Sign up</span></button>
      <button type="button" class="ma-btn" data-ma="wish">${HEART}<span>Wishlist</span><b id="maWishN" hidden>0</b></button>`;
    menuLinks.after(acts);
    const closeMenu = () => { document.body.classList.remove("menu-open"); menuBtn.setAttribute("aria-expanded", "false"); };
    acts.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ma]");
      if (!b) return;
      closeMenu();
      if (b.dataset.ma === "wish") open();
      else if (window.HAGAccount) window.HAGAccount.open();
    });
    // fresh labels each time the menu opens: signed-in name and saved count
    const sync = () => {
      const u = window.HAGAccount && window.HAGAccount.current();
      $("#maAccLabel").textContent = u ? `My account · ${u.name.split(" ")[0]}` : "Log in / Sign up";
      const n = $("#wishCount"), m = $("#maWishN");
      m.textContent = n ? n.textContent : "0";
      m.hidden = !n || n.hidden;
    };
    menuBtn.addEventListener("click", sync);
    sync();
  }

  /* ---------- the drawer ---------- */
  const wrap = document.createElement("div");
  wrap.className = "bag wish";
  wrap.id = "wish";
  wrap.setAttribute("aria-hidden", "true");
  wrap.innerHTML = `
    <div class="bag-shade" data-close></div>
    <aside class="bag-panel" role="dialog" aria-modal="true" aria-label="Your wishlist">
      <header class="bag-head">
        <div><p class="bag-kicker">HAG™ / SAVED FOR LATER</p><h2 class="bag-title">WISHLIST <sup id="wishPieces">0</sup></h2></div>
        <button class="bag-x" data-close aria-label="Close wishlist">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </header>
      <p class="wish-note" id="wishNote"></p>
      <div class="bag-list" id="wishList"></div>
    </aside>`;
  document.body.appendChild(wrap);

  function draw() {
    const list = ids.map((id) => H.products.find((p) => p.id === id)).filter(Boolean);
    $("#wishPieces", wrap).textContent = list.length;
    $("#wishNote", wrap).innerHTML = loggedIn() ? "Saved to your account ✦"
      : `Saved in this browser. <button type="button" class="acc-link" data-wlogin>Log in</button> to keep them on every device.`;
    $("#wishList", wrap).innerHTML = list.length ? list.map((p, i) => {
      const [base, colour] = p.name.split(" — ");
      const off = H.offPct ? H.offPct(p) : 0;
      const stock = p.stock <= 0 ? `<span class="wish-stock out">SOLD OUT</span>` : p.stock <= (H.lowStockAt ?? 5) ? `<span class="wish-stock">ONLY ${p.stock} LEFT</span>` : "";
      return `<article class="bag-item in" style="--i:${i}">
        <a href="product.html?id=${encodeURIComponent(p.id)}" class="bag-img"><img src="${esc(p.img)}" alt="${esc(p.name)}" /></a>
        <div class="bag-info">
          <div class="bag-top"><h3>${esc(base)}</h3>
            <button class="bag-remove" data-wremove="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
          <p class="bag-colour"><i class="dot" style="background:${esc(p.color)}"></i>${esc(colour || "")}</p>
          <div class="bag-tags"><span>${esc(H.fabricName(p.cat))}</span>${stock}</div>
          <div class="bag-bottom">
            <b class="bag-price">${H.inr(p.price)}${p.mrp && off ? ` <s>${H.inr(p.mrp)}</s>` : ""}</b>
            <a class="wish-go" href="product.html?id=${encodeURIComponent(p.id)}">${p.stock > 0 ? "CHOOSE SIZE" : "VIEW"} →</a>
          </div>
        </div>
      </article>`;
    }).join("") : `
      <div class="bag-empty">
        <div class="wish-empty-heart">${HEART}</div>
        <p>Nothing saved yet.<br /><small>Tap the ♥ on any pair to keep it here.</small></p>
        <a href="index.html#collection" class="bag-shop">SHOP TRACK PANTS →</a>
      </div>`;
  }
  function open() {
    if (window.HAGBag) window.HAGBag.close();
    if (window.HAGAccount) window.HAGAccount.close();
    draw();
    wrap.classList.add("open");
    wrap.setAttribute("aria-hidden", "false");
    document.documentElement.classList.add("bag-lock");
    setTimeout(() => $(".bag-x", wrap).focus({ preventScroll: true }), 300);
  }
  function close() {
    wrap.classList.remove("open");
    wrap.setAttribute("aria-hidden", "true");
    document.documentElement.classList.remove("bag-lock");
  }
  wrap.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) return close();
    if (e.target.closest("[data-wlogin]")) { close(); return window.HAGAccount && window.HAGAccount.open("login"); }
    const r = e.target.closest("[data-wremove]");
    if (r) { ids = ids.filter((x) => x !== r.dataset.wremove); store(); }
  });
  addEventListener("keydown", (e) => e.key === "Escape" && wrap.classList.contains("open") && close());
  addEventListener("storage", (e) => { if (e.key === KEY) { try { ids = JSON.parse(e.newValue) || []; } catch (x) {} paint(); } });
  addEventListener("hag:products", paint);
  addEventListener("hag:cards", paint);          // product grids redrawn
  addEventListener("hag:user", (e) => { if (e.detail) sync(); else paint(); });   // logged in / out (account.js)
  if (H.ready) H.ready.then(() => { paint(); sync(); });
  paint();

  window.HAGWish = { open, close, has, toggle, paint, ids: () => ids.slice() };
})();
