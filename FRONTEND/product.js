/* =========================================================
   HAG™ — product page (buy now)
   ========================================================= */
(() => {
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const isTouch = matchMedia("(hover: none)").matches;
  const H = window.HAG;
  const { products, fabricInfo, inr, cart, ADD_ICON } = H;

  /* ---------------- Which product? ---------------- */
  const params = new URLSearchParams(location.search);
  // the product asked for in the link; a brand-new one may only arrive with the server list
  let wanted = params.get("id");
  let product = products.find((p) => p.id === wanted) || products[0];

  /* ---------------- Page arrive animation ---------------- */
  requestAnimationFrame(() => document.body.classList.add("shown"));

  /* ---------------- Shapes used in the glass dropdowns ---------------- */
  const SHAPES = [
    '<circle cx="12" cy="12" r="7"/>',
    '<path d="M12 5l7.5 13h-15z"/>',
    '<rect x="5.5" y="5.5" width="13" height="13" rx="1.5"/>',
    '<path d="M12 4l7 4v8l-7 4-7-4V8z"/>',
    '<path d="M12 4.5l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L4.8 9.8l5-.7z"/>',
  ];
  const shape = (i) => `<svg class="lg-shape" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">${SHAPES[i % SHAPES.length]}</svg>`;

  // sizes and fits come from admin → Catalog
  const SIZES = () => H.catalog.sizes.map((s) => ({ value: s.value, note: s.note }));
  const FITS = () => H.catalog.fits.map((f) => ({ value: f.name, note: f.note }));
  const fitFor = (p) => H.fitName(p.fit);

  /* =========================================================
     Liquid glass select (field morphs into a glass menu)
     ========================================================= */
  const selects = [];
  const optionsHTML = (options) => options.map((o, i) => `
            <button type="button" class="lg-opt" role="option" data-value="${o.value}" style="--i:${i}">
              ${shape(i)}<span class="lg-o-main">${o.value}</span><small>${o.note}</small>
              <svg class="lg-tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
            </button>`).join("");
  function makeSelect(root, label, options, initial) {
    const placeholder = root.dataset.placeholder;
    root.innerHTML = `
      <button type="button" class="lg-trigger" aria-haspopup="listbox" aria-expanded="false">
        <span class="lg-label">${label}</span>
        <span class="lg-value"><span class="lg-val-in">${placeholder}</span></span>
        <svg class="lg-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
      </button>
      <div class="lg-panel" role="listbox" aria-label="${label}">
        <span class="lg-lens" aria-hidden="true"></span>
        <div class="lg-opts">${optionsHTML(options)}</div>
      </div>`;
    const trigger = $(".lg-trigger", root), panel = $(".lg-panel", root), valIn = $(".lg-val-in", root);
    const api = {
      root, value: null,
      open() {
        selects.forEach((s) => s !== api && s.close());
        const h = trigger.offsetHeight + $(".lg-opts", root).scrollHeight + 12;
        root.style.setProperty("--open-h", h + "px");
        root.classList.remove("press"); void root.offsetWidth; root.classList.add("press");
        root.classList.add("open");
        root.classList.remove("error");
        trigger.setAttribute("aria-expanded", "true");
      },
      close() {
        root.classList.remove("open");
        panel.classList.remove("has-lens");
        trigger.setAttribute("aria-expanded", "false");
      },
      set(v, animate = true) {
        api.value = v;
        $$(".lg-opt", root).forEach((o) => o.classList.toggle("selected", o.dataset.value === v));
        valIn.textContent = v;
        root.classList.add("has-value");
        if (animate) { valIn.classList.remove("swap"); void valIn.offsetWidth; valIn.classList.add("swap"); }
      },
      // new list from the admin: keep the choice if it still exists
      setOptions(list) {
        $(".lg-opts", root).innerHTML = optionsHTML(list);
        if (api.value && list.some((o) => o.value === api.value)) api.set(api.value, false);
        else { api.value = null; valIn.textContent = placeholder; root.classList.remove("has-value"); }
      },
    };
    trigger.addEventListener("click", (e) => { e.stopPropagation(); root.classList.contains("open") ? api.close() : api.open(); });
    panel.addEventListener("click", (e) => {
      e.stopPropagation();
      const opt = e.target.closest(".lg-opt");
      if (!opt) return;
      api.set(opt.dataset.value);
      setTimeout(api.close, 140);
    });
    panel.addEventListener("mouseover", (e) => {
      const opt = e.target.closest(".lg-opt");
      if (!opt) return;
      panel.style.setProperty("--ly", opt.offsetTop + $(".lg-opts", root).offsetTop + "px");
      panel.style.setProperty("--lh", opt.offsetHeight + "px");
      panel.classList.add("has-lens");
    });
    if (initial) api.set(initial, false);
    selects.push(api);
    return api;
  }
  document.addEventListener("click", () => selects.forEach((s) => s.close()));
  addEventListener("keydown", (e) => e.key === "Escape" && selects.forEach((s) => s.close()));

  const sizeSel = makeSelect($("#sizeSelect"), "SIZE", SIZES());
  const fitSel = makeSelect($("#fitSelect"), "FIT", FITS(), product && fitFor(product));

  /* ---------------- Render product ---------------- */
  function render(p, animate) {
    product = p;
    const [base, colour] = p.name.split(" — ");
    document.title = `HAG™ — ${p.name}`;
    $("#crumbName").textContent = p.name;
    $("#pTitle").textContent = base;
    $("#pColour").textContent = colour;
    $("#pDot").style.background = p.color;
    $("#pPrice").textContent = inr(p.price);
    const off = H.offPct(p);
    $("#pMrp").hidden = $("#pOff").hidden = !off;
    if (off) { $("#pMrp").textContent = "MRP " + inr(p.mrp); $("#pOff").textContent = off + "% OFF"; }
    $("#pFabric").textContent = H.fabricName(p.cat);
    $("#pTag").textContent = p.tag || `NO. ${String(p.no).padStart(2, "0")}`;
    if ($("#pStock")) $("#pStock").textContent = p.stock;
    $("#pdpFab").textContent = H.fabricName(p.cat);
    $("#pdpNo").textContent = `${String(p.no).padStart(2, "0")} / ${String(products.length).padStart(2, "0")}`;
    $("#pdpImg").src = p.img; $("#pdpImg").alt = p.name;
    const info = fabricInfo[p.cat] || Object.values(fabricInfo)[0] || { title: "", text: "", care: "" };
    $("#accFabric").textContent = p.description || `${info.title}. ${info.text}`;
    $("#accCare").textContent = info.care;
    fitSel.set(fitFor(p), false);
    renderThumbs(p);

    const siblings = products.filter((x) => x.cat === p.cat);
    $("#colourCount").textContent = `— ${siblings.length} OPTIONS`;
    $("#swatches").innerHTML = siblings.map((x) =>
      `<button class="swatch${x === p ? " active" : ""}" data-id="${x.id}" style="--c:${x.color}" aria-label="${x.name.split(" — ")[1]}"><i></i><span>${x.name.split(" — ")[1]}</span></button>`
    ).join("");
    // only the fabric this listing was given in admin
    $("#fabricTabs").innerHTML =
      `<button class="fab-tab active" data-cat="${p.cat}"><b>${H.fabricName(p.cat)}</b><small>${inr(p.price)}</small></button>`;

    renderRelated();
    window.HAG.pdp = p;
    dispatchEvent(new CustomEvent("hag:pdp", { detail: p }));   // wishlist, stock alert, reviews (pdp-extra.js)
    if (animate || !wanted || p.id === wanted || window.HAG.synced) {
      wanted = p.id;
      history.replaceState(null, "", `?id=${p.id}`);
      sessionStorage.setItem("hagLast", p.id);
    }   // so "Back" morphs into the right card
    if (animate) {
      $$(".pdp-swap").forEach((el) => { el.classList.remove("pdp-swap"); });
      ["#pdpMain", "#pTitle", "#pColour", "#pPrice"].forEach((s) => { const el = $(s); void el.offsetWidth; el.classList.add("pdp-swap"); });
    }
  }
  $("#swatches").addEventListener("click", (e) => {
    const b = e.target.closest(".swatch");
    if (b && b.dataset.id !== product.id) render(products.find((x) => x.id === b.dataset.id), true);
  });
  $("#fabricTabs").addEventListener("click", (e) => {
    const b = e.target.closest(".fab-tab");
    if (b && b.dataset.cat !== product.cat) render(products.find((x) => x.cat === b.dataset.cat), true);
  });

  /* ---------------- Gallery: thumbs, tilt, zoom lens ----------------
     one photo -> 4 close-up crops of it; several photos (uploaded in admin) -> one thumb each */
  const main = $("#pdpMain"), img = $("#pdpImg"), tilt = $("#pdpTilt"), lens = $("#pdpLens");
  const CROPS = [["50% 30%", 1, "Full view"], ["62% 26%", 2.2, "Logo detail"], ["72% 55%", 1.9, "Stripe detail"], ["40% 10%", 1.8, "Waist detail"]];
  function renderThumbs(p) {
    const pics = p.images && p.images.length > 1 ? p.images.slice(0, 5) : null;
    const items = pics ? pics.map((src, i) => [src, "50% 50%", 1, `Photo ${i + 1}`]) : CROPS.map(([pos, z, l]) => [p.img, pos, z, l]);
    $("#thumbs").innerHTML = items.map(([src, pos, z, label], i) =>
      `<button class="thumb${i ? "" : " active"}" data-src="${src}" data-pos="${pos}" data-zoom="${z}" aria-label="${label}"><img src="${src}" alt="" style="object-position:${pos}${z > 1 ? `;transform:scale(${z})` : ""}" /></button>`
    ).join("");
    img.style.objectPosition = items[0][1];
    img.style.setProperty("--z", 1);
  }
  $("#thumbs").addEventListener("click", (e) => {
    const t = e.target.closest(".thumb");
    if (!t) return;
    $$(".thumb").forEach((x) => x.classList.toggle("active", x === t));
    img.classList.remove("img-in"); void img.offsetWidth; img.classList.add("img-in");
    if (img.getAttribute("src") !== t.dataset.src) img.src = t.dataset.src;
    img.style.objectPosition = t.dataset.pos;
    img.style.setProperty("--z", t.dataset.zoom);
  });
  if (!isTouch) {
    main.addEventListener("mousemove", (e) => {
      const r = main.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      tilt.style.transform = `rotateY(${(x - 0.5) * 8}deg) rotateX(${(0.5 - y) * 8}deg)`;
      lens.style.left = e.clientX - r.left + "px";
      lens.style.top = e.clientY - r.top + "px";
      lens.style.backgroundImage = `url("${img.src}")`;
      lens.style.backgroundSize = `${r.width * 2.4}px auto`;
      lens.style.backgroundPosition = `${x * 100}% ${y * 100}%`;
      main.classList.add("zooming");
    });
    main.addEventListener("mouseleave", () => { tilt.style.transform = ""; main.classList.remove("zooming"); });
  }

  /* ---------------- Quantity ---------------- */
  let qty = 1;
  const qVal = $("#qVal");
  const setQty = (n) => { qty = Math.max(1, Math.min(10, n)); qVal.textContent = qty; qVal.classList.remove("bump"); void qVal.offsetWidth; qVal.classList.add("bump"); };
  $("#qMinus").addEventListener("click", () => setQty(qty - 1));
  $("#qPlus").addEventListener("click", () => setQty(qty + 1));

  /* ---------------- Bag / Buy now ---------------- */
  const cartCount = $("#cartCount"), cartBtn = $("#cartBtn");
  cartCount.textContent = cart.get();
  function needSize() {
    if (product.stock < 1) { toast("Sorry — this colour is sold out"); return true; }
    if (qty > product.stock) { toast(`Only ${product.stock} left — please lower the quantity`); return true; }
    if (sizeSel.value) return false;
    const r = sizeSel.root;
    r.classList.remove("error"); void r.offsetWidth; r.classList.add("error");
    toast("Please select your size first");
    setTimeout(() => sizeSel.open(), 450);
    return true;
  }
  function flyToBag(done) {
    const from = img.getBoundingClientRect(), to = cartBtn.getBoundingClientRect();
    const fly = img.cloneNode();
    fly.className = "fly"; fly.removeAttribute("id");
    Object.assign(fly.style, { left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px" });
    document.body.appendChild(fly);
    requestAnimationFrame(() => {
      fly.style.transform = `translate(${to.left + to.width / 2 - (from.left + from.width / 2)}px, ${to.top + to.height / 2 - (from.top + from.height / 2)}px) scale(.04) rotate(25deg)`;
      fly.style.opacity = ".3";
    });
    setTimeout(() => {
      fly.remove();
      cart.add({ id: product.id, size: sizeSel.value, fit: fitSel.value, qty });
      cartCount.classList.remove("bump"); void cartCount.offsetWidth; cartCount.classList.add("bump");
      done && done();
    }, 900);
  }
  let busy = false;
  $("#addBag").addEventListener("click", (e) => {
    e.stopPropagation();
    if (busy || needSize()) return;
    busy = true;
    const b = e.currentTarget;
    b.classList.add("done"); b.textContent = "ADDED ✓";
    setTimeout(() => { b.classList.remove("done"); b.textContent = "ADD TO BAG"; }, 1800);
    flyToBag(() => { busy = false; window.HAGBag && window.HAGBag.open(); });
  });
  $("#buyNow").addEventListener("click", (e) => {
    e.stopPropagation();
    if (busy || needSize()) return;
    busy = true;
    const b = e.currentTarget;
    b.classList.add("going");
    flyToBag(() => { location.href = "checkout.html"; });
  });

  /* ---------------- Related products ---------------- */
  function renderRelated() {
    const list = products.filter((x) => x.cat === product.cat && x !== product)
      .concat(products.filter((x) => x.cat !== product.cat)).slice(0, 4);
    $("#related").innerHTML = list.map((p, i) => `
      <article class="card" data-id="${p.id}" style="animation-delay:${i * 0.07}s">
        <div class="card-img">
          <img src="${p.img}" alt="${p.name}" loading="lazy" />
          ${H.offPct(p) ? `<span class="glass-pill off-pill">${H.offPct(p)}% OFF</span>` : ""}
          ${H.cardExtras(p)}
          <span class="glass-pill quick">QUICK VIEW +</span>
        </div>
        <div class="card-meta mono"><span class="colour"><i class="dot" style="background:${p.color}"></i>${p.name.split(" — ")[1]}</span><span class="c-right">${H.cardRating(p)}<span class="fab">${window.HAG.fabricName(p.cat)}</span></span></div>
        ${H.cardFoot(p)}
      </article>`).join("");
    dispatchEvent(new CustomEvent("hag:cards"));
  }
  $("#related").addEventListener("click", (e) => {
    const dot = e.target.closest(".cdot");
    if (dot) { location.href = `product.html?id=${encodeURIComponent(dot.dataset.go)}`; return; }
    const hit = e.target.closest(".card-img, .add-btn");
    if (!hit) return;
    const card = hit.closest(".card");
    // hand the shared names to the clicked card so it morphs into the next page
    $("#pdpMain").style.viewTransitionName = "none";
    $("#pTitle").style.viewTransitionName = "none";
    $(".card-img", card).style.viewTransitionName = "pdp-photo";
    location.href = `product.html?id=${card.dataset.id}`;
  });

  /* ---------------- Back: instant, photo morphs back into its card ---------------- */
  $(".back-link").addEventListener("click", (e) => {
    e.preventDefault();
    let fromHome = false;
    try {
      const ref = new URL(document.referrer);
      fromHome = ref.origin === location.origin && (ref.pathname.endsWith("/") || ref.pathname.endsWith("/index.html"));
    } catch (err) {}
    if (fromHome && history.length > 1) history.back();
    else location.href = "index.html#collection";
  });

  /* ---------------- Nav, menu, toast, misc ---------------- */
  const menuBtn = $("#menuBtn"), mvTag = $("#mvTag");
  const setMenu = (open) => { document.body.classList.toggle("menu-open", open); menuBtn.setAttribute("aria-expanded", open); };
  menuBtn.addEventListener("click", () => setMenu(!document.body.classList.contains("menu-open")));
  $$(".menu-link").forEach((a) => {
    a.addEventListener("click", () => setMenu(false));
    a.addEventListener("mouseenter", () => {
      if (mvTag.textContent === a.dataset.tag) return;
      mvTag.textContent = a.dataset.tag;
      mvTag.classList.remove("swap"); void mvTag.offsetWidth; mvTag.classList.add("swap");
    });
  });
  addEventListener("keydown", (e) => e.key === "Escape" && setMenu(false));

  let tt;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 2400);
  }

  // split heading letters + reveal
  $$("[data-split]").forEach((el) => {
    el.innerHTML = [...el.textContent].map((ch, i) => `<span class="char" style="transition-delay:${i * 0.035}s">${ch === " " ? "&nbsp;" : ch}</span>`).join("");
  });
  const io = new IntersectionObserver((en) => en.forEach((x) => { if (x.isIntersecting) { x.target.classList.add("in"); io.unobserve(x.target); } }), { threshold: 0.2 });
  $$("[data-split]").forEach((el) => io.observe(el));

  // nav hide on scroll + progress
  const nav = $("#nav"), progress = $("#scrollProgress");
  let lastY = scrollY;
  addEventListener("scroll", () => {
    const y = scrollY, v = y - lastY;
    if (!document.body.classList.contains("menu-open")) {
      if (v > 4 && y > 200) nav.classList.add("hide"); else if (v < -4) nav.classList.remove("hide");
    }
    const max = document.documentElement.scrollHeight - innerHeight;
    progress.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    lastY = y;
  }, { passive: true });
  addEventListener("pageshow", (e) => {
    cartCount.textContent = cart.get();
    if (e.persisted) {
      busy = false;
      $("#buyNow").classList.remove("going");
      $("#pdpMain").style.viewTransitionName = "";
      $("#pTitle").style.viewTransitionName = "";
      $$("#related .card-img, #related h3").forEach((x) => (x.style.viewTransitionName = ""));
    }
  });

  $("#year").textContent = new Date().getFullYear();
  render(product, false);
  // live price / stock from the server
  /* "Your size" chip — saved by the size finder on size-guide.html */
  function mySize() {
    const box = $("#mySize");
    let s = null;
    try { s = localStorage.getItem("hagMySize"); } catch (e) {}
    if (!box || !s || !SIZES().some((o) => o.value === s)) { if (box) box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `Your size <b>${s}</b> <u role="button" tabindex="0">${sizeSel.value === s ? "selected ✓" : "use it"}</u> <a href="size-guide.html">change</a>`;
  }
  $("#mySize")?.addEventListener("click", (e) => {
    if (!e.target.closest("u")) return;
    const s = localStorage.getItem("hagMySize");
    if (s) { sizeSel.set(s); mySize(); }
  });
  $("#mySize")?.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.closest("u")) e.target.click(); });
  $("#sizeSelect").addEventListener("click", () => setTimeout(mySize, 0));
  mySize();

  addEventListener("hag:products", () => {
    window.HAG.synced = true;
    sizeSel.setOptions(SIZES());
    fitSel.setOptions(FITS());
    mySize();
    product = products.find((p) => p.id === wanted) || products[0];
    if (!product) return;
    render(product, false);
  });
})();
