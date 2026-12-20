/* =========================================================
   HAG™ — Checkout (Buy now)
   NOTE: no real payment is taken here. Connect a payment
   gateway (Razorpay / Cashfree / Stripe…) inside placeOrder().
   ========================================================= */
(() => {
  const { inr, cart, SHIPPING } = window.HAG;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const form = $("#coForm");

  /* ---------- states list ---------- */
  const STATES = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
    "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand",
    "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha",
    "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];
  const stateSel = form.state;
  stateSel.insertAdjacentHTML("beforeend", STATES.map((s) => `<option>${s}</option>`).join(""));
  stateSel.addEventListener("change", () => stateSel.classList.toggle("has", !!stateSel.value));

  /* ---------- remember details between visits ---------- */
  const SAVE = "hagDetails";
  const fields = ["name", "phone", "email", "line1", "line2", "pincode", "city", "state"];
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE)) || {};
    fields.forEach((f) => saved[f] && (form[f].value = saved[f]));
    stateSel.classList.toggle("has", !!stateSel.value);
  } catch (e) {}
  // logged in? fill in what we know from the account
  function fromAccount(mark) {
    const u = window.HAGAccount && window.HAGAccount.current();
    if (!u) return;
    if (!form.name.value) form.name.value = u.name;
    if (!form.email.value) form.email.value = u.email;
    if (!form.phone.value && u.phone) form.phone.value = u.phone;
    if (mark) markCards();
  }
  fromAccount(false);   // markCards() runs further down once the rules exist
  addEventListener("hag:user", () => fromAccount(true));
  form.addEventListener("input", () => {
    const d = {}; fields.forEach((f) => (d[f] = form[f].value.trim()));
    localStorage.setItem(SAVE, JSON.stringify(d));
  });

  // digits only
  [form.phone, form.pincode].forEach((i) => i.addEventListener("input", () => (i.value = i.value.replace(/\D/g, ""))));

  /* ---------- totals ---------- */
  function totals() {
    const sub = cart.subtotal();
    const ship = sub >= SHIPPING.freeAbove ? 0 : SHIPPING.standard;
    const express = form.delivery.value === "express" ? SHIPPING.express : 0;
    const discount = promo ? Math.round((sub * promo.percent) / 100) : 0;
    return { sub, ship, express, discount, total: sub + ship + express - discount };
  }

  function drawSummary() {
    const lines = cart.lines();
    document.body.classList.toggle("is-empty", !lines.length);
    $("#coEmpty").hidden = !!lines.length;
    $("#sumList").innerHTML = lines.map((l) => {
      const p = cart.product(l.id);
      const [base, colour] = p.name.split(" — ");
      return `<div class="sum-item">
          <div class="sum-img"><img src="${p.img}" alt="${p.name}" /><b>${l.qty}</b></div>
          <div><h3>${base}</h3><p>${colour} · ${window.HAG.fabricName(p.cat).toLowerCase()} · ${l.size} · ${l.fit}</p></div>
          <span>${inr(p.price * l.qty)}</span>
        </div>`;
    }).join("");
    const t = totals();
    // shipping rates and delivery days come from admin → Settings
    $("#freeAbove").textContent = inr(SHIPPING.freeAbove);
    $("#expPrice").textContent = "+" + inr(SHIPPING.express);
    const sd = SHIPPING.standardDays || 5, ed = SHIPPING.expressDays || 2;
    $("#stdDays").textContent = `${Math.max(1, sd - 2)}–${sd} working days`;
    $("#expDays").textContent = ed > 1 ? `${ed - 1}–${ed} working days` : "Next working day";
    $("#sSub").textContent = inr(t.sub);
    const sShip = $("#sShip");
    sShip.textContent = t.ship ? inr(t.ship) : "FREE";
    sShip.classList.toggle("free", !t.ship);
    $("#stdPrice").textContent = t.ship ? inr(t.ship) : "FREE";
    $("#sExpRow").hidden = !t.express;
    $("#sExp").textContent = inr(t.express);
    $("#sDiscRow").hidden = !t.discount;
    $("#sDisc").textContent = "−" + inr(t.discount);
    $("#sDiscCode").textContent = promo ? `(${promo.code})` : "";
    countTo($("#sTotal"), t.total);
    const amt = $("#placeAmt");
    if (amt) amt.textContent = inr(t.total);
  }
  // animated number change
  function countTo(el, to) {
    const from = +(el.dataset.v || 0);
    el.dataset.v = to;
    if (from === to) { el.textContent = inr(to); return; }
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 600), e = 1 - Math.pow(1 - k, 3);
      el.textContent = inr(Math.round(from + (to - from) * e));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  form.addEventListener("change", (e) => {
    if (e.target.name === "delivery") drawSummary();
    if (e.target.name === "pay") {
      $("#payNote").textContent = e.target.value === "cod"
        ? "Pay in cash or UPI when your order arrives."
        : "You'll pay securely on the next screen. No payment is taken on this page.";
      setStep(2);
    }
  });
  addEventListener("hag:bag", drawSummary);

  /* ---------- promo code (checked by the server) ---------- */
  let promo = null;
  const promoMsg = $("#promoMsg");
  $("#promoForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("#promoCode"), btn = $("#promoBtn");
    if (promo) {                       // "REMOVE"
      promo = null; input.value = ""; input.disabled = false; btn.textContent = "APPLY";
      promoMsg.textContent = ""; promoMsg.className = "promo-msg";
      return drawSummary();
    }
    const code = input.value.trim().toUpperCase();
    if (!code) return input.focus();
    btn.disabled = true; btn.textContent = "…";
    try {
      const r = await HAGAPI.post("/coupons/check", { code, subtotal: cart.subtotal(), email: form.email.value.trim() });
      promo = { code: r.code, percent: r.percent };
      input.value = r.code; input.disabled = true; btn.textContent = "REMOVE";
      promoMsg.textContent = `${r.percent}% off applied ✦`; promoMsg.className = "promo-msg ok";
    } catch (err) {
      btn.textContent = "APPLY";
      promoMsg.textContent = err.message; promoMsg.className = "promo-msg bad";
    }
    btn.disabled = false;
    drawSummary();
  });

  /* ---------- online payment only when the server has Razorpay keys ---------- */
  window.HAG.ready.then(() => {
    const online = window.HAG.payments && window.HAG.payments.online;
    $$('input[name="pay"]').forEach((i) => {
      if (i.value === "cod") return;
      i.disabled = !online;
      i.closest(".choice").classList.toggle("off", !online);
    });
    if (!online) {
      form.querySelector('input[value="cod"]').checked = true;
      $("#payNote").textContent = "Online payment (UPI / card) is coming soon — pay in cash or UPI when your order arrives.";
    }
    drawSummary();
  });
  addEventListener("pageshow", drawSummary);
  $("#editBag").addEventListener("click", () => window.HAGBag.open());

  /* ---------- steps indicator ---------- */
  function setStep(n) {
    $$("#steps li").forEach((li) => {
      const i = +li.dataset.step;
      li.classList.toggle("done", i < n);
      li.classList.toggle("now", i === n);
    });
  }
  form.addEventListener("focusin", (e) => {
    const card = e.target.closest(".co-card");
    if (card) setStep(+card.dataset.step);
  });

  /* ---------- validation ---------- */
  const rules = {
    name: (v) => v.length >= 2,
    phone: (v) => /^[6-9]\d{9}$/.test(v),
    email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v),
    line1: (v) => v.length >= 4,
    pincode: (v) => /^[1-9]\d{5}$/.test(v),
    city: (v) => v.length >= 2,
    state: (v) => !!v,
  };
  function check(name, show) {
    const ok = rules[name](form[name].value.trim());
    const field = form[name].closest(".field");
    if (show || ok) {
      field.classList.remove("bad");
      if (!ok) { void field.offsetWidth; field.classList.add("bad"); }
    }
    return ok;
  }
  function markCards() {
    $$(".co-card").forEach((card) => {
      const names = $$("input[required], select[required]", card).map((i) => i.name);
      card.classList.toggle("ok", names.length > 0 && names.every((n) => rules[n](form[n].value.trim())));
    });
  }
  Object.keys(rules).forEach((n) => {
    form[n].addEventListener("blur", () => form[n].value && check(n, true));
    const fix = () => { if (form[n].closest(".field").classList.contains("bad")) check(n, false); markCards(); };
    form[n].addEventListener("input", fix);
    form[n].addEventListener("change", fix);
  });
  markCards();

  /* ---------- place order ---------- */
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!cart.lines().length) return toast("Your bag is empty");
    const bad = Object.keys(rules).filter((n) => !check(n, true));
    if (bad.length) {
      form[bad[0]].closest(".co-card").scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => form[bad[0]].focus({ preventScroll: true }), 500);
      toast("Please fill in the highlighted details");
      return;
    }
    placeOrder();
  });

  /* ---------- place the order on the server ---------- */
  const btn = $("#placeBtn");
  let waiting = null;          // an online order waiting for payment (re-used if the shopper retries)
  function resetBtn() {
    btn.classList.remove("loading");
    $(".place-text", btn).innerHTML = `PLACE ORDER · <b id="placeAmt">${inr(totals().total)}</b>`;
  }
  async function placeOrder() {
    btn.classList.add("loading");
    $(".place-text", btn).textContent = "PLACING ORDER…";
    setStep(3);
    try {
      if (!waiting) {
        waiting = await HAGAPI.post("/orders", {
          customer: { name: form.name.value.trim(), phone: form.phone.value, email: form.email.value.trim() },
          address: { line1: form.line1.value.trim(), line2: form.line2.value.trim(), city: form.city.value.trim(), state: form.state.value, pincode: form.pincode.value },
          delivery: form.delivery.value,
          pay: form.pay.value,
          coupon: promo ? promo.code : "",
          items: cart.lines(),
        });
      }
      let order = waiting.order;
      const key = waiting.key;
      if (waiting.razorpay) order = await payOnline(waiting);
      waiting = null;
      cart.clear();
      showDone(order, key);
    } catch (err) {
      resetBtn();
      setStep(2);
      if (err.field && form[err.field]) {
        const f = form[err.field].closest(".field");
        if (f) { f.classList.remove("bad"); void f.offsetWidth; f.classList.add("bad"); f.scrollIntoView({ behavior: "smooth", block: "center" }); }
      }
      if (err.field === "coupon") { promo = null; $("#promoCode").disabled = false; $("#promoBtn").textContent = "APPLY"; promoMsg.textContent = err.message; promoMsg.className = "promo-msg bad"; drawSummary(); }
      toast(err.message);
    }
  }

  /* Razorpay checkout window → server checks the payment signature */
  function loadRazorpay() {
    if (window.Razorpay) return Promise.resolve();
    return new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = ok;
      s.onerror = () => fail(new Error("Couldn't load the payment window — check your connection"));
      document.head.appendChild(s);
    });
  }
  async function payOnline({ order, razorpay, key }) {
    await loadRazorpay();
    // the server can always ask Razorpay itself, so a payment is never lost if the window's reply is
    const check = (reply) => HAGAPI.post("/payments/verify", { orderNo: order.no, key, ...(reply || {}) });

    const paid = await new Promise((resolve) => {
      const rz = new window.Razorpay({
        key: razorpay.keyId,
        order_id: razorpay.orderId,
        amount: razorpay.amount,
        currency: razorpay.currency,
        name: "HAG™",
        description: `Order #${order.no}`,
        prefill: { name: order.customer.name, email: order.customer.email, contact: "+91" + order.customer.phone },
        method: form.pay.value === "upi" ? { upi: true, card: false, netbanking: false, wallet: false } : undefined,
        theme: { color: "#0d0d0d" },
        retry: { enabled: true },
        handler: resolve,                          // success
        modal: { ondismiss: () => resolve(null) }, // closed — maybe after paying, so the server checks
      });
      // a failed attempt isn't the end: the window stays open so the shopper can try another method
      rz.on("payment.failed", (r) => toast(r.error && r.error.description ? r.error.description : "That payment didn't go through — try another method"));
      rz.open();
    });

    $(".place-text", btn).textContent = "CONFIRMING PAYMENT…";
    let r;
    try {
      r = await check(paid);
    } catch (err) {
      if (paid) r = await check(null);             // network hiccup: ask once more without the reply
      else throw err;
    }
    if (!r.paid) throw new Error("Payment not completed — your order is saved, tap Place order to pay");
    return r.order;
  }

  function showDone(o, key) {
    const r = btn.getBoundingClientRect();
    const done = $("#done");
    done.style.setProperty("--x", r.left + r.width / 2 + "px");
    done.style.setProperty("--y", r.top + r.height / 2 + "px");
    const by = new Date(o.arrivesBy);
    $("#doneName").textContent = o.customer.name.split(" ")[0].toUpperCase();
    $("#doneNo").textContent = "#" + o.no;
    $("#doneTotal").textContent = inr(o.total);
    $("#donePay").textContent = { upi: "UPI", card: "CARD", cod: "CASH" }[o.pay];
    $("#doneDate").textContent = by.toLocaleDateString("en-IN", { day: "numeric", month: "short" }).toUpperCase();
    const a = o.address;
    $("#doneAddr").textContent = `Shipping to ${a.line1}${a.line2 ? ", " + a.line2 : ""}, ${a.city}, ${a.state} – ${a.pincode}.` +
      (window.HAGAccount && window.HAGAccount.current()
        ? " Track it any time from your account (top right)."
        : ` Save your order number ${o.no} — track it any time with “Track an order” (account icon, top right) and your mobile number.`);
    // straight to this order's tracking (guests get a private key in the link)
    $("#doneTrack").href = `index.html?track=${encodeURIComponent(o.no)}${key ? "&key=" + encodeURIComponent(key) : ""}`;
    done.classList.add("show");
    done.setAttribute("aria-hidden", "false");
    document.documentElement.classList.add("bag-lock");
    setTimeout(() => $(".done-home").focus({ preventScroll: true }), 1400);
  }

  /* ---------- small things ---------- */
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove("show"), 2400);
  }
  // glass light follows the mouse
  $$(".glass").forEach((g) => g.addEventListener("pointermove", (e) => {
    const r = g.getBoundingClientRect();
    g.style.setProperty("--mx", e.clientX - r.left + "px");
    g.style.setProperty("--my", e.clientY - r.top + "px");
  }));
  // back: return to the page they came from
  $("#coBack").addEventListener("click", (e) => {
    if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) {
      e.preventDefault(); history.back();
    }
  });

  drawSummary();
})();
