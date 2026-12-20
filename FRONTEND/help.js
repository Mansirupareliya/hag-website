/* =========================================================
   HAG™ — Help pages: Shipping, Returns, Size guide, Contact
   Rates, sizes, the size chart and contact details come from
   the server (admin → Settings / Fabrics, sizes & fits).
   ========================================================= */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const H = window.HAG;
  const page = document.body.dataset.page;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------------- shared: nav, menu, toast, progress ---------------- */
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
  const toast = (msg) => {
    const t = $("#toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 2600);
  };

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
  $("#year").textContent = new Date().getFullYear();
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add("shown")));

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-open-account]") && window.HAGAccount) window.HAGAccount.open("login");
  });

  // re-draw when the server's settings arrive
  const whenReady = (fn) => { fn(); addEventListener("hag:products", fn); };

  /* =========================================================
     SHIPPING — rates and days from admin → Settings
     ========================================================= */
  if (page === "shipping") {
    whenReady(() => {
      const S = H.SHIPPING, inr = H.inr;
      const sd = S.standardDays || 5, ed = S.expressDays || 2;
      const set = (k, v) => $$(`[data-ship="${k}"]`).forEach((el) => (el.textContent = v));
      set("free", inr(S.freeAbove) + "+");
      set("freeText", inr(S.freeAbove));
      set("standard", S.standard ? inr(S.standard) : "FREE");
      set("express", "+" + inr(S.express));
      set("stdDays", `${Math.max(1, sd - 2)}–${sd} working days`);
      set("expDays", ed > 1 ? `${ed - 1}–${ed} working days` : "Next working day");
      if (H.payments && H.payments.online) set("online", "UPI and cards are accepted too.");
    });
  }

  /* =========================================================
     SIZE GUIDE — chart, unit switch, size finder, fits
     ========================================================= */
  if (page === "size") {
    const DEFAULT = {
      rows: {
        S: { waist: [28, 30], hip: [37, 39], length: 40, inseam: 29 },
        M: { waist: [30, 32], hip: [39, 41], length: 41, inseam: 29.5 },
        L: { waist: [32, 34], hip: [41, 43], length: 42, inseam: 30 },
        XL: { waist: [34, 36], hip: [43, 45], length: 42.5, inseam: 30.5 },
        XXL: { waist: [36, 38], hip: [45, 47], length: 43, inseam: 31 },
      },
      model: "",
    };
    let unit = localStorage.getItem("hagUnit") === "cm" ? "cm" : "in";
    const chart = () => H.sizeChart || DEFAULT;
    // sizes in catalog order that have measurements
    const rows = () => H.catalog.sizes.map((s) => ({ size: s.value, note: s.note, ...(chart().rows[s.value] || {}) })).filter((r) => r.waist);
    const toUnit = (inch) => (unit === "cm" ? Math.round(inch * 2.54) : Math.round(inch * 2) / 2);
    const fmt = (inch) => `${toUnit(inch)}${unit === "cm" ? "" : "″"}`;
    const fmtR = (r) => `${toUnit(r[0])}–${toUnit(r[1])}${unit === "cm" ? " cm" : "″"}`;
    const fmtOne = (x) => `${toUnit(x)}${unit === "cm" ? " cm" : "″"}`;
    let picked = null;

    function drawChart() {
      $("#chart tbody").innerHTML = rows().map((r) => `
        <tr data-size="${esc(r.size)}"${picked === r.size ? ' class="pick"' : ""}>
          <td>${esc(r.size)}</td><td>${fmtR(r.waist)}</td><td>${fmtR(r.hip)}</td><td>${fmtOne(r.length)}</td><td>${fmtOne(r.inseam)}</td>
        </tr>`).join("") || `<tr><td colspan="5">The size chart is being updated.</td></tr>`;
      $("#model").textContent = chart().model || "";
      $$("[data-u]").forEach((x) => (x.textContent = unit.toUpperCase()));
      $$("[data-ulabel]").forEach((x) => (x.textContent = unit === "cm" ? "CENTIMETRES" : "INCHES"));
      $$("#units button").forEach((b) => b.classList.toggle("on", b.dataset.unit === unit));
      const f = $("#finder");
      f.waist.placeholder = unit === "cm" ? "79" : "31";
      f.hip.placeholder = unit === "cm" ? "102" : "40";
    }

    $("#units").addEventListener("click", (e) => {
      const b = e.target.closest("[data-unit]");
      if (!b || b.dataset.unit === unit) return;
      // convert what's typed so it keeps meaning the same body
      const f = $("#finder");
      ["waist", "hip"].forEach((k) => {
        const n = parseFloat(f[k].value);
        if (n) f[k].value = b.dataset.unit === "cm" ? Math.round(n * 2.54) : Math.round((n / 2.54) * 2) / 2;
      });
      unit = b.dataset.unit;
      localStorage.setItem("hagUnit", unit);
      drawChart();
      recommend();
    });

    /* ---- the size finder ---- */
    function recommend() {
      const f = $("#finder");
      const read = (k) => { const n = parseFloat(String(f[k].value).replace(",", ".")); return n > 0 ? n : null; };
      let w = read("waist"), hip = read("hip");
      const height = read("height"), pref = f.pref.value;
      const box = $("#result");
      const list = rows();
      if (unit === "cm") { w = w && w / 2.54; hip = hip && hip / 2.54; }
      if (!w || !list.length) {
        picked = null; drawChart();
        box.innerHTML = `<div class="sg-empty"><b>?</b><span>Enter your waist to see your size.</span></div>`;
        return;
      }
      if (w < 18 || w > 70) {
        picked = null; drawChart();
        box.innerHTML = `<div class="sg-empty"><b>!</b><span>That waist looks unusual — check the units (${unit === "cm" ? "centimetres" : "inches"}).</span></div>`;
        return;
      }
      // first size whose waist (and hip) range covers you
      let i = list.findIndex((r) => w <= r.waist[1] + 0.25 && (!hip || hip <= r.hip[1] + 0.5));
      const tooBig = i === -1;
      if (tooBig) i = list.length - 1;
      const base = i;
      if (pref === "snug" && i > 0 && w <= list[i - 1].waist[1] + 1 && (!hip || hip <= list[i - 1].hip[1] + 1)) i -= 1;
      if (pref === "relaxed" && i < list.length - 1) i += 1;
      const r = list[i];
      const mid = (r.waist[0] + r.waist[1]) / 2, half = (r.waist[1] - r.waist[0]) / 2 || 1;
      let score = 100 - (Math.abs(w - mid) / (half + 1)) * 28;
      if (hip && hip > r.hip[1]) score -= 12;
      if (tooBig) score = 55;
      score = Math.max(55, Math.min(98, Math.round(score)));

      const why = [];
      const inRange = w >= r.waist[0] - 0.25 && w <= r.waist[1] + 0.25;
      why.push(inRange ? ["✓", "", `Waist ${fmtOne(w)} sits inside ${r.size} (${fmtR(r.waist)}).`]
        : w < r.waist[0] ? ["✓", "", `Waist ${fmtOne(w)} is below ${r.size} (${fmtR(r.waist)}) — the drawstring pulls it in.`]
        : ["!", "warn", `Waist ${fmtOne(w)} is a little above ${r.size} (${fmtR(r.waist)}) — the elastic stretches about 1″.`]);
      if (hip) why.push(hip <= r.hip[1] + 0.5 ? ["✓", "", `Hip ${fmtOne(hip)} fits ${r.size} (${fmtR(r.hip)}).`] : ["!", "warn", `Hip ${fmtOne(hip)} is above ${r.size} (${fmtR(r.hip)}) — it will sit closer at the seat.`]);
      if (pref !== "regular" && i !== base) why.push(["✓", "", pref === "snug" ? "One size down for the closer fit you asked for." : "One size up for the extra-roomy look you asked for."]);
      if (height) {
        const est = (height / 2.54) * 0.45, d = r.inseam - est;       // rough inseam from height
        why.push(Math.abs(d) <= 1.5 ? ["✓", "", `Length: the ${fmtOne(r.inseam)} inseam should land right at your shoes.`]
          : d > 1.5 ? ["✓", "", `Length: a little long on you — it'll stack over your shoes (that's the wide-leg look).`]
          : ["!", "warn", `Length: may sit just above the ankle for your height.`]);
      }
      if (tooBig) why.push(["!", "warn", "Your measurements are above our biggest size — message us and we'll help."]);
      const next = list[i + 1], prev = list[i - 1];
      const alt = !tooBig && pref === "regular" && next && w >= r.waist[1] - 0.5 ? `Between sizes? <b>${next.size}</b> gives a looser, more relaxed fit.`
        : !tooBig && pref === "regular" && prev && w <= r.waist[0] + 0.25 ? `Like it closer? <b>${prev.size}</b> will fit snug.` : "";

      picked = r.size;
      try { localStorage.setItem("hagMySize", r.size); } catch (e) {}
      drawChart();
      box.innerHTML = `
        <p class="hp-kicker mono" style="color:#a8a8a0;margin:0">YOUR HAG SIZE</p>
        <div class="sg-big"><b>${esc(r.size)}</b><span>${esc(r.note || "")}<br />${score}% MATCH</span></div>
        <div class="sg-meter"><i style="--w:${score}%"></i></div>
        <ul class="sg-why">${why.map(([ic, cls, t]) => `<li><i class="${cls}">${ic}</i><span>${t}</span></li>`).join("")}</ul>
        ${alt ? `<p class="sg-alt">${alt}</p>` : ""}
        <div class="sg-actions"><a class="hp-btn lime" href="index.html#collection">SHOP IN SIZE ${esc(r.size)} →</a></div>
        <p class="sg-alt">We'll remember ${esc(r.size)} and suggest it on every product page.</p>`;
    }
    let deb;
    $("#finder").addEventListener("input", () => { clearTimeout(deb); deb = setTimeout(recommend, 250); });
    $("#finder").addEventListener("change", recommend);
    $("#finder").addEventListener("submit", (e) => { e.preventDefault(); recommend(); });

    /* ---- click a row to pick it ---- */
    $("#chart").addEventListener("click", (e) => {
      const tr = e.target.closest("tr[data-size]");
      if (!tr) return;
      picked = tr.dataset.size;
      try { localStorage.setItem("hagMySize", picked); } catch (err) {}
      drawChart();
      toast(`Size ${picked} saved — we'll suggest it on product pages`);
    });

    /* ---- how to measure: highlight the matching line on the drawing ---- */
    const lightUp = (m) => {
      $$(".sg-svg g[data-m]").forEach((g) => g.classList.toggle("on", g.dataset.m === m));
      $$("#how li").forEach((li) => li.classList.toggle("on", li.dataset.m === m));
    };
    $$("#how li, .sg-svg g[data-m]").forEach((el) => {
      el.addEventListener("mouseenter", () => lightUp(el.dataset.m));
      el.addEventListener("click", () => lightUp(el.dataset.m));
    });
    $(".sg-measure").addEventListener("mouseleave", () => lightUp(null));
    $$("thead th i").forEach((i) => {
      const m = { A: "waist", B: "hip", C: "length", D: "inseam" }[i.textContent];
      i.parentElement.addEventListener("mouseenter", () => lightUp(m));
      i.parentElement.addEventListener("mouseleave", () => lightUp(null));
    });

    /* ---- fits from the catalog, each with a little silhouette ---- */
    const HEM = { WIDE: 30, RELAX: 25, STRAIGHT: 20, TAPERED: 13 };
    const leg = (key, i) => {
      const h = HEM[key] ?? [28, 24, 20, 15, 22][i % 5];
      return `<svg viewBox="0 0 80 100" aria-hidden="true"><path d="M20 4 H60 L${62 + (h - 20) / 3} 40 L${40 + h + 8} 96 H${44} L41 46 H39 L${36} 96 H${40 - h - 8} L${18 - (h - 20) / 3} 40 Z"/></svg>`;
    };
    const drawFits = () => {
      $("#fits").innerHTML = H.catalog.fits.map((f, i) =>
        `<div class="hp-card sg-fit">${leg(f.key, i)}<b>${esc(f.name)}</b><span>${esc(f.note || "")}</span></div>`).join("");
    };

    whenReady(() => {
      drawChart(); drawFits();
      const f = $("#finder");
      if (f.waist.value) recommend();
    });
  }

  /* =========================================================
     CONTACT — form → admin → Messages
     ========================================================= */
  if (page === "contact") {
    const TOPICS = ["Order & delivery", "Return / exchange", "Size help", "Product question", "Wholesale / collab", "Something else"];
    const Q = new URLSearchParams(location.search);
    const FROM_URL = { order: 0, return: 1, size: 2, product: 3, collab: 4 };
    let topic = TOPICS[FROM_URL[Q.get("topic")] ?? 0];
    const f = $("#ctForm");
    const drawTopics = () => {
      $("#topics").innerHTML = TOPICS.map((t) => `<button type="button" class="${t === topic ? "on" : ""}" data-t="${esc(t)}">${esc(t)}</button>`).join("");
      $("#orderField").style.opacity = ["Order & delivery", "Return / exchange"].includes(topic) ? 1 : .55;
    };
    drawTopics();
    $("#topics").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) { topic = b.dataset.t; drawTopics(); } });

    // fill in what we already know
    const me = window.HAGAccount && window.HAGAccount.current && window.HAGAccount.current();
    if (me) { f.name.value = me.name || ""; f.email.value = me.email || ""; f.phone.value = me.phone || ""; }
    if (Q.get("order")) f.orderNo.value = Q.get("order").slice(0, 20);
    f.message.addEventListener("input", () => ($("#ctCount").textContent = `${f.message.value.length} / 2000`));

    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      $$(".sg-input.bad", f).forEach((x) => x.classList.remove("bad"));
      const err = (msg, field) => { $("#ctErr").textContent = msg; if (field && f[field]) { f[field].closest(".sg-input").classList.add("bad"); f[field].focus(); } };
      const body = { topic, name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(),
        orderNo: f.orderNo.value.trim(), message: f.message.value.trim(), website: f.website.value };
      if (body.name.length < 2) return err("Please enter your name", "name");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email)) return err("Enter a valid email", "email");
      if (body.message.length < 10) return err("Please write a little more (at least 10 characters)", "message");
      $("#ctErr").textContent = "";
      const btn = $("[type=submit]", f);
      btn.disabled = true; btn.textContent = "SENDING…";
      try {
        await HAGAPI.post("/contact", body);
        $("#ctBox").innerHTML = `
          <div class="ct-done">
            <div class="tick"><svg viewBox="0 0 24 24" fill="none" stroke="#0d0d0d" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
            <h2>Message sent</h2>
            <p>Thanks, ${esc(body.name.split(" ")[0])}! We'll reply to <b>${esc(body.email)}</b> within one working day.</p>
            <a class="hp-btn ghost" href="index.html#collection">BACK TO THE SHOP</a>
          </div>`;
      } catch (ex) {
        err(ex.message || "Couldn't send — please try again", ex.field);
        btn.disabled = false; btn.textContent = "SEND MESSAGE →";
      }
    });

    // email / phone / WhatsApp / address from admin → Settings → Business details
    whenReady(() => {
      const c = H.contact || {};
      const digits = (c.phone || "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
      const ways = [];
      if (c.email) ways.push(`<a class="ct-way" href="mailto:${esc(c.email)}"><i>✉</i><div><small>EMAIL</small><b>${esc(c.email)}</b></div><em>↗</em></a>`);
      if (digits.length === 10) {
        ways.push(`<a class="ct-way" href="tel:+91${digits}"><i>☏</i><div><small>CALL</small><b>+91 ${digits.slice(0, 5)} ${digits.slice(5)}</b></div><em>↗</em></a>`);
        ways.push(`<a class="ct-way" href="https://wa.me/91${digits}" target="_blank" rel="noopener"><i>✆</i><div><small>WHATSAPP</small><b>Chat with us</b></div><em>↗</em></a>`);
      }
      if (c.address) ways.push(`<div class="ct-way"><i>⌂</i><div><small>STUDIO</small><b>${esc(c.address).replace(/\n/g, "<br />")}</b></div></div>`);
      if (!ways.length) ways.push(`<div class="ct-way"><i>✦</i><div><small>REPLY TIME</small><b>Within one working day</b></div></div>`);
      $("#ways").innerHTML = ways.join("");
    });

    // open now? (India time)
    const ist = new Date(Date.now() + (330 + new Date().getTimezoneOffset()) * 60000);
    const d = ist.getDay(), h = ist.getHours() + ist.getMinutes() / 60;
    const open = (d >= 1 && d <= 5 && h >= 10 && h < 19) || (d === 6 && h >= 10 && h < 17);
    $("#openNow").classList.toggle("shut", !open);
    $("#openNow span").textContent = open ? "OPEN NOW — WE'LL REPLY TODAY" : "CLOSED NOW — WE'LL REPLY NEXT WORKING DAY";
  }

  /* =========================================================
     BUSINESS DETAILS in Privacy / Terms (admin → Settings → Business details)
     ========================================================= */
  whenReady(() => {
    const c = H.contact || {};
    $$("[data-biz]").forEach((el) => {
      const k = el.dataset.biz;
      if (k === "name") el.textContent = c.name || "HAG™";
      else if (k === "address-line") el.textContent = c.address ? `, ${c.address}` : "";
      else if (k === "email-link") { if (c.email) { el.textContent = c.email; el.href = `mailto:${c.email}`; } }
      else if (c[k]) el.textContent = c[k];
    });
  });

  /* =========================================================
     ABOUT — live numbers
     ========================================================= */
  if (page === "about") whenReady(() => {
    const set = (k, v) => { const el = $(`[data-about="${k}"]`); if (el) el.textContent = v; };
    set("colours", String(H.products.length).padStart(2, "0"));
    if (H.catalog.sizes.length) set("sizes", H.catalog.sizes.length > 1 ? `${H.catalog.sizes[0].value}–${H.catalog.sizes.at(-1).value}` : H.catalog.sizes[0].value);
    const rated = H.products.filter((p) => p.rating && p.rating.count);
    if (rated.length) {
      // one rating per product family (colours share reviews)
      const fam = new Map(rated.map((p) => [p.cat + p.name.split(" — ")[0], p.rating]));
      const all = [...fam.values()], n = all.reduce((s, r) => s + r.count, 0);
      set("rating", (all.reduce((s, r) => s + r.avg * r.count, 0) / n).toFixed(1) + "★");
      set("rating-note", `from ${n} customer review${n === 1 ? "" : "s"}`);
    } else { set("rating", "NEW"); set("rating-note", "be the first to review"); }
    const img = $("[data-about-img]"), first = H.products.find((p) => p.img && !p.img.startsWith("assets/"));
    if (img && first) img.src = first.img;
  });

  /* =========================================================
     LOOKBOOK — looks from admin → Lookbook (or the product photos until it's filled in)
     ========================================================= */
  if (page === "lookbook") {
    let filter = "all";
    const looks = () => {
      if (H.lookbook && H.lookbook.length) return H.lookbook.map((l, i) => ({ ...l, i }));
      return H.products.map((p, i) => ({ i, img: p.img, title: p.name.split(" — ")[1] || p.name, caption: `${H.fabricName(p.cat)} · ${H.fitName(p.fit)} fit`, products: [p.id] }));
    };
    const draw = () => {
      const list = looks();
      const cats = [...new Set(list.flatMap((l) => l.products.map((id) => (H.products.find((p) => p.id === id) || {}).cat).filter(Boolean)))];
      $("#lkFilter").innerHTML = cats.length > 1 ? [["all", "All looks"], ...cats.map((c) => [c, H.fabricName(c)])]
        .map(([k, l]) => `<button type="button" data-lk="${esc(k)}" class="${filter === k ? "on" : ""}">${esc(l)}</button>`).join("") : "";
      const shown = list.filter((l) => filter === "all" || l.products.some((id) => (H.products.find((p) => p.id === id) || {}).cat === filter));
      $("#lkGrid").innerHTML = shown.map((l, n) => {
        const items = l.products.map((id) => H.products.find((p) => p.id === id)).filter(Boolean);
        return `<figure class="lk-look${n % 5 === 0 ? " big" : ""}">
          <div class="lk-img"><img src="${esc(l.img)}" alt="${esc(l.title || "HAG look")}" loading="lazy" /><span class="lk-no mono">LOOK ${String(l.i + 1).padStart(2, "0")}</span></div>
          <figcaption>
            ${l.title ? `<h3>${esc(l.title)}</h3>` : ""}${l.caption ? `<p>${esc(l.caption)}</p>` : ""}
            ${items.length ? `<div class="lk-shop"><small class="mono">SHOP THE LOOK</small>${items.map((p) => `
              <a href="product.html?id=${encodeURIComponent(p.id)}" class="lk-item"><img src="${esc(p.img)}" alt="" /><span><b>${esc(p.name.split(" — ")[0])}</b><small>${esc(p.name.split(" — ")[1] || "")}</small></span><em>${H.inr(p.price)}</em></a>`).join("")}</div>` : ""}
          </figcaption></figure>`;
      }).join("") || `<p class="lk-none">No looks here yet.</p>`;
    };
    $("#lkFilter").addEventListener("click", (e) => { const b = e.target.closest("[data-lk]"); if (b) { filter = b.dataset.lk; draw(); } });
    whenReady(draw);
  }
})();
