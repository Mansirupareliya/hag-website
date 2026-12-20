/* =========================================================
   HAG™ backend — start with:  npm start   (inside BACKEND/)
   Serves the API on /api and the website from ../FRONTEND
   ========================================================= */
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { config, FRONTEND_DIR, UPLOAD_DIR } from "./config.js";
import { db } from "./db.js";
import { readUser, hashPassword } from "./lib/auth.js";
import { HttpError } from "./lib/http.js";
import authRoutes from "./routes/auth.js";
import shopRoutes from "./routes/shop.js";
import orderRoutes from "./routes/orders.js";
import adminRoutes from "./routes/admin.js";
import communityRoutes from "./routes/community.js";
import { seo } from "./lib/seo.js";
import { startTrackingTimer } from "./lib/delhivery.js";

const app = express();
app.disable("x-powered-by");
if (config.production) app.set("trust proxy", 1);    // behind a host's proxy (Render, Railway, Nginx…)

/* ---------- security headers ---------- */
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      "script-src": ["'self'", "https://checkout.razorpay.com"],
      "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      "font-src": ["'self'", "https://fonts.gstatic.com"],
      "img-src": ["'self'", "data:", "https:"],
      "connect-src": ["'self'", "https://api.razorpay.com", "https://lumberjack.razorpay.com"],
      "frame-src": ["https://api.razorpay.com", "https://checkout.razorpay.com"],
      "upgrade-insecure-requests": config.production ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
  // Razorpay opens the bank / card OTP page in a popup; "same-origin" (Helmet's default) cuts it off and leaves it blank
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
}));

/* ---------- API ---------- */
const api = express.Router();
api.use(cookieParser());
api.use(readUser);
// photo uploads are bigger: only admins may send them, checked before reading the body
api.use("/admin/uploads", (req, _res, next) => {
  if (!req.user || req.user.role !== "admin") return next(new HttpError(403, "Admins only"));
  next();
}, express.json({ limit: "8mb" }));
// review photos from shoppers (logged in only, smaller)
api.use("/reviews/photos", (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, "Please log in"));
  next();
}, express.json({ limit: "4mb" }));
api.use(express.json({ limit: "100kb" }));

// optional: let a frontend hosted on another site call the API
api.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && config.corsOrigins.includes(origin)) {
    res.set({ "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", Vary: "Origin",
              "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" });
    if (req.method === "OPTIONS") return res.sendStatus(204);
  }
  next();
});

// writes must be JSON: a plain HTML form on another site can't send that, which blocks CSRF
api.use((req, _res, next) => {
  if (["POST", "PATCH", "PUT", "DELETE"].includes(req.method) && !req.is("application/json"))
    return next(new HttpError(415, "Send JSON"));
  next();
});
api.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

const limit = (max, minutes = 15) => rateLimit({
  windowMs: minutes * 60e3, limit: max, standardHeaders: "draft-7", legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: "Too many tries — please wait a few minutes and try again" }),
});
api.use("/auth/login", limit(10));
api.use("/auth/signup", limit(10));
api.use("/admin/password", limit(10));
api.use("/newsletter", limit(10));
api.use("/contact", limit(6));
api.use("/reviews/photos", limit(15));
api.post("/products/:id/reviews", limit(10));
api.post("/products/:id/notify", limit(10));
api.use("/admin/email-test", limit(5));
api.use("/coupons/check", limit(30));
api.post("/orders", limit(20));
api.post("/orders/lookup", limit(10));

api.get("/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
api.use("/auth", authRoutes);
api.use("/admin", adminRoutes);
api.use("/", orderRoutes);
api.use("/", communityRoutes);
api.use("/", shopRoutes);
api.use((_req, _res, next) => next(new HttpError(404, "Not found")));

api.use((err, _req, res, _next) => {
  if (err.type === "entity.parse.failed") err = new HttpError(400, "Invalid JSON");
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? "Something went wrong on our side" : err.message, ...(err.extra || {}) });
});
app.use("/api", api);

/* ---------- product photos uploaded in the admin ---------- */
app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "30d", immutable: true, fallthrough: false }));

/* ---------- website (FRONTEND folder) ---------- */
seo(app);      // link-preview tags on every page, robots.txt, sitemap.xml
app.use(express.static(FRONTEND_DIR, {
  extensions: ["html"],
  setHeaders: (res, file) => {
    // pages, scripts and styles: always check for a newer copy; images: cache a week
    res.set("Cache-Control", /\.(html|js|css)$/.test(file) ? "no-cache" : "public, max-age=604800");
  },
}));
app.use((req, res) => res.status(404).sendFile("index.html", { root: FRONTEND_DIR }));

/* ---------- admin account from .env ---------- */
async function ensureAdmin() {
  const { email, password, name } = config.admin;
  if (!email || !password) {
    console.log("ℹ  No ADMIN_EMAIL / ADMIN_PASSWORD in .env — the admin dashboard has no login yet.");
    return;
  }
  const u = await db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!u) {
    await db.prepare("INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, '', ?, 'admin') ON CONFLICT (email) DO NOTHING")
      .run(name, email, await hashPassword(password));
    console.log(`✓ admin account created for ${email}`);
  } else if (u.role !== "admin") {
    await db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(u.id);
  }
}

await ensureAdmin();
startTrackingTimer();
app.listen(config.port, () => {
  console.log(`\n  HAG™ is running →  http://localhost:${config.port}`);
  console.log(`  Admin dashboard  →  http://localhost:${config.port}/admin.html`);
  console.log(`  Database: PostgreSQL (${new URL(config.databaseUrl).host}${new URL(config.databaseUrl).pathname})`);
  console.log(`  Online payments: ${config.razorpay.enabled ? "Razorpay ON" : "off (Cash on delivery only — add Razorpay keys to .env)"}`);
  console.log(`  Courier: ${config.delhivery.enabled ? `Delhivery ON${config.delhivery.staging ? " (staging / test)" : ""} · pickup "${config.delhivery.pickup}"` : "off (add DELHIVERY_TOKEN and DELHIVERY_PICKUP to .env)"}\n`);
});
