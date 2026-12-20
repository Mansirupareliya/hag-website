/* =========================================================
   HAG™ — product page extras
   · ♥ wishlist button          · "Only N left" / sold out + "email me when it's back"
   · reviews: stars, rating bars, photos, sort, write / edit a review
   Listens for "hag:pdp" from product.js (fired every time a colour is shown).
   ========================================================= */
(() => {
  const H = window.HAG, API = window.HAGAPI;
  const $ = (s, c = document) => c.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const day = (t) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const toast = (msg) => {
    const t = $("#toast"); if (!t) return;
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600);
  };
  const user = () => window.HAGAccount && window.HAGAccount.current();
  const starRow = (n, cls = "") => `<span class="rv-stars ${cls}" style="--r:${(n / 5) * 100}%" aria-label="${n} out of 5 stars">★★★★★</span>`;
  const familyKey = (p) => p.cat + "|" + p.name.split(" — ")[0];

  let product = null, data = null, loadedFor = "", sort = "new", editing = false, photos = [];

  /* ---------- stock + wishlist (every colour change) ---------- */
  function paintBuyBox(p) {
    $("#pdpWish").dataset.wish = p.id;
    if (window.HAGWish) window.HAGWish.paint();
    const low = H.lowStockAt ?? 5, out = p.stock <= 0;
    const st = $("#pdpStock");
    st.className = "stock mono" + (out ? " out" : p.stock <= low ? " low" : "");
    st.innerHTML = out ? `<i></i><span>SOLD OUT</span>` : p.stock <= low ? `<i></i><span>ONLY <b>${p.stock}</b> LEFT — ORDER SOON</span>` : `<i></i><span><span id="pStock">${p.stock}</span> IN STOCK</span>`;
    $("#buyNow").disabled = $("#addBag").disabled = out;
    document.querySelector(".pdp-actions").classList.toggle("is-out", out);
    const f = $("#pdpNotify");
    f.hidden = !out;
    if (out) {
      $(".pdp-notify-msg", f).textContent = "";
      const u = user();
      if (u && !f.email.value) f.email.value = u.email;
    }
  }
  $("#pdpNotify").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget, msg = $(".pdp-notify-msg", f), btn = $("button", f);
    const mail = f.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) { msg.textContent = "Enter a valid email"; f.email.focus(); return; }
    btn.disabled = true;
    try {
      const r = await API.post(`/products/${encodeURIComponent(product.id)}/notify`, { email: mail });
      msg.textContent = r.inStock ? "Good news — it's in stock right now! Refresh the page." : "Done ✦ We'll email you as soon as it's back.";
      f.classList.add("done");
    } catch (err) { msg.textContent = err.message; }
    btn.disabled = false;
  });

  /* ---------- reviews ---------- */
  const box = $("#reviews");
  async function load(force) {
    if (!product) return;
    const key = familyKey(product);
    if (!force && key === loadedFor && data) return draw();
    loadedFor = key;
    try { data = await API.get(`/products/${encodeURIComponent(product.id)}/reviews?sort=${sort}`); }
    catch (e) { data = { summary: { count: 0, avg: 0, dist: {}, fit: {}, withPhotos: 0 }, reviews: [], mine: null, verified: false }; }
    draw();
  }

  function draw() {
    const s = data.summary, list = data.reviews;
    // small rating link under the title
    const link = $("#pdpRating");
    link.hidden = !s.count;
    if (s.count) link.innerHTML = `${starRow(s.avg, "sm")} <b>${s.avg.toFixed(1)}</b> <span>${s.count} review${s.count === 1 ? "" : "s"}</span>`;

    const max = Math.max(1, ...Object.values(s.dist || {}));
    const allPhotos = list.flatMap((r) => r.photos.map((u) => ({ u, r })));
    const mine = data.mine;

    box.innerHTML = `
      <div class="rv-head">
        <h2 class="giant" id="rvTitle">REVIEWS</h2>
        <button type="button" class="rv-write" data-rv="write">${mine ? "EDIT YOUR REVIEW" : "WRITE A REVIEW"} <span>→</span></button>
      </div>
      ${s.count ? `
      <div class="rv-top">
        <div class="rv-score">
          <b>${s.avg.toFixed(1)}</b>${starRow(s.avg)}
          <small>Based on ${s.count} review${s.count === 1 ? "" : "s"}${data.reviews.some((r) => r.verified) ? " · verified buyers marked ✓" : ""}</small>
        </div>
        <div class="rv-bars">
          ${[5, 4, 3, 2, 1].map((n) => `<div class="rv-bar"><span>${n}★</span><i><em style="width:${((s.dist[n] || 0) / max) * 100}%"></em></i><small>${s.dist[n] || 0}</small></div>`).join("")}
        </div>
      </div>` : `
      <div class="rv-empty"><b>No reviews yet.</b><span>Own a pair? Be the first to tell others how it feels and fits.</span></div>`}
      ${allPhotos.length ? `<div class="rv-photos" aria-label="Customer photos">${allPhotos.slice(0, 12).map((x, i) =>
        `<button type="button" data-photo="${i}"><img src="${esc(x.u)}" alt="Photo from ${esc(x.r.name)}" loading="lazy" /></button>`).join("")}</div>` : ""}
      <div class="rv-form-wrap" id="rvFormWrap" ${editing ? "" : "hidden"}></div>
      ${mine && mine.status === "hidden" ? `<p class="rv-note">Your review is hidden by the shop. You can edit it and save again.</p>` : ""}
      ${s.count > 1 ? `<div class="rv-sort" role="group" aria-label="Sort reviews">
        ${[["new", "Newest"], ["top", "Highest"], ["low", "Lowest"], ["photos", "With photos"]].map(([k, l]) =>
          `<button type="button" data-sort="${k}" class="${sort === k ? "on" : ""}">${l}</button>`).join("")}</div>` : ""}
      <div class="rv-list">${list.map(card).join("")}</div>`;
    box._photos = allPhotos;
    if (editing) form();
  }

  function card(r) {
    return `<article class="rv-card">
      <header>
        <div class="rv-who"><span class="rv-avatar">${esc(r.name[0] || "H")}</span><div><b>${esc(r.name)}</b>
          ${r.verified ? `<small class="rv-ver">✓ Verified buyer</small>` : `<small>${day(r.createdAt)}</small>`}</div></div>
        <div class="rv-when">${starRow(r.rating, "sm")}${r.verified ? `<small>${day(r.createdAt)}</small>` : ""}</div>
      </header>
      ${r.title ? `<h4>${esc(r.title)}</h4>` : ""}
      <p>${esc(r.body)}</p>
      <div class="rv-tags">${r.colour ? `<span>${esc(r.colour)}</span>` : ""}${r.size ? `<span>Size ${esc(r.size)}</span>` : ""}${r.edited ? `<span class="dim">edited</span>` : ""}</div>
      ${r.photos.length ? `<div class="rv-card-photos">${r.photos.map((u) => `<button type="button" data-big="${esc(u)}"><img src="${esc(u)}" alt="" loading="lazy" /></button>`).join("")}</div>` : ""}
      ${r.reply ? `<div class="rv-reply"><b>HAG™ replied</b><p>${esc(r.reply)}</p></div>` : ""}
    </article>`;
  }

  /* ---------- write / edit ---------- */
  function form() {
    const wrap = $("#rvFormWrap");
    wrap.hidden = false;
    const u = user();
    if (!u) {
      wrap.innerHTML = `<div class="rv-login"><b>Log in to write a review</b><span>So we can show a ✓ Verified buyer badge when you've bought it.</span>
        <button type="button" data-rv="login">LOG IN / SIGN UP</button></div>`;
      return;
    }
    const m = data.mine || {};
    const sizes = H.catalog.sizes.map((s) => s.value);
    let mySize = m.size || "";
    try { if (!mySize) mySize = localStorage.getItem("hagMySize") || ""; } catch (e) {}
    photos = (m.photos || []).slice();
    wrap.innerHTML = `
      <form class="rv-form" id="rvForm" novalidate>
        <div class="rv-form-head"><b>${data.mine ? "Edit your review" : "Write a review"}</b>
          <small>${data.verified ? "✓ You bought this — your review gets a Verified buyer badge." : "Reviewing as " + esc(u.name.split(" ")[0])}</small></div>
        <div class="rv-pick" role="radiogroup" aria-label="Your rating">
          ${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" data-star="${n}" aria-label="${n} star${n > 1 ? "s" : ""}" aria-checked="${m.rating === n}">★</button>`).join("")}
          <span class="rv-pick-word" id="rvWord">${m.rating ? ["", "Not for me", "It's okay", "Good", "Really good", "Love it"][m.rating] : "Tap to rate"}</span>
        </div>
        <input type="hidden" name="rating" value="${m.rating || ""}" />
        <label class="rv-field"><span>Title <i>(optional)</i></span><input name="title" maxlength="80" value="${esc(m.title || "")}" placeholder="e.g. Softest pants I own" /></label>
        <label class="rv-field"><span>Your review</span><textarea name="body" maxlength="1500" rows="4" placeholder="How does it feel, fit and look? Would you buy it again?">${esc(m.body || "")}</textarea></label>
        <div class="rv-row">
          <label class="rv-field"><span>Size you bought</span><select name="size"><option value="">—</option>${sizes.map((s) => `<option${s === mySize ? " selected" : ""}>${esc(s)}</option>`).join("")}</select></label>        </div>
        <div class="rv-field"><span>Photos <i>(up to 3)</i></span>
          <div class="rv-upl" id="rvUpl"></div>
        </div>
        <p class="rv-err" role="alert"></p>
        <div class="rv-actions">
          <button type="submit" class="rv-submit">${data.mine ? "SAVE REVIEW" : "POST REVIEW"}</button>
          <button type="button" class="rv-cancel" data-rv="cancel">Cancel</button>
          ${data.mine ? `<button type="button" class="rv-del" data-rv="delete">Delete my review</button>` : ""}
        </div>
      </form>`;
    drawPhotos();
    lightStars();
  }
  function drawPhotos() {
    const u = $("#rvUpl");
    if (!u) return;
    u.innerHTML = photos.map((src, i) => `<span class="rv-thumb"><img src="${esc(src)}" alt="" /><button type="button" data-unphoto="${i}" aria-label="Remove photo">×</button></span>`).join("") +
      (photos.length < 3 ? `<label class="rv-add"><input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden /><b>+</b><small>Add photo</small></label>` : "");
  }
  function shrink(file) {
    return new Promise((resolve, reject) => {
      const fail = () => reject(new Error(`${file.name} couldn't be read`));
      const reader = new FileReader();
      reader.onerror = fail;
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const k = Math.min(1, 1400 / Math.max(img.width, img.height));
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          const webp = c.toDataURL("image/webp", 0.82);
          resolve(webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/jpeg", 0.85));
        };
        img.onerror = fail;
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  box.addEventListener("change", async (e) => {
    if (e.target.type !== "file") return;
    const files = [...e.target.files].slice(0, 3 - photos.length);
    const add = $(".rv-add", box);
    if (add) add.classList.add("busy");
    for (const f of files) {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { toast("Use JPG, PNG or WebP photos"); continue; }
      try { photos.push((await API.post("/reviews/photos", { data: await shrink(f) })).url); }
      catch (err) { toast(err.message); }
    }
    drawPhotos();
  });

  box.addEventListener("click", async (e) => {
    const t = e.target;
    const act = t.closest("[data-rv]")?.dataset.rv;
    if (act === "write") {
      editing = true; draw();
      $("#rvFormWrap").scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (act === "cancel") { editing = false; draw(); return; }
    if (act === "login") { window.HAGAccount && window.HAGAccount.open("login"); return; }
    if (act === "delete") {
      const b = t.closest("[data-rv]");
      if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to delete"; return; }
      try { await API.del(`/reviews/mine/${data.mine.id}`); editing = false; toast("Your review was deleted"); load(true); } catch (err) { toast(err.message); }
      return;
    }
    const star = t.closest("[data-star]");
    if (star) {
      const n = +star.dataset.star, f = $("#rvForm");
      f.rating.value = n;
      f.querySelectorAll("[data-star]").forEach((b) => b.setAttribute("aria-checked", +b.dataset.star === n));
      $("#rvWord").textContent = ["", "Not for me", "It's okay", "Good", "Really good", "Love it"][n];
      lightStars(n);
      return;
    }
    const un = t.closest("[data-unphoto]");
    if (un) { photos.splice(+un.dataset.unphoto, 1); drawPhotos(); return; }
    const so = t.closest("[data-sort]");
    if (so) { sort = so.dataset.sort; load(true); return; }
    const ph = t.closest("[data-photo]");
    if (ph) return lightbox(box._photos[+ph.dataset.photo].u);
    const big = t.closest("[data-big]");
    if (big) return lightbox(big.dataset.big);
  });
  // stars: light up to the hovered / chosen one
  function lightStars(n) {
    const f = $("#rvForm");
    if (!f) return;
    const v = n ?? Number(f.rating.value || 0);
    f.querySelectorAll("[data-star]").forEach((b) => b.classList.toggle("lit", +b.dataset.star <= v));
  }
  box.addEventListener("pointerover", (e) => { const s = e.target.closest("[data-star]"); if (s) lightStars(+s.dataset.star); });
  box.addEventListener("pointerout", (e) => { if (e.target.closest("[data-star]")) lightStars(); });

  box.addEventListener("submit", async (e) => {
    if (e.target.id !== "rvForm") return;
    e.preventDefault();
    const f = e.target, err = $(".rv-err", f), btn = $(".rv-submit", f);
    err.textContent = "";
    const body = {
      rating: Number(f.rating.value), title: f.title.value.trim(), body: f.body.value.trim(),
      size: f.size.value, photos,
    };
    if (!body.rating) { err.textContent = "Tap the stars to give a rating"; return; }
    if (body.body.length < 10) { err.textContent = "Tell us a little more (at least 10 characters)"; f.body.focus(); return; }
    btn.disabled = true; btn.textContent = "SAVING…";
    try {
      const r = await API.post(`/products/${encodeURIComponent(product.id)}/reviews`, body);
      editing = false;
      toast(r.updated ? "Review updated ✦" : "Thanks for your review ✦");
      await load(true);
      box.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (ex) {
      err.textContent = ex.status === 401 ? "Please log in again" : ex.message;
      btn.disabled = false; btn.textContent = "TRY AGAIN";
    }
  });

  /* ---------- photo viewer ---------- */
  function lightbox(src) {
    const d = document.createElement("div");
    d.className = "rv-lightbox";
    d.innerHTML = `<img src="${esc(src)}" alt="Customer photo" /><button type="button" aria-label="Close">×</button>`;
    const close = () => { d.remove(); removeEventListener("keydown", key); };
    const key = (ev) => ev.key === "Escape" && close();
    d.addEventListener("click", close);
    addEventListener("keydown", key);
    document.body.appendChild(d);
  }

  /* ---------- wiring ---------- */
  function show(p) {
    product = p;
    paintBuyBox(p);
    load(false);
  }
  addEventListener("hag:pdp", (e) => show(e.detail));
  addEventListener("hag:user", () => { if (product) { loadedFor = ""; load(true); } });
  if (H.pdp) show(H.pdp);
  if (location.hash === "#reviews") H.ready && H.ready.then(() => setTimeout(() => box.scrollIntoView({ block: "start" }), 400));
})();
