/* =========================================================
   HAG™ — Login / Sign up drawer (slides in from the right,
   same liquid glass as the bag). Opens from the account
   button (#accBtn) in the nav.
   Accounts, orders and tracking come from the backend (/api).
   ========================================================= */
(() => {
  const { inr } = window.HAG;
  const API = window.HAGAPI;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];

  /* ---------- session ----------
     The real login is an httpOnly cookie set by the server. A copy of the
     public details (name, email, phone) is kept here so the nav can show
     the initial instantly; it's checked against the server on every page. */
  const SESSION = "hagUser";
  localStorage.removeItem("hagUsers");                 // old browser-only accounts are no longer used
  const current = () => { try { return JSON.parse(localStorage.getItem(SESSION)); } catch (e) { return null; } };
  function setUser(u) {
    const pub = u ? { name: u.name, email: u.email, phone: u.phone || "", role: u.role } : null;
    const before = localStorage.getItem(SESSION);
    if (pub) localStorage.setItem(SESSION, JSON.stringify(pub)); else localStorage.removeItem(SESSION);
    if (before !== localStorage.getItem(SESSION)) dispatchEvent(new CustomEvent("hag:user", { detail: pub }));
  }
  async function signIn(email, password, remember) {
    const { user } = await API.post("/auth/login", { email, password, remember });
    setUser(user);
    return user;
  }
  async function signUp(data) {
    const { user } = await API.post("/auth/signup", data);
    setUser(user);
    return user;
  }
  async function signOut() {
    try { await API.post("/auth/logout"); } catch (e) {}
    orders = [];
    setUser(null);
  }
  // is the cookie still valid?
  API.get("/auth/me").then(({ user }) => setUser(user)).catch(() => {});

  /* ---------- icons ---------- */
  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="eye-off" d="M4 4l16 16"/></svg>';
  const pw = (name, label, auto, err) => `
    <label class="af pw"><input name="${name}" type="password" autocomplete="${auto}" placeholder=" " required /><span>${label}</span>
      <button type="button" class="af-eye" aria-label="Show password">${EYE}</button><em>${err}</em></label>`;
  const field = (name, label, type, auto, err, extra = "") => `
    <label class="af ${extra}">${extra === "phone" ? '<i class="pre">+91</i>' : ""}<input name="${name}" type="${type}" autocomplete="${auto}" ${type === "tel" ? 'inputmode="numeric" maxlength="10"' : ""} placeholder=" " required /><span>${label}</span><em>${err}</em></label>`;

  /* ---------- build the drawer ---------- */
  const wrap = document.createElement("div");
  wrap.className = "bag acc";
  wrap.id = "acc";
  wrap.setAttribute("aria-hidden", "true");
  wrap.innerHTML = `
    <div class="bag-shade" data-close></div>
    <aside class="bag-panel acc-panel" role="dialog" aria-modal="true" aria-label="Your account">
      <header class="bag-head">
        <div>
          <p class="bag-kicker" id="accKicker">HAG™ / ACCOUNT</p>
          <h2 class="bag-title acc-title" id="accTitle">WELCOME<br />BACK</h2>
        </div>
        <button class="bag-x" data-close aria-label="Close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </header>

      <div class="acc-body" id="accGuest">
        <div class="acc-tabs" role="tablist">
          <i class="acc-pill"></i>
          <button type="button" role="tab" data-tab="login" class="on" aria-selected="true">LOG IN</button>
          <button type="button" role="tab" data-tab="signup" aria-selected="false">SIGN UP</button>
        </div>

        <div class="acc-slider">
          <form class="acc-form" id="loginForm" data-form="login" novalidate>
            <p class="acc-lead">Log in to check out faster and see your orders.</p>
            ${field("email", "Email", "email", "email", "Enter a valid email")}
            ${pw("password", "Password", "current-password", "Enter your password")}
            <div class="acc-row">
              <label class="acc-check"><input type="checkbox" name="remember" checked /><i></i>Remember me</label>
              <button type="button" class="acc-link" id="forgot">Forgot password?</button>
            </div>
            <p class="acc-error" role="alert"></p>
            <button type="submit" class="bag-checkout acc-submit"><span>LOG IN</span><span class="bn-arrow"></span></button>
            <p class="acc-switch">New to HAG? <button type="button" class="acc-link" data-go="signup">Create an account</button></p>
          </form>

          <form class="acc-form" id="signupForm" data-form="signup" novalidate>
            <p class="acc-lead">Join the club — early drops, members-only prices.</p>
            ${field("name", "Full name", "text", "name", "Please enter your name")}
            ${field("email", "Email", "email", "email", "Enter a valid email")}
            ${field("phone", "Mobile number", "tel", "tel-national", "Enter a 10-digit mobile number", "phone")}
            ${pw("password", "Create password", "new-password", "Use at least 8 characters with a number")}
            <div class="acc-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><span id="pwLabel"></span></div>
            <label class="acc-check terms"><input type="checkbox" name="terms" /><i></i>I agree to the <a href="terms.html" target="_blank" rel="noopener">Terms</a> &amp; <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a></label>
            <p class="acc-error" role="alert"></p>
            <button type="submit" class="bag-checkout acc-submit"><span>CREATE ACCOUNT</span><span class="bn-arrow"></span></button>
            <p class="acc-switch">Already a member? <button type="button" class="acc-link" data-go="login">Log in</button></p>
          </form>
        </div>

        <ul class="acc-perks mono tiny">
          <li>✦ EARLY ACCESS TO DROPS</li><li>✦ FASTER CHECKOUT</li><li>✦ TRACK YOUR ORDERS</li>
        </ul>
        <button type="button" class="acc-wish" id="accFindOpen"><span>⌕</span> Track an order <b class="mono tiny">NO LOGIN NEEDED</b><i class="acc-go">→</i></button>
      </div>

      <div class="acc-body" id="accFind" hidden>
        <button type="button" class="trk-back mono tiny" id="findBack"><span class="bl-arrow">←</span> BACK</button>
        <form class="acc-form acc-find" id="findForm" novalidate>
          <p class="acc-lead">Enter your order number (on your confirmation screen, e.g. HAG-1A2B3C4) and the mobile number you ordered with.</p>
          <label class="af"><input name="no" type="text" autocomplete="off" autocapitalize="characters" maxlength="20" placeholder=" " required /><span>Order number</span><em>Enter your order number</em></label>
          ${field("phone", "Mobile number", "tel", "tel-national", "Enter a 10-digit mobile number", "phone")}
          <p class="acc-error" role="alert"></p>
          <button type="submit" class="bag-checkout acc-submit"><span>TRACK ORDER</span><span class="bn-arrow"></span></button>
        </form>
      </div>

      <div class="acc-body" id="accUser" hidden>
        <div class="acc-profile">
          <div class="acc-avatar" id="accAvatar">H</div>
          <div><h3 id="accName">—</h3><p id="accEmail">—</p></div>
        </div>
        <div class="acc-stats">
          <div><b id="accOrders">0</b><small class="mono tiny">ORDERS</small></div>
          <div><b id="accSpent">₹0</b><small class="mono tiny">SPENT</small></div>
          <div><b>CLUB</b><small class="mono tiny">MEMBER</small></div>
        </div>
        <h4 class="acc-h mono tiny">RECENT ORDERS</h4>
        <div class="acc-orders" id="accOrderList"></div>
        <a class="acc-wish acc-all" href="orders.html"><span>▤</span> All my orders &amp; tracking<i class="acc-go">→</i></a>
        <button type="button" class="acc-wish" id="accWish"><span>♥</span> My wishlist <b id="accWishN"></b><i class="acc-go">→</i></button>
        <div class="acc-actions">
          <a href="index.html#collection" class="bag-checkout"><span>SHOP TRACK PANTS</span><span class="bn-arrow"></span></a>
          <button type="button" class="bag-continue" id="logout">Log out</button>
        </div>
      </div>

      <div class="acc-body" id="accTrack" hidden>
        <button type="button" class="trk-back mono tiny" id="trkBack"><span class="bl-arrow">←</span> MY ACCOUNT</button>
        <div class="trk-card" id="trkCard"></div>
        <h4 class="acc-h mono tiny">TRACKING</h4>
        <ol class="trk-line" id="trkLine"></ol>
        <h4 class="acc-h mono tiny">ITEMS</h4>
        <div class="trk-items" id="trkItems"></div>
        <div class="trk-info" id="trkInfo"></div>
        <button type="button" class="trk-cancel" id="trkCancel" hidden>Cancel this order</button>
      </div>
      <div class="acc-ok" id="accOk" hidden aria-live="polite">
        <i class="acc-ok-fill"></i>
        <div class="acc-ok-in">
          <svg class="acc-ok-check" viewBox="0 0 80 80"><circle cx="40" cy="40" r="36" /><path d="M24 41l11 11 22-24" /></svg>
          <p class="mono tiny" id="accOkKicker">ACCOUNT CREATED</p>
          <h3 id="accOkTitle">WELCOME</h3>
          <div class="acc-ok-bar"><i></i></div>
        </div>
      </div>
    </aside>`;
  document.body.appendChild(wrap);

  /* ---------- tabs ---------- */
  function tab(name) {
    wrap.dataset.tab = name;
    $$(".acc-tabs button", wrap).forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on);
    });
    $("#accTitle", wrap).innerHTML = name === "login" ? "WELCOME<br />BACK" : "JOIN<br />THE CLUB";
    $$(".acc-error", wrap).forEach((e) => (e.textContent = ""));
    const f = $(`[data-form="${name}"]`, wrap);
    setTimeout(() => f.querySelector("input").focus({ preventScroll: true }), 420);
  }
  wrap.addEventListener("click", (e) => {
    // only the tab / link buttons (the drawer itself also carries data-tab)
    const t = e.target.closest("button[data-tab], button[data-go]");
    if (t) tab(t.dataset.tab || t.dataset.go);
  });

  /* ---------- show / hide password ---------- */
  wrap.addEventListener("click", (e) => {
    const eye = e.target.closest(".af-eye");
    if (!eye) return;
    const input = eye.parentElement.querySelector("input");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    eye.classList.toggle("on", show);
    eye.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });

  /* ---------- validation ---------- */
  const rules = {
    name: (v) => v.trim().length >= 2,
    email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()),
    phone: (v) => /^[6-9]\d{9}$/.test(v),
    password: (v, form) => form.id === "loginForm" ? v.length > 0 : v.length >= 8 && /\d/.test(v),
  };
  function check(input, show) {
    const ok = rules[input.name](input.value, input.form);
    const box = input.closest(".af");
    if (show || ok) { box.classList.remove("bad"); if (!ok) { void box.offsetWidth; box.classList.add("bad"); } }
    return ok;
  }
  $$(".af input", wrap).forEach((i) => {
    i.addEventListener("blur", () => i.value && check(i, true));
    i.addEventListener("input", () => { if (i.closest(".af").classList.contains("bad")) check(i, false); });
  });
  const phone = $("#signupForm [name=phone]", wrap);
  phone.addEventListener("input", () => (phone.value = phone.value.replace(/\D/g, "")));

  // password strength
  const newPw = $("#signupForm [name=password]", wrap), meter = $(".acc-meter", wrap);
  newPw.addEventListener("input", () => {
    const v = newPw.value;
    let s = 0;
    if (v.length >= 8) s++;
    if (/\d/.test(v)) s++;
    if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++;
    if (/[^A-Za-z0-9]/.test(v) || v.length >= 12) s++;
    meter.dataset.s = v ? s : 0;
    $("#pwLabel", wrap).textContent = v ? ["TOO WEAK", "WEAK", "OKAY", "GOOD", "STRONG"][s] : "";
  });

  function busy(form, on, label) {
    const b = $(".acc-submit", form);
    b.classList.toggle("loading", on);
    $("span", b).textContent = label;
  }
  function fail(form, msg) {
    const p = $(".acc-error", form);
    p.textContent = msg;
    p.classList.remove("show"); void p.offsetWidth; p.classList.add("show");
  }

  $("#loginForm", wrap).addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const bad = [f.email, f.password].filter((i) => !check(i, true));
    if (bad.length) return bad[0].focus();
    busy(f, true, "LOGGING IN…");
    try {
      const u = await signIn(f.email.value.trim().toLowerCase(), f.password.value, f.remember.checked);
      f.reset();
      welcome("login", u.name, f);
    } catch (err) { fail(f, err.message); }
    busy(f, false, "LOG IN");
  });

  $("#signupForm", wrap).addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const bad = [f.name, f.email, f.phone, f.password].filter((i) => !check(i, true));
    if (bad.length) return bad[0].focus();
    if (!f.terms.checked) {
      const t = $(".terms", f); t.classList.remove("bad"); void t.offsetWidth; t.classList.add("bad");
      return fail(f, "Please accept the Terms & Privacy Policy");
    }
    busy(f, true, "CREATING…");
    try {
      const u = await signUp({ name: f.name.value.trim(), email: f.email.value.trim().toLowerCase(), phone: f.phone.value, password: f.password.value });
      f.reset(); meter.dataset.s = 0; $("#pwLabel", wrap).textContent = "";
      welcome("signup", u.name, f);
    } catch (err) {
      fail(f, err.message);
      const box = err.field && f[err.field] && f[err.field].closest(".af");
      if (box) { box.classList.remove("bad"); void box.offsetWidth; box.classList.add("bad"); }
    }
    busy(f, false, "CREATE ACCOUNT");
  });

  $("#forgot", wrap).addEventListener("click", () =>
    fail($("#loginForm", wrap), "Password reset needs the store's email service — coming soon."));
  $("#logout", wrap).addEventListener("click", async () => { await signOut(); tab("login"); });

  /* success: lime fill from the button, tick draws, then the drawer
     slides away and the shopper is back on the page they were on */
  function welcome(kind, name, form) {
    const first = name.split(" ")[0];
    const panel = $(".acc-panel", wrap), ok = $("#accOk", wrap);
    const b = $(".acc-submit", form).getBoundingClientRect(), p = panel.getBoundingClientRect();
    ok.style.setProperty("--x", b.left + b.width / 2 - p.left + "px");
    ok.style.setProperty("--y", b.top + b.height / 2 - p.top + "px");
    $("#accOkKicker", wrap).textContent = kind === "signup" ? "ACCOUNT CREATED" : "LOGGED IN";
    $("#accOkTitle", wrap).innerHTML = kind === "signup" ? `WELCOME TO<br />THE CLUB, ${first.toUpperCase()}` : `WELCOME BACK,<br />${first.toUpperCase()}`;
    ok.hidden = false;
    void ok.offsetWidth;
    ok.classList.add("play");
    clearTimeout(welcome.t1); clearTimeout(welcome.t2);
    welcome.t1 = setTimeout(close, 2300);
    welcome.t2 = setTimeout(() => {
      ok.classList.remove("play"); ok.hidden = true;
      const t = $("#toast");
      if (t) { t.textContent = kind === "signup" ? `Welcome to HAG, ${first} ✦` : `Hi ${first}, you're logged in ✦`; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2400); }
    }, 3000);
  }

  /* ---------- logged-in view + nav button ---------- */
  function draw() {
    const u = current();
    $("#accFind", wrap).hidden = !finding || !!tracking;
    if (!u && tracking) {                                // a guest following the link in their order email
      $("#accGuest", wrap).hidden = true;
      $("#accUser", wrap).hidden = true;
      $("#accTrack", wrap).hidden = false;
      return;
    }
    if (finding && !tracking) {                          // the "track an order" form
      $("#accGuest", wrap).hidden = true;
      $("#accUser", wrap).hidden = true;
      $("#accTrack", wrap).hidden = true;
      return;
    }
    $("#accGuest", wrap).hidden = !!u;
    $("#accUser", wrap).hidden = !u;
    if (u && window.HAGWish) $("#accWishN", wrap).textContent = window.HAGWish.ids().length || "";
    const btn = $("#accBtn");
    if (btn) {
      btn.classList.toggle("in", !!u);
      $(".acc-initial", btn).textContent = u ? u.name.trim()[0].toUpperCase() : "";
      btn.setAttribute("aria-label", u ? `Account: ${u.name}` : "Log in or sign up");
    }
    if (!u) return;
    if (!tracking) {
      $("#accKicker", wrap).textContent = "HAG™ / MY ACCOUNT";
      $("#accTitle", wrap).innerHTML = `HI, ${u.name.split(" ")[0].toUpperCase()}`;
    }
    $("#accAvatar", wrap).textContent = u.name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
    $("#accName", wrap).textContent = u.name;
    $("#accEmail", wrap).textContent = u.email;
    const live = orders.filter((o) => o.status !== "cancelled");
    $("#accOrders", wrap).textContent = live.length;
    $("#accSpent", wrap).textContent = inr(live.reduce((s, o) => s + o.total, 0));
    $("#accOrderList", wrap).innerHTML = ordersLoading && !orders.length
      ? `<p class="acc-none">Loading your orders…</p>`
      : orders.length
      ? orders.map((o) => {
          const tl = timeline(o);
          return `<button type="button" class="acc-order" data-order="${o.no}" aria-label="Track order ${o.no}">
            <div><b>#${o.no}</b><small>${new Date(o.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · ${o.items.reduce((n, l) => n + l.qty, 0)} pc</small></div>
            <span class="acc-status s${tl.cls}">${tl.short}</span><b>${inr(o.total)}</b><i class="acc-go">→</i></button>`;
        }).join("")
      : `<p class="acc-none">No orders yet — your first pair is waiting.</p>`;
    $("#accUser", wrap).hidden = !!tracking;
    $("#accTrack", wrap).hidden = !tracking;
  }

  /* ---------- orders from the server ---------- */
  let orders = [], ordersLoading = false;
  async function loadOrders() {
    if (!current()) return;
    ordersLoading = true;
    try { orders = (await API.get("/orders/mine")).orders; }
    catch (e) { if (e.status === 401) setUser(null); }
    ordersLoading = false;
    draw();
  }

  /* ---------- order tracking ----------
     Each step comes from the server: done steps carry the real time
     the admin moved the order on; the rest show an expected date. */
  const SHORT = { placed: "PLACED", confirmed: "CONFIRMED", packed: "PACKED", shipped: "SHIPPED", out_for_delivery: "ON THE WAY", delivered: "DELIVERED", cancelled: "CANCELLED" };
  function timeline(o) {
    const steps = o.steps.map((s, n) => ({ ...s, i: n }));
    const cancelled = o.status === "cancelled";
    let i = 0;
    steps.forEach((s, n) => { if (s.done) i = n; });
    // how far the van has driven: between the last done step and the next expected one
    const now = Date.now(), next = steps[i + 1];
    let part = 0;
    if (next && !cancelled) {
      const from = new Date(steps[i].at || steps[i].expected).getTime(), to = new Date(next.expected).getTime();
      part = to > from ? Math.max(0, Math.min(0.9, (now - from) / (to - from))) : 0;
    }
    return {
      steps, i, cancelled, short: SHORT[o.status], cls: cancelled ? "x" : i,
      progress: cancelled ? i / (steps.length - 1) : (i + part) / (steps.length - 1),
      end: new Date(o.arrivesBy).getTime(),
    };
  }
  const fmtDay = (t) => new Date(t).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  const fmtTime = (t) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hourCycle: "h12" });

  let tracking = null;
  let finding = false;                                    // the "track an order" form is showing
  let guestKeys = {};                                     // order no → key, for orders found without logging in
  async function showTrack(no, fresh, key) {
    key = key || guestKeys[no];
    let o = orders.find((x) => x.no === no);
    if (!o || fresh) {
      try { o = (await API.get(`/orders/${encodeURIComponent(no)}${key ? "?key=" + encodeURIComponent(key) : ""}`)).order; orders = orders.map((x) => (x.no === no ? o : x)); }
      catch (e) { if (!o) return false; }
    }
    tracking = no;
    const tl = timeline(o), done = !tl.cancelled && tl.i === tl.steps.length - 1;
    $("#accKicker", wrap).textContent = "HAG™ / TRACK ORDER";
    $("#accTitle", wrap).innerHTML = `#${o.no}`;

    $("#trkCard", wrap).innerHTML = `
      <div class="trk-top">
        <span class="trk-badge s${tl.cls}">${tl.short}</span>
        <small class="mono tiny">${o.delivery === "express" ? "EXPRESS" : "STANDARD"} DELIVERY</small>
      </div>
      <h3>${tl.cancelled ? "Order cancelled" : done ? "Delivered" : tl.i >= 4 ? "Arriving today" : "Arriving by"}</h3>
      <p class="trk-date">${tl.cancelled ? fmtDay(o.updatedAt) : done ? fmtDay(tl.steps[5].at) : fmtDay(tl.end)}</p>
      <div class="trk-bar"><i style="--p:${tl.progress}"></i>
        <span class="trk-van" style="--p:${tl.progress}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6h13v10H1zM14 10h4l3 3v3h-7z"/><circle cx="5.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>
        </span>
      </div>
      <div class="trk-ends mono tiny"><span>PLACED</span><span>DELIVERED</span></div>
      ${o.trackingNo ? `<p class="trk-awb mono tiny">${o.courier || "COURIER"} · AWB <b>${o.trackingNo}</b>${o.trackUrl ? ` · <a href="${o.trackUrl}" target="_blank" rel="noopener">TRACK ON DELHIVERY ↗</a>` : ""}</p>` : ""}`;
    $("#trkCard", wrap).classList.toggle("cancelled", tl.cancelled);

    $("#trkLine", wrap).innerHTML = tl.steps.map((s, n) => `
      <li class="${n < tl.i || (n === tl.i && (done || tl.cancelled)) ? "done" : n === tl.i ? "now" : ""}" style="--n:${n}">
        <i class="trk-dot"></i>
        <div><b>${s.label}</b><p>${s.done ? s.note : "&nbsp;"}</p></div>
        <time>${s.done ? fmtTime(s.at) : tl.cancelled ? "—" : "Expected " + fmtDay(s.expected)}</time>
      </li>`).join("") + (tl.cancelled ? `
      <li class="now cancel" style="--n:${tl.i + 1}"><i class="trk-dot"></i>
        <div><b>CANCELLED</b><p>${(o.events.find((e) => e.status === "cancelled") || {}).note || ""}</p></div>
        <time>${fmtTime(o.updatedAt)}</time></li>` : "");
    $("#trkLine", wrap).style.setProperty("--fill", tl.i / (tl.steps.length - 1));

    $("#trkItems", wrap).innerHTML = o.items.map((l) => {
      const [base, colour] = l.name.split(" — ");
      return `<a class="trk-item" href="product.html?id=${encodeURIComponent(l.id)}">
        <span class="trk-img"><img src="${l.img}" alt="${l.name}" /><b>${l.qty}</b></span>
        <span><strong>${base}</strong><small>${colour || ""} · ${l.cat} · ${l.size} · ${l.fit}</small></span>
        <em>${inr(l.price * l.qty)}</em></a>`;
    }).join("");

    const a = o.address || {};
    $("#trkInfo", wrap).innerHTML = `
      <div><small class="mono tiny">DELIVERING TO</small>
        <p><b>${o.customer.name}</b><br />${a.line1 || ""}${a.line2 ? ", " + a.line2 : ""}<br />${a.city || ""}, ${a.state || ""} – ${a.pincode || ""}<br />+91 ${o.customer.phone}</p></div>
      <div><small class="mono tiny">PAYMENT</small>
        <p><b>${{ upi: "UPI", card: "Card", cod: "Cash on delivery" }[o.pay] || o.pay}</b> · ${{ cod: "pay on delivery", pending: "awaiting payment", paid: "paid", failed: "payment failed", refunded: "refunded" }[o.paymentStatus]}</p>
        <div class="trk-sum"><span>Subtotal</span><span>${inr(o.subtotal)}</span></div>
        <div class="trk-sum"><span>Shipping</span><span>${o.shipping ? inr(o.shipping) : "FREE"}</span></div>
        ${o.express ? `<div class="trk-sum"><span>Express</span><span>${inr(o.express)}</span></div>` : ""}
        ${o.discount ? `<div class="trk-sum"><span>Discount (${o.coupon})</span><span>−${inr(o.discount)}</span></div>` : ""}
        <div class="trk-sum total"><span>Total</span><b>${inr(o.total)}</b></div></div>`;
    $("#trkCancel", wrap).hidden = !o.canCancel || !current();
    $("#trkCancel", wrap).dataset.no = o.no;

    $("#accUser", wrap).hidden = true;
    $("#accGuest", wrap).hidden = true;
    const view = $("#accTrack", wrap);
    view.hidden = false;
    view.classList.remove("play"); void view.offsetWidth; view.classList.add("play");
    view.scrollTop = 0;
  }
  function backToAccount() {
    tracking = null;
    draw();
  }
  /* ---------- track an order without logging in ---------- */
  function showFind(no) {
    finding = true;
    tracking = null;
    $("#accKicker", wrap).textContent = "HAG™ / TRACK ORDER";
    $("#accTitle", wrap).innerHTML = "WHERE'S<br />MY ORDER";
    const f = $("#findForm", wrap);
    if (no) f.no.value = no;
    const u = current();
    if (u && u.phone && !f.phone.value) f.phone.value = u.phone;
    draw();
    const view = $("#accFind", wrap);
    view.classList.remove("play"); void view.offsetWidth; view.classList.add("play");
    setTimeout(() => (f.no.value ? f.phone : f.no).focus({ preventScroll: true }), 300);
  }
  $("#findForm", wrap).addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget, err = $(".acc-error", f), b = $(".acc-submit", f);
    const no = f.no.value.trim(), phone = f.phone.value.replace(/\D/g, "");
    f.no.closest(".af").classList.toggle("bad", !no);
    f.phone.closest(".af").classList.toggle("bad", phone.length !== 10);
    if (!no || phone.length !== 10) return;
    err.textContent = "";
    b.disabled = true;
    try {
      const { order, key } = await API.post("/orders/lookup", { no, phone });
      if (key) guestKeys[order.no] = key;
      orders = [order, ...orders.filter((x) => x.no !== order.no)];
      showTrack(order.no);
    } catch (ex) { err.textContent = ex.message; }
    b.disabled = false;
  });

  wrap.addEventListener("click", (e) => {
    const row = e.target.closest("[data-order]");
    if (row) return showTrack(row.dataset.order);
    if (e.target.closest("#accFindOpen")) return showFind();
    if (e.target.closest("#findBack")) { finding = false; $("#accKicker", wrap).textContent = "HAG™ / ACCOUNT"; $("#accTitle", wrap).innerHTML = "WELCOME<br />BACK"; return draw(); }
    if (e.target.closest("#trkBack")) backToAccount();
    if (e.target.closest("#accWish")) { close(); if (window.HAGWish) window.HAGWish.open(); }
    const c = e.target.closest("#trkCancel");
    if (c) cancelOrder(c);
  });
  async function cancelOrder(b) {
    if (b.dataset.sure !== "1") {                     // ask once: tap again to confirm
      b.dataset.sure = "1"; b.textContent = "Tap again to cancel this order";
      b.classList.add("sure");
      clearTimeout(b.t); b.t = setTimeout(() => { b.dataset.sure = ""; b.textContent = "Cancel this order"; b.classList.remove("sure"); }, 4000);
      return;
    }
    clearTimeout(b.t);
    b.disabled = true; b.textContent = "Cancelling…";
    try {
      const { order } = await API.post(`/orders/${encodeURIComponent(b.dataset.no)}/cancel`);
      orders = orders.map((x) => (x.no === order.no ? order : x));
      showTrack(order.no);
    } catch (err) {
      b.textContent = err.message;
    }
    b.disabled = false; b.dataset.sure = ""; b.classList.remove("sure");
    setTimeout(() => (b.textContent = "Cancel this order"), 2500);
  }
  addEventListener("hag:user", () => { draw(); if (!current()) { $("#accKicker", wrap).textContent = "HAG™ / ACCOUNT"; } else loadOrders(); });
  addEventListener("pageshow", draw);
  addEventListener("storage", (e) => e.key === SESSION && draw());

  /* ---------- open / close ---------- */
  function open(which) {
    if (window.HAGBag) window.HAGBag.close();
    tracking = null;
    finding = false;
    draw();
    loadOrders();
    if (!current()) tab(which || wrap.dataset.tab || "login");
    wrap.classList.add("open");
    wrap.setAttribute("aria-hidden", "false");
    document.documentElement.classList.add("bag-lock");
  }
  function close() {
    wrap.classList.remove("open");
    wrap.setAttribute("aria-hidden", "true");
    document.documentElement.classList.remove("bag-lock");
  }
  wrap.addEventListener("click", (e) => e.target.closest("[data-close]") && close());
  addEventListener("keydown", (e) => e.key === "Escape" && wrap.classList.contains("open") && close());
  const btn = $("#accBtn");
  if (btn) btn.addEventListener("click", () => open());

  wrap.dataset.tab = "login";
  draw();
  // open the "track an order" form from anywhere (footer link, confirmation page…)
  const track = (no) => { open(); showFind(no); };
  window.HAGAccount = { open, close, current, track };

  /* tracking links: index.html?track=HAG-…(&key=… for guests) from order emails / the confirmation page,
     or index.html?track (no number) for the "track your order" form */
  const q = new URLSearchParams(location.search);
  if (q.has("track")) {
    const no = (q.get("track") || "").slice(0, 20), key = (q.get("key") || "").slice(0, 64);
    history.replaceState(null, "", location.pathname + location.hash);
    if (!no) track();
    else {
      open();
      if (key) guestKeys[no] = key;
      showTrack(no, true, key).then((ok) => { if (ok === false) track(no); });   // not found / not theirs → ask for the mobile number
    }
  }
  // any link with data-track-order opens the form (e.g. in the footer)
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-track-order]");
    if (!a) return;
    e.preventDefault();
    track();
  });
})();
