/* =========================================================
   HAG™ — Add-to-cart drawer (liquid glass), used on every page
   Needs products.js first. Opens from the bag button (#cartBtn).
   ========================================================= */
(() => {
  const { inr, cart, SHIPPING } = window.HAG;
  const $ = (s, c = document) => c.querySelector(s);

  /* ---------- build the drawer once ---------- */
  const wrap = document.createElement("div");
  wrap.className = "bag";
  wrap.id = "bag";
  wrap.setAttribute("aria-hidden", "true");
  wrap.innerHTML = `
    <div class="bag-shade" data-close></div>
    <aside class="bag-panel" role="dialog" aria-modal="true" aria-label="Your bag">
      <header class="bag-head">
        <div>
          <p class="bag-kicker">HAG™ / YOUR BAG</p>
          <h2 class="bag-title">BAG <sup id="bagPieces">0</sup></h2>
        </div>
        <button class="bag-x" data-close aria-label="Close bag">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </header>
      <div class="bag-ship" id="bagShip">
        <p id="bagShipText"></p>
        <div class="bag-bar"><i id="bagBar"></i></div>
      </div>
      <div class="bag-list" id="bagList"></div>
      <footer class="bag-foot" id="bagFoot">
        <div class="bag-row"><span>Subtotal</span><b id="bagSub">₹0</b></div>
        <div class="bag-row dim"><span>Shipping</span><span id="bagShipCost">—</span></div>
        <div class="bag-row total"><span>Total</span><b id="bagTotal">₹0</b></div>
        <a href="checkout.html" class="bag-checkout" id="bagCheckout"><span>CHECKOUT</span><span class="bn-arrow"></span></a>
        <button class="bag-continue" data-close>Continue shopping</button>
      </footer>
    </aside>`;
  document.body.appendChild(wrap);

  const list = $("#bagList", wrap);

  function draw(animate) {
    const lines = cart.lines();
    const pieces = cart.get(), sub = cart.subtotal();
    $("#bagPieces", wrap).textContent = pieces;
    const count = $("#cartCount");
    if (count) count.textContent = pieces;
    wrap.classList.toggle("empty", lines.length === 0);

    // free shipping progress
    const left = SHIPPING.freeAbove - sub;
    $("#bagShipText", wrap).innerHTML = left > 0
      ? `Add <b>${inr(left)}</b> more for <b>free shipping</b>`
      : `<b>You've unlocked free shipping ✦</b>`;
    $("#bagBar", wrap).style.width = Math.min(100, (sub / SHIPPING.freeAbove) * 100) + "%";
    const ship = lines.length === 0 ? 0 : left > 0 ? SHIPPING.standard : 0;
    $("#bagSub", wrap).textContent = inr(sub);
    $("#bagShipCost", wrap).textContent = lines.length === 0 ? "—" : ship ? inr(ship) : "FREE";
    $("#bagTotal", wrap).textContent = inr(sub + ship);

    if (!lines.length) {
      list.innerHTML = `
        <div class="bag-empty">
          <div class="logo bag-empty-logo"><span class="hag-svg" role="img" aria-label="HAG"></span><sup>™</sup></div>
          <p>Your bag is empty.</p>
          <a href="index.html#collection" class="bag-shop">SHOP TRACK PANTS →</a>
        </div>`;
      return;
    }
    list.innerHTML = lines.map((l, i) => {
      const p = cart.product(l.id);
      const [base, colour] = p.name.split(" — ");
      return `
        <article class="bag-item${animate ? " in" : ""}" data-i="${i}" style="--i:${i}">
          <a href="product.html?id=${p.id}" class="bag-img"><img src="${p.img}" alt="${p.name}" /></a>
          <div class="bag-info">
            <div class="bag-top">
              <h3>${base}</h3>
              <button class="bag-remove" data-remove="${i}" aria-label="Remove ${p.name}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>
              </button>
            </div>
            <p class="bag-colour"><i class="dot" style="background:${p.color}"></i>${colour}</p>
            <div class="bag-tags">
              <span>${window.HAG.fabricName(p.cat)}</span><span>SIZE ${l.size}</span><span>${l.fit.toUpperCase()}</span>
            </div>
            <div class="bag-bottom">
              <div class="bag-qty">
                <button data-qty="${i}" data-d="-1" aria-label="Less">−</button>
                <span>${l.qty}</span>
                <button data-qty="${i}" data-d="1" aria-label="More">+</button>
              </div>
              <b class="bag-price">${inr(p.price * l.qty)}</b>
            </div>
          </div>
        </article>`;
    }).join("");
  }

  /* ---------- open / close ---------- */
  function open() {
    if (window.HAGAccount) window.HAGAccount.close();
    draw(true);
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
    const q = e.target.closest("[data-qty]");
    if (q) {
      const i = +q.dataset.qty, line = cart.lines()[i];
      if (line) cart.setQty(i, line.qty + +q.dataset.d);
      return;
    }
    const r = e.target.closest("[data-remove]");
    if (r) {
      const item = r.closest(".bag-item");
      item.classList.add("out");
      setTimeout(() => cart.remove(+r.dataset.remove), 380);
    }
  });
  addEventListener("keydown", (e) => e.key === "Escape" && wrap.classList.contains("open") && close());
  addEventListener("hag:bag", () => draw(false));
  addEventListener("pageshow", () => draw(false));
  addEventListener("storage", (e) => e.key === "hagBag" && draw(false));   // another tab changed the bag

  const btn = $("#cartBtn");
  if (btn) btn.addEventListener("click", open);

  draw(false);
  window.HAGBag = { open, close };
})();
