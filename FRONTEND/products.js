/* =========================================================
   HAG™ — shared product data (used by index.html and product.html)
   Track pants: one silhouette, three fabrics.
   Each colour can have its own photo: put the file in /assets and change "img".
   ========================================================= */
window.HAG = (() => {
  const PHOTO = "assets/trackpant.webp";
  const products = [
    // ---- COTTON ----
    { name: "Stripe Track — Grey Melange", cat: "cotton", color: "#d9d9d6", price: 1999, stock: 24, tag: "BESTSELLER", img: PHOTO, specs: [["FABRIC", "COTTON"], ["SIZE", "S–XXL"], ["FIT", "WIDE"]] },
    { name: "Stripe Track — Jet Black", cat: "cotton", color: "#111111", price: 1999, stock: 18, img: PHOTO, specs: [["FABRIC", "COTTON"], ["SIZE", "S–XXL"], ["FIT", "WIDE"]] },
    { name: "Stripe Track — Navy", cat: "cotton", color: "#1f2a4d", price: 1999, stock: 15, img: PHOTO, specs: [["FABRIC", "COTTON"], ["SIZE", "S–XXL"], ["FIT", "WIDE"]] },
    { name: "Stripe Track — Bone White", cat: "cotton", color: "#efe9dc", price: 1999, stock: 20, img: PHOTO, specs: [["FABRIC", "COTTON"], ["SIZE", "S–XXL"], ["FIT", "WIDE"]] },
    // ---- LINEN ----
    { name: "Linen Track — Sand", cat: "linen", color: "#cdb994", price: 2499, stock: 12, tag: "NEW", img: PHOTO, specs: [["FABRIC", "LINEN"], ["SIZE", "S–XXL"], ["FIT", "RELAX"]] },
    { name: "Linen Track — Off White", cat: "linen", color: "#f1ede2", price: 2499, stock: 14, img: PHOTO, specs: [["FABRIC", "LINEN"], ["SIZE", "S–XXL"], ["FIT", "RELAX"]] },
    { name: "Linen Track — Olive", cat: "linen", color: "#6b6b45", price: 2499, stock: 9, img: PHOTO, specs: [["FABRIC", "LINEN"], ["SIZE", "S–XXL"], ["FIT", "RELAX"]] },
    { name: "Linen Track — Charcoal", cat: "linen", color: "#3d3d3b", price: 2499, stock: 11, img: PHOTO, specs: [["FABRIC", "LINEN"], ["SIZE", "S–XXL"], ["FIT", "RELAX"]] },
    // ---- DENIM ----
    { name: "Denim Track — Indigo", cat: "denim", color: "#2c3e6b", price: 2799, stock: 10, tag: "LTD", img: PHOTO, specs: [["FABRIC", "DENIM"], ["SIZE", "S–XXL"], ["FIT", "WIDE"]] },
    { name: "Denim Track — Washed Black", cat: "denim", color: "#3a3a3a", price: 2799, stock: 8, img: PHOTO, specs: [["FABRIC", "DENIM"], ["SIZE", "S–XXL"], ["FIT", "WIDE"]] },
    { name: "Denim Track — Ice Blue", cat: "denim", color: "#a9bfd6", price: 2799, stock: 11, img: PHOTO, specs: [["FABRIC", "DENIM"], ["SIZE", "S–XXL"], ["FIT", "WIDE"]] },
    { name: "Denim Track — Mid Blue", cat: "denim", color: "#4f6f9c", price: 2799, stock: 13, img: PHOTO, specs: [["FABRIC", "DENIM"], ["SIZE", "S–XXL"], ["FIT", "WIDE"]] },
  ];
  products.forEach((p, i) => {
    p.no = i + 1;
    p.id = p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  });

  // Details shown on the product page, per fabric
  const fabricInfo = {
    cotton: { title: "Soft brushed cotton", text: "Heavyweight 320 GSM cotton fleece, brushed inside for a soft, warm hand-feel. Made for every day, every season.", care: "Machine wash cold, inside out. Do not tumble dry. Iron on low." },
    linen: { title: "Breathable linen blend", text: "A light linen-cotton blend that keeps you cool in the heat. Relaxed drape with a natural, textured finish.", care: "Gentle wash cold. Line dry in shade. Iron while slightly damp." },
    denim: { title: "Rugged soft denim", text: "Mid-weight 11 oz denim with a touch of stretch. Structured look, track-pant comfort. Limited production run.", care: "Wash cold, inside out, with dark colours. Line dry to keep the colour deep." },
  };

  const inr = (n) => "₹" + n.toLocaleString("en-IN");

  /* ---------- Shipping (change these to your real rates) ---------- */
  const SHIPPING = {
    freeAbove: 2999,   // orders at or above this total ship free
    standard: 99,      // standard delivery charge below that
    express: 149,      // extra for express delivery
    standardDays: 5,   // delivery times (the admin can change all of these in Settings)
    expressDays: 2,
  };

  /* ---------- Bag (saved in the browser, shared by every page) ----------
     each line: { id, size, fit, qty } */
  const KEY = "hagBag";
  const find = (id) => products.find((p) => p.id === id);
  const read = () => {
    try { return (JSON.parse(localStorage.getItem(KEY)) || []).filter((l) => find(l.id)); } catch (e) { return []; }
  };
  const write = (lines) => {
    localStorage.setItem(KEY, JSON.stringify(lines));
    dispatchEvent(new CustomEvent("hag:bag", { detail: lines }));
  };
  const cart = {
    lines: read,
    get: () => read().reduce((n, l) => n + l.qty, 0),             // number of pieces
    add({ id, size, fit, qty = 1 }) {
      const lines = read();
      const same = lines.find((l) => l.id === id && l.size === size && l.fit === fit);
      if (same) same.qty = Math.min(10, same.qty + qty); else lines.push({ id, size, fit, qty });
      write(lines);
      return cart.get();
    },
    setQty(i, qty) { const lines = read(); if (!lines[i]) return; lines[i].qty = Math.max(1, Math.min(10, qty)); write(lines); },
    remove(i) { const lines = read(); lines.splice(i, 1); write(lines); },
    clear() { write([]); },
    subtotal: () => read().reduce((s, l) => s + find(l.id).price * l.qty, 0),
    product: find,
  };
  // the old counter key from earlier versions is no longer used
  localStorage.removeItem("hagCart");

  const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13"/><path d="M13 6l6 6-6 6"/></svg>';
  const ADD_ICON = `<span class="ab-track"><span class="ab-arrow">${ARROW}</span><span class="ab-arrow">${ARROW}</span></span>`;

  /* % off from MRP (0 when there's no MRP) */
  const offPct = (p) => (p.mrp && p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0);

  /* bottom of a product card: the colours this pant comes in on the left, price with the MRP under it on the right */
  const cardFoot = (p) => {
    const base = p.name.split(" — ")[0];
    const sibs = products.filter((x) => x.cat === p.cat && x.name.split(" — ")[0] === base);
    const shown = sibs.slice(0, 6);
    const dots = shown.map((x) => {
      const c = x.name.split(" — ")[1] || "";
      return `<button type="button" class="cdot${x.id === p.id ? " on" : ""}" style="--c:${x.color}" data-go="${x.id}" title="${c}" aria-label="${c}"></button>`;
    }).join("") + (sibs.length > shown.length ? `<small>+${sibs.length - shown.length}</small>` : "");
    const off = offPct(p);
    return `
        <div class="card-buy">
          <div class="cb-dots">${dots}<small>${sibs.length} COLOUR${sibs.length === 1 ? "" : "S"}</small></div>
          <div class="cb-price">
            <b>${inr(p.price)}</b>
            <small class="cb-mrp">${off ? `MRP <s>${inr(p.mrp)}</s> <em>${off}% OFF</em>` : "MRP incl. of all taxes"}</small>
          </div>
        </div>`;
  };

  /* small extras on every product card: ♥ wishlist, stock badge, star rating */
  const stars = (avg) => `<span class="stars" style="--r:${(avg / 5) * 100}%" aria-hidden="true">★★★★★</span>`;
  const cardExtras = (p) => {
    const low = window.HAG.lowStockAt ?? 5;
    const stock = p.stock <= 0 ? `<span class="glass-pill stock-pill out">SOLD OUT</span>`
      : p.stock <= low ? `<span class="glass-pill stock-pill">ONLY ${p.stock} LEFT</span>` : "";
    return `<button type="button" class="wish-heart" data-wish="${p.id}" aria-label="Save to wishlist"></button>${stock}`;
  };
  const cardRating = (p) => (p.rating && p.rating.count
    ? `<span class="c-rate" title="${p.rating.avg} out of 5 · ${p.rating.count} review${p.rating.count === 1 ? "" : "s"}">★ ${p.rating.avg.toFixed(1)}<small> (${p.rating.count})</small></span>` : "");

  return { products, fabricInfo, inr, cart, SHIPPING, ARROW, ADD_ICON, offPct, cardFoot, cardExtras, cardRating, stars };
})();

/* ---------- the catalog: fabrics, sizes and fits (edited in admin → Catalog) ----------
   Defaults below match the server's; the saved copy from the last visit
   is used first, then the server's version replaces it. */
(() => {
  const H = window.HAG;
  H.catalog = {
    fabrics: [
      { key: "cotton", name: "Cotton", tagline: "soft, everyday, all-season.", title: "Soft brushed cotton", text: H.fabricInfo.cotton.text, care: H.fabricInfo.cotton.care },
      { key: "linen", name: "Linen", tagline: "light, breathable, made for summer.", title: "Breathable linen blend", text: H.fabricInfo.linen.text, care: H.fabricInfo.linen.care },
      { key: "denim", name: "Denim", tagline: "rugged, structured, limited run.", title: "Rugged soft denim", text: H.fabricInfo.denim.text, care: H.fabricInfo.denim.care },
    ],
    sizes: [
      { value: "S", note: 'Waist 28–30"' }, { value: "M", note: 'Waist 30–32"' }, { value: "L", note: 'Waist 32–34"' },
      { value: "XL", note: 'Waist 34–36"' }, { value: "XXL", note: 'Waist 36–38"' },
    ],
    fits: [
      { key: "WIDE", name: "Wide Leg", note: "Loose, full length" }, { key: "RELAX", name: "Relaxed", note: "Easy, soft drape" },
      { key: "STRAIGHT", name: "Straight", note: "Clean, classic line" }, { key: "TAPERED", name: "Tapered", note: "Narrow at the ankle" },
    ],
  };
  H.fabricName = (key) => ((H.catalog.fabrics.find((f) => f.key === key) || {}).name || key || "").toUpperCase();
  H.fitName = (key) => (H.catalog.fits.find((f) => f.key === key) || H.catalog.fits[0] || { name: "" }).name;
  H.sizeRange = () => { const z = H.catalog.sizes; return z.length > 1 ? `${z[0].value}–${z[z.length - 1].value}` : (z[0] || {}).value || ""; };

  // keep the same objects (other scripts hold references to them)
  H.setCatalog = (c) => {
    if (!c || !Array.isArray(c.fabrics) || !c.fabrics.length) return;
    Object.assign(H.catalog, { fabrics: c.fabrics, sizes: c.sizes, fits: c.fits });
    Object.keys(H.fabricInfo).forEach((k) => delete H.fabricInfo[k]);
    c.fabrics.forEach((f) => (H.fabricInfo[f.key] = { title: f.title, text: f.text, care: f.care }));
  };
  try { H.setCatalog(JSON.parse(localStorage.getItem("hagCatalog"))); } catch (e) {}

  /* fill every spot on the page that names the fabrics (marked with data-fab="…") */
  const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
                 "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
  const word = (n) => WORDS[n] || String(n);
  const listOf = (a) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}` : a[0] || "");
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  H.paintCatalog = () => {
    const F = H.catalog.fabrics, n = F.length;
    const NAMES = F.map((f) => f.name.toUpperCase());
    const first = (key) => H.products.find((p) => p.cat === key);
    const text = {
      dot: NAMES.join(" · "), slash: NAMES.join(" / "), "slash-wide": NAMES.join("\u00a0 / \u00a0"),
      ring: `HAG™ STRIPE TRACK ✦ ${NAMES.join(" ✦ ")} ✦ OWN YOUR IDENTITY ✦`,
      titles: listOf(F.map((f) => (f.title || f.name).toLowerCase())),
      "count-word": word(n), "count-pad": String(n).padStart(2, "0"), plural: n === 1 ? "" : "s",
      "colours-word": word(H.products.length), "colours-plural": H.products.length === 1 ? "" : "S",
    };
    document.querySelectorAll("[data-fab]").forEach((el) => {
      const kind = el.dataset.fab;
      if (kind in text) {
        const t = el.hasAttribute("data-upper") ? text[kind].toUpperCase() : text[kind];
        if (el.dataset.fabAttr) el.setAttribute(el.dataset.fabAttr, t); else el.textContent = t;
      } else if (kind === "count") {
        el.dataset.count = n;
        if (el.textContent !== "0") el.textContent = n;
      } else if (kind === "marquee") {
        const base = `<span>STRIPE TRACK PANTS</span><b>✦</b>${NAMES.map((x) => `<span>${esc(x)}</span><b>✦</b>`).join("")}<span>EXCEPTIONAL COMFORT</span><b>✦</b>`;
        el.innerHTML = base.repeat(Number(el.dataset.repeat) || 1);
      } else if (kind === "chips") {
        const on = (el.querySelector(".chip.active") || {}).dataset?.filter || "all";
        const active = on === "all" || F.some((f) => f.key === on) ? on : "all";
        el.innerHTML = `<button class="chip${active === "all" ? " active" : ""}" data-filter="all">ALL FABRICS</button>` +
          F.map((f) => `<button class="chip${active === f.key ? " active" : ""}" data-filter="${esc(f.key)}">${esc(f.name.toUpperCase())}</button>`).join("");
      } else if (kind === "footer") {
        el.innerHTML = `<b>SHOP</b>${F.map((f) => `<a href="#collection" data-go-filter="${esc(f.key)}">${esc(f.name)} Track</a>`).join("")}<a href="#collection" data-go-filter="all">All Track Pants</a><a href="lookbook.html">Lookbook</a><a href="about.html">About HAG</a>`;
      } else if (kind === "cards") {
        el.querySelectorAll(".feat-card").forEach((card, i) => {
          const f = F[i];
          card.hidden = !f;
          if (!f) return;
          const p = first(f.key);
          card.querySelector(".feat-foot span").innerHTML = `<b>${esc(f.name.toUpperCase())}</b>${f.tagline ? " — " + esc(f.tagline) : ""}`;
          const img = card.querySelector("img");
          img.alt = `HAG ${f.name.toLowerCase()} track pant`;
          if (p && img.getAttribute("src") !== p.img) img.src = p.img;
          if (p) card.querySelector(".dot").style.background = p.color;
        });
      }
    });
  };
  H.paintCatalog();
})();

/* ---------- live products, prices, stock and shipping from the server ----------
   The list above shows instantly (or the copy saved from the last visit);
   then the shop is rebuilt from the database, so products the admin adds,
   edits, hides or deletes in admin.html show up everywhere. */
(() => {
  const H = window.HAG;
  const toShop = (l) => ({
    id: l.id, no: l.no, name: l.name, cat: l.cat, color: l.color, price: l.price, mrp: l.mrp || null, stock: l.stock,
    tag: l.tag || undefined, img: l.img, images: l.images && l.images.length ? l.images : [l.img],
    description: l.description || "", fit: l.fit || "WIDE", rating: l.rating || null,
    specs: [["FABRIC", H.fabricName(l.cat)], ["SIZE", H.sizeRange()], ["FIT", H.fitName(l.fit).toUpperCase()]],
  });
  const replace = (list) => { H.products.splice(0, H.products.length, ...list.map(toShop)); };
  H.products.forEach((p) => { p.images = [p.img]; p.description = ""; p.fit = p.specs[2][1]; p.specs[2][1] = H.fitName(p.fit).toUpperCase(); });

  // last visit's list: new products appear instantly, before the server answers
  try {
    const saved = JSON.parse(localStorage.getItem("hagProducts"));
    if (Array.isArray(saved) && saved.length) replace(saved);
  } catch (e) {}
  H.paintCatalog();

  /* footer / menu social links: filled from admin → Settings; links without an address are hidden */
  const SOCIAL = { instagram: "instagram", "x / twitter": "x", x: "x", pinterest: "pinterest", youtube: "youtube" };
  function paintSocial(social) {
    try { localStorage.setItem("hagSocial", JSON.stringify(social)); } catch (e) {}
    document.querySelectorAll(".foot-cols a, .menu-foot a, [data-social]").forEach((a) => {
      const key = a.dataset.social || SOCIAL[a.textContent.trim().toLowerCase()];
      if (!key) return;
      a.dataset.social = key;
      const url = social[key];
      a.hidden = !url;
      if (url) { a.href = url; a.target = "_blank"; a.rel = "noopener"; }
    });
    // hide a "FOLLOW" block (and the slashes in the menu) when nothing is set
    document.querySelectorAll(".foot-cols > div").forEach((col) => {
      const links = col.querySelectorAll("a[data-social]");
      if (links.length) col.hidden = [...links].every((a) => a.hidden);
    });
    document.querySelectorAll(".menu-foot span").forEach((sp) => {
      const links = [...sp.querySelectorAll("a[data-social]")];
      if (!links.length) return;
      const shown = links.filter((a) => !a.hidden);
      sp.innerHTML = "";
      shown.forEach((a, i) => { if (i) sp.append(" / "); sp.append(a); });
      links.filter((a) => a.hidden).forEach((a) => sp.append(a));
    });
  }
  try { paintSocial(JSON.parse(localStorage.getItem("hagSocial")) || {}); } catch (e) { paintSocial({}); }

  if (!window.HAGAPI) { H.ready = Promise.resolve(false); return; }
  H.payments = { online: false };
  H.ready = Promise.all([HAGAPI.get("/products"), HAGAPI.get("/config")])
    .then(([{ products }, cfg]) => {
      if (cfg.catalog) {
        H.setCatalog(cfg.catalog);
        try { localStorage.setItem("hagCatalog", JSON.stringify(cfg.catalog)); } catch (e) {}
      }
      replace(products);
      try { localStorage.setItem("hagProducts", JSON.stringify(products)); } catch (e) {}
      const s = cfg.shipping;
      Object.assign(H.SHIPPING, { freeAbove: s.freeAbove, standard: s.standard, express: s.express, standardDays: s.standardDays, expressDays: s.expressDays });
      H.payments = cfg.payments;
      H.sizeChart = cfg.sizeChart || null;     // Size guide page
      H.contact = cfg.contact || {};          // Contact page
      H.lowStockAt = cfg.lowStockAt ?? 5;
      H.lookbook = cfg.lookbook || [];
      paintSocial((cfg.contact || {}).social || {});
      H.paintCatalog();
      dispatchEvent(new CustomEvent("hag:products"));
      dispatchEvent(new CustomEvent("hag:bag", { detail: H.cart.lines() }));   // refresh bag totals
      return true;
    })
    .catch((e) => { console.warn("HAG: using built-in prices —", e.message); return false; });
})();
