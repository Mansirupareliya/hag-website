/* =========================================================
   HAG™ — interactions & animations (vanilla JS, no libraries)
   ========================================================= */
(() => {
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const lerp = (a, b, t) => a + (b - a) * t;
  const isTouch = matchMedia("(hover: none)").matches;

  /* ---------------- Product data (from products.js) ---------------- */
  const { products, inr, cart: bag, ADD_ICON } = window.HAG;

  /* ---------------- Image fallback (if an image fails) ---------------- */
  document.addEventListener("error", (e) => {
    const img = e.target;
    if (img.tagName !== "IMG" || img.dataset.failed) return;
    img.dataset.failed = "1";
    img.style.opacity = "0";
    const fb = document.createElement("div");
    fb.className = "img-fallback";
    fb.innerHTML = '<span class="logo"><span class="hag-svg" role="img" aria-label="HAG"></span><sup>™</sup></span>';
    img.parentElement.style.position = "relative";
    img.parentElement.appendChild(fb);
  }, true);

  /* ---------------- Preloader (first visit of the session only) ---------------- */
  const preCount = $("#preCount"), preBar = $("#preBar");
  let p = 0;
  const start = performance.now();
  const DURATION = 1900;
  if (document.documentElement.classList.contains("no-pre")) {
    $("#preloader").remove();
    document.body.classList.remove("is-loading");
    document.body.classList.add("loaded");
  } else (function tick(now) {
    const t = clamp((now - start) / DURATION, 0, 1);
    p = Math.round((1 - Math.pow(1 - t, 3)) * 100);
    preCount.textContent = String(p).padStart(3, "0");
    preBar.style.width = p + "%";
    if (t < 1) requestAnimationFrame(tick);
    else setTimeout(finishLoad, 250);
  })(start);

  function finishLoad() {
    $("#preloader").classList.add("done");
    sessionStorage.setItem("hagLoaded", "1");
    setTimeout(() => {
      document.body.classList.remove("is-loading");
      document.body.classList.add("loaded");
    }, 350);
  }


  /* ---------------- Magnetic buttons ---------------- */
  function bindMagnetic(root = document) {
    if (isTouch) return;
    $$(".magnetic", root).forEach((el) => {
      if (el.dataset.mag) return;
      el.dataset.mag = 1;
      el.addEventListener("mousemove", (e) => {
        const r = el.getBoundingClientRect();
        const x = e.clientX - r.left - r.width / 2;
        const y = e.clientY - r.top - r.height / 2;
        el.style.translate = `${x * 0.3}px ${y * 0.35}px`;
      });
      el.addEventListener("mouseleave", () => {
        el.style.transition += ", translate .5s cubic-bezier(.16,1,.3,1)";
        el.style.translate = "0 0";
      });
    });
  }
  bindMagnetic();

  /* ---------------- Menu ---------------- */
  const menuBtn = $("#menuBtn"), mvTag = $("#mvTag");
  const setMenu = (open) => {
    document.body.classList.toggle("menu-open", open);
    menuBtn.setAttribute("aria-expanded", open);
    if (open) $("#nav").classList.remove("hide");
  };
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

  /* ---------------- Split text into letters ---------------- */
  $$("[data-split]").forEach((el) => {
    const text = el.textContent;
    el.innerHTML = [...text].map((ch, i) =>
      `<span class="char" style="transition-delay:${i * 0.045}s">${ch === " " ? "&nbsp;" : ch}</span>`
    ).join("");
  });

  /* ---------------- Typewriter labels ---------------- */
  function typeIt(el) {
    const full = el.dataset.type;
    let i = 0;
    el.textContent = "";
    const iv = setInterval(() => {
      el.textContent = full.slice(0, ++i);
      if (i >= full.length) clearInterval(iv);
    }, 45);
  }

  /* ---------------- Counters ---------------- */
  function countUp(el) {
    const target = +el.dataset.count;
    const t0 = performance.now();
    (function step(now) {
      const t = clamp((now - t0) / 1800, 0, 1);
      el.textContent = Math.round(target * (1 - Math.pow(1 - t, 4)));
      if (t < 1) requestAnimationFrame(step);
    })(t0);
  }

  /* ---------------- Reveal on scroll ---------------- */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target;
      el.classList.add("in");
      if (el.dataset.type) typeIt(el);
      if (el.dataset.count) countUp(el);
      io.unobserve(el);
    });
  }, { threshold: 0.18, rootMargin: "0px 0px -6% 0px" });
  $$(".reveal, [data-split], [data-type], [data-count], #footLogo").forEach((el) => io.observe(el));

  /* ---------------- Hero 3D product ---------------- */
  const hero3d = $("#hero3d"), p3dTilt = $("#p3dTilt"), p3dSpin = $("#p3dSpin");
  // one chip per fabric in admin → Catalog: its name, first colour and lowest price
  let fabrics = [];
  const buildFabrics = () => {
    fabrics = window.HAG.catalog.fabrics.map((f) => {
      const list = products.filter((p) => p.cat === f.key);
      if (!list.length) return null;
      return { name: f.name.toUpperCase(), color: list[0].color, price: Math.min(...list.map((p) => p.price)).toLocaleString("en-IN") };
    }).filter(Boolean);
    if (!fabrics.length) fabrics = [{ name: "HAG™", color: "#d7ff3a", price: "—" }];
  };
  buildFabrics();
  let fab = 0;
  const showFabric = () => {
    const f = fabrics[fab % fabrics.length];
    $("#p3dFabric").textContent = f.name;
    $("#p3dDot").style.background = f.color;
    $("#p3dPrice").textContent = f.price;
    $$(".p3d-chip.c1, .p3d-chip.c2").forEach((c) => { c.classList.remove("flash"); void c.offsetWidth; c.classList.add("flash"); });
  };
  showFabric();
  // every few seconds the product spins once and switches fabric
  setInterval(() => {
    if (document.hidden) return;
    p3dSpin.classList.remove("spin"); void p3dSpin.offsetWidth; p3dSpin.classList.add("spin");
    setTimeout(() => { fab = (fab + 1) % fabrics.length; showFabric(); }, 520);
  }, 3600);
  // tilt toward the mouse
  if (!isTouch) {
    const heroSec = $("#top");
    heroSec.addEventListener("mousemove", (e) => {
      const r = hero3d.getBoundingClientRect();
      const x = (e.clientX - (r.left + r.width / 2)) / innerWidth;
      const y = (e.clientY - (r.top + r.height / 2)) / innerHeight;
      p3dTilt.style.transform = `rotateY(${x * 40}deg) rotateX(${-y * 30}deg)`;
    });
    heroSec.addEventListener("mouseleave", () => (p3dTilt.style.transform = ""));
  }

  /* ---------------- Products grid ---------------- */
  const grid = $("#grid"), empty = $("#empty"), prodCount = $("#prodCount");
  let filter = "all", query = "";

  function cardHTML(p, i) {
    return `
      <article class="card" data-id="${p.id}" style="animation-delay:${i * 0.07}s">
        <div class="card-img">
          <img src="${p.img}" alt="${p.name}" loading="lazy" />
          ${window.HAG.offPct(p) ? `<span class="glass-pill off-pill">${window.HAG.offPct(p)}% OFF</span>` : ""}
          ${window.HAG.cardExtras(p)}
          <span class="glass-pill quick">QUICK VIEW +</span>
        </div>
        <div class="card-meta mono"><span class="colour"><i class="dot" style="background:${p.color}"></i>${p.name.split(" — ")[1] || ""}</span><span class="c-right">${window.HAG.cardRating(p)}<span class="fab">${window.HAG.fabricName(p.cat)}</span></span></div>
        ${window.HAG.cardFoot(p)}
      </article>`;
  }

  function render() {
    const list = products.filter((p) =>
      (filter === "all" || p.cat === filter) &&
      (p.name + " " + p.cat).toLowerCase().includes(query.toLowerCase())
    );
    const old = $$(".card", grid);
    old.forEach((c) => c.classList.add("out"));
    const draw = () => {
      grid.innerHTML = list.map(cardHTML).join("");
      dispatchEvent(new CustomEvent("hag:cards"));
      empty.classList.toggle("show", list.length === 0);
      prodCount.textContent = String(list.length).padStart(2, "0");
      bindCards();
    };
    old.length ? setTimeout(draw, 320) : draw();
  }

  function setFilter(f) {
    filter = f;
    $$(".chip").forEach((c) => c.classList.toggle("active", c.dataset.filter === f));
    render();
  }
  $("#chips").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (chip) setFilter(chip.dataset.filter);
  });
  let st;
  $("#search").addEventListener("input", (e) => {
    clearTimeout(st);
    st = setTimeout(() => { query = e.target.value.trim(); render(); }, 220);
  });

  function bindCards() {
    $$(".card", grid).forEach((card) => {
      if (!isTouch) {
        card.addEventListener("mousemove", (e) => {
          if (card.classList.contains("pop-open")) return;
          // card stays still on hover; only the soft light follows the mouse
          const r = card.getBoundingClientRect();
          card.style.setProperty("--mx", `${e.clientX - r.left}px`);
          card.style.setProperty("--my", `${e.clientY - r.top}px`);
        });
      }
    });
  }
  render();
  // live prices / stock arrived from the server: redraw the cards quietly
  addEventListener("hag:products", () => {
    // a fabric removed in the admin can't stay selected
    if (filter !== "all" && !window.HAG.catalog.fabrics.some((f) => f.key === filter)) filter = "all";
    $$(".chip").forEach((c) => c.classList.toggle("active", c.dataset.filter === filter));
    grid.innerHTML = "";
    render();
    buildFabrics();
    showFabric();
    measureMarquees();
  });
  // footer "Cotton Track" etc. jump to the grid already filtered
  document.addEventListener("click", (e) => { const a = e.target.closest("[data-go-filter]"); if (a) setFilter(a.dataset.goFilter); });

  /* ---------------- Open product page (photo or arrow) ---------------- */
  const cartCount = $("#cartCount"), cartBtn = $("#cartBtn");
  cartCount.textContent = bag.get();
  grid.addEventListener("click", (e) => {
    const dot = e.target.closest(".cdot");      // a colour dot opens that colour
    if (dot) { location.href = `product.html?id=${encodeURIComponent(dot.dataset.go)}`; return; }
    const hit = e.target.closest(".card-img, .add-btn");
    if (!hit) return;
    const card = hit.closest(".card");
    openProduct(card);
  });
  /* Instant page change: the card's photo + title morph straight into the
     product page (cross-document View Transitions, Chrome / Edge / Safari). */
  function openProduct(card) {
    $$(".card", grid).forEach((c) => { c.style.viewTransitionName = ""; $(".card-img", c).style.viewTransitionName = ""; });
    card.style.transform = "";
    $(".card-img", card).style.viewTransitionName = "pdp-photo";
    sessionStorage.setItem("hagLast", card.dataset.id);
    location.href = `product.html?id=${card.dataset.id}`;
  }
  // coming back from a product page: that card's photo morphs back into place
  addEventListener("pagereveal", (e) => {
    const id = sessionStorage.getItem("hagLast");
    const card = id && grid.querySelector(`.card[data-id="${id}"]`);
    $$(".card", grid).forEach((c) => { $(".card-img", c).style.viewTransitionName = ""; });
    if (!e.viewTransition || !card) return;
    $(".card-img", card).style.viewTransitionName = "pdp-photo";
    e.viewTransition.finished.finally(() => { $(".card-img", card).style.viewTransitionName = ""; });
  });
  addEventListener("pageshow", () => { cartCount.textContent = bag.get(); });

  /* ---------------- Toast ---------------- */
  let tt;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(tt);
    tt = setTimeout(() => t.classList.remove("show"), 2200);
  }

  /* ---------------- Newsletter ---------------- */
  $("#joinForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target, btn = $("button", form);
    btn.disabled = true;
    try {
      const r = await HAGAPI.post("/newsletter", { email: $("#email").value });
      toast(r.already ? `You're already in ✦ Your code: ${r.coupon}` : `Welcome to the club ✦ Use ${r.coupon} for ${r.percent}% off`);
      form.reset();
    } catch (err) {
      toast(err.message);
    }
    btn.disabled = false;
  });

  /* ---------------- Marquees ---------------- */
  const marquees = $$("[data-marquee]").map((m) => {
    const track = $(".marquee-track", m);
    const base = track.innerHTML;
    track.innerHTML = base.repeat(6);
    track.dataset.repeat = 6;      // products.js re-fills it (×6) when the fabrics change
    return { track, x: 0, dir: m.classList.contains("reverse") ? 1 : -1, set: 0, base };
  });
  const measureMarquees = () => marquees.forEach((m) => (m.set = m.track.scrollWidth / 6));
  addEventListener("load", measureMarquees);
  document.fonts && document.fonts.ready.then(measureMarquees);
  measureMarquees();

  /* ---------------- HAG diagonal pattern ---------------- */
  const pattern = $("#pattern");
  const rows = [];
  for (let r = 0; r < 48; r++) {
    const row = document.createElement("div");
    row.className = "p-row";
    row.innerHTML = '<span class="logo"><span class="hag-svg"></span></span>'.repeat(50);
    pattern.appendChild(row);
    rows.push(row);
  }

  /* ---------------- About: words light up on scroll ---------------- */
  const aboutText = $("#aboutText");
  const keys = ["confidence,", "individuality,", "modern", "unique", "style.", "extraordinary", "quality,", "creativity,", "detail."];
  aboutText.innerHTML = aboutText.textContent.trim().split(/\s+/).map((w) =>
    `<span class="w${keys.includes(w.toLowerCase()) ? " key" : ""}">${w}</span>`
  ).join(" ");
  const words = $$(".w", aboutText);

  /* ---------------- Liquid glass: light follows the mouse ---------------- */
  const glass = $(".about-card");
  glass.addEventListener("mousemove", (e) => {
    const r = glass.getBoundingClientRect();
    glass.style.setProperty("--mx", `${e.clientX - r.left}px`);
    glass.style.setProperty("--my", `${e.clientY - r.top}px`);
  });

  /* ---------------- Scroll engine (one rAF loop) ---------------- */
  const nav = $("#nav"), progress = $("#scrollProgress");
  const parallax = $$("[data-speed]");
  const darkZones = $$(".dark-sec, .footer, .dark-band");
  const about = $("#about");
  const look = $("#lookbook"), lbTrack = $("#lbTrack"), lbIndex = $("#lbIndex");
  const phoneLook = matchMedia("(max-width: 600px)");
  // phones: the look number follows the swipe
  lbTrack?.addEventListener("scroll", () => {
    if (!phoneLook.matches || !lbTrack.children.length) return;
    const step = lbTrack.children[0].getBoundingClientRect().width + 18;
    lbIndex.textContent = String(Math.min(lbTrack.children.length, Math.round(lbTrack.scrollLeft / step) + 1)).padStart(2, "0");
  }, { passive: true });
  // looks added in admin → Lookbook replace the placeholder photos
  const paintLooks = () => {
    const L = window.HAG.lookbook || [];
    if (!L.length || !lbTrack) return;
    const e = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    lbTrack.innerHTML = L.slice(0, 8).map((l, i) => `<figure class="lb-item"><a href="lookbook.html"><img src="${e(l.img)}" alt="${e(l.title || "Look " + (i + 1))}" loading="lazy" /></a>
      <figcaption><b>${String(i + 1).padStart(2, "0")}</b><span>${e((l.title || "OWN IT").toUpperCase())}</span></figcaption></figure>`).join("");
    if (lbIndex && lbIndex.nextSibling) lbIndex.nextSibling.textContent = ` — ${String(Math.min(8, L.length)).padStart(2, "0")}`;
  };
  addEventListener("hag:products", paintLooks);
  const heroTitle = $(".hero-title");
  let lastY = scrollY, smoothV = 0;

  function frame() {
    const y = scrollY;
    const vh = innerHeight;
    const v = y - lastY;
    smoothV = lerp(smoothV, v, 0.1);

    // progress bar
    const max = document.documentElement.scrollHeight - vh;
    progress.style.transform = `scaleX(${max > 0 ? y / max : 0})`;

    // nav hide / show + dark mode
    if (!document.body.classList.contains("menu-open")) {
      if (v > 4 && y > 200) nav.classList.add("hide");
      else if (v < -4) nav.classList.remove("hide");
    }
    const overDark = darkZones.some((z) => { const r = z.getBoundingClientRect(); return r.top < 50 && r.bottom > 50; });
    nav.classList.toggle("dark", overDark);

    // hero parallax
    if (y < vh * 1.5) {
      heroTitle.style.translate = `0 ${y * 0.18}px`;
      heroTitle.style.opacity = 1 - y / (vh * 1.4);
      parallax.forEach((el) => (el.style.translate = `0 ${y * -parseFloat(el.dataset.speed) * 1.2}px`));
    }

    // marquees (auto + scroll velocity)
    marquees.forEach((m) => {
      if (!m.set) return;
      m.x += m.dir * (1.1 + Math.abs(smoothV) * 0.35);
      if (m.x <= -m.set) m.x += m.set;
      if (m.x >= 0) m.x -= m.set;
      m.track.style.transform = `translate3d(${m.x}px,0,0) skewX(${clamp(-smoothV * 0.4, -12, 12)}deg)`;
    });

    // pattern rows drift with scroll
    const ar = about.getBoundingClientRect();
    if (ar.bottom > 0 && ar.top < vh) {
      const t = (vh - ar.top) / (vh + ar.height);
      rows.forEach((row, i) => (row.style.transform = `translateX(${(i % 2 ? -1 : 1) * (t - 0.5) * 420}px)`));
      const lit = Math.floor(clamp((t - 0.22) / 0.42, 0, 1) * words.length);
      words.forEach((w, i) => w.classList.toggle("on", i < lit));
    }

    // lookbook horizontal pin (phones swipe the row instead — see the scroll listener below)
    const lr = look.getBoundingClientRect();
    if (!phoneLook.matches && lr.top < vh && lr.bottom > 0) {
      const t = clamp(-lr.top / (look.offsetHeight - vh), 0, 1);
      const dist = lbTrack.scrollWidth - innerWidth;
      lbTrack.style.transform = `translate3d(${-t * dist}px,0,0)`;
      const n = lbTrack.children.length;
      lbIndex.textContent = String(Math.min(n, Math.floor(t * n) + 1)).padStart(2, "0");
    }

    lastY = y;

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  $("#year").textContent = new Date().getFullYear();
})();
