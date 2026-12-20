/* =========================================================
   HAG™ backend — settings
   Everything secret or environment-specific comes from BACKEND/.env
   (copy .env.example to .env and fill it in).
   ========================================================= */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..");                 // BACKEND/
export const FRONTEND_DIR = path.resolve(ROOT, "..", "FRONTEND");
export const DATA_DIR = path.join(ROOT, "data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");      // product photos added from the admin
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const envFile = path.join(ROOT, ".env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const env = process.env;

// JWT secret: use .env, otherwise keep a random one in data/ so logins survive restarts
function jwtSecret() {
  if (env.JWT_SECRET && env.JWT_SECRET.length >= 32) return env.JWT_SECRET;
  const file = path.join(DATA_DIR, ".jwt-secret");
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString("hex"));
  if (env.NODE_ENV === "production") console.warn("⚠  JWT_SECRET is not set in .env — using a generated one from data/.jwt-secret");
  return fs.readFileSync(file, "utf8").trim();
}

// database connection: separate settings in .env (the password is used exactly as typed),
// or a single DATABASE_URL (handy on hosting sites that give you one link)
function databaseUrl() {
  if (env.DATABASE_URL && env.DATABASE_URL.trim()) return env.DATABASE_URL.trim();
  if (!env.DB_USER && !env.DB_PASSWORD && !env.DB_NAME) return "";
  const host = (env.DB_HOST || "localhost").trim();
  const port = Number(env.DB_PORT) || 5432;
  const user = encodeURIComponent((env.DB_USER || "postgres").trim());
  const pass = env.DB_PASSWORD ? `:${encodeURIComponent(env.DB_PASSWORD)}` : "";
  const name = encodeURIComponent((env.DB_NAME || "hag").trim());
  return `postgres://${user}${pass}@${host.includes(":") ? `[${host}]` : host}:${port}/${name}`;
}

export const config = {
  port: Number(env.PORT) || 3000,
  production: env.NODE_ENV === "production",
  jwtSecret: jwtSecret(),
  // PostgreSQL: DB_HOST / DB_PORT / DB_NAME / DB_USER / DB_PASSWORD (or one DATABASE_URL instead)
  databaseUrl: databaseUrl(),
  // the old SQLite file: copied into Postgres once, on the first start with an empty Postgres
  sqliteFile: env.DB_FILE ? path.resolve(ROOT, env.DB_FILE) : path.join(DATA_DIR, "hag.db"),
  // extra sites allowed to call the API (only needed if the frontend is hosted somewhere else)
  corsOrigins: (env.CORS_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean),

  admin: { email: (env.ADMIN_EMAIL || "").trim().toLowerCase(), password: env.ADMIN_PASSWORD || "", name: env.ADMIN_NAME || "HAG Admin" },

  // keep these in step with what the shop shows (the frontend reads them from /api/config)
  shipping: {
    freeAbove: Number(env.FREE_SHIPPING_ABOVE) || 2999,
    standard: Number(env.SHIPPING_STANDARD) || 99,
    express: Number(env.SHIPPING_EXPRESS) || 149,
    standardDays: 5,
    expressDays: 2,
  },

  razorpay: {
    keyId: env.RAZORPAY_KEY_ID || "",
    keySecret: env.RAZORPAY_KEY_SECRET || "",
    get enabled() { return Boolean(this.keyId && this.keySecret); },
  },

  // the public address of the shop (used in emails, share previews and the sitemap)
  siteUrl: (env.SITE_URL || `http://localhost:${Number(env.PORT) || 3000}`).trim().replace(/\/+$/, ""),

  // emails (order confirmation, shipping updates, back in stock) — any SMTP service works
  mail: {
    host: (env.SMTP_HOST || "").trim(),
    port: Number(env.SMTP_PORT) || 587,
    user: (env.SMTP_USER || "").trim(),
    pass: env.SMTP_PASS || "",
    from: (env.MAIL_FROM || env.SMTP_USER || "").trim(),
    notify: (env.ORDER_ALERT_EMAIL || "").trim().toLowerCase(),
    get enabled() { return Boolean(this.host && this.from); },
  },

  // order text messages — SMS_PROVIDER "fast2sms", "twilio" or "android"; off (console only) when its keys are missing
  sms: {
    provider: (env.SMS_PROVIDER || "fast2sms").trim().toLowerCase(),
    fast2smsKey: (env.FAST2SMS_API_KEY || "").trim(),
    twilioSid: (env.TWILIO_ACCOUNT_SID || "").trim(),
    twilioToken: (env.TWILIO_AUTH_TOKEN || "").trim(),
    twilioFrom: (env.TWILIO_FROM || "").trim(),
    androidUser: (env.SMS_GATEWAY_USER || "").trim(),
    androidPass: (env.SMS_GATEWAY_PASSWORD || "").trim(),
    androidUrl: (env.SMS_GATEWAY_URL || "https://api.sms-gate.app/3rdparty/v1").trim().replace(/\/+$/, ""),
    // which order events get a text (placed, confirmed, packed, shipped, out_for_delivery, delivered, cancelled)
    events: (env.SMS_EVENTS || "placed,packed").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
    get enabled() {
      if (this.provider === "twilio") return Boolean(this.twilioSid && this.twilioToken && this.twilioFrom);
      if (this.provider === "android") return Boolean(this.androidUser && this.androidPass);
      return Boolean(this.fast2smsKey);
    },
  },

  // Delhivery courier — switched on only when DELHIVERY_TOKEN and DELHIVERY_PICKUP are in .env
  delhivery: {
    token: (env.DELHIVERY_TOKEN || "").trim(),
    pickup: (env.DELHIVERY_PICKUP || "").trim(),            // the warehouse name exactly as registered with Delhivery
    staging: (env.DELHIVERY_ENV || "").trim().toLowerCase() === "staging",
    weight: Number(env.DELHIVERY_DEFAULT_WEIGHT) || 500,     // grams per parcel when the admin doesn't change it
    syncMinutes: Number(env.DELHIVERY_SYNC_MINUTES) || 30,   // how often tracking is refreshed
    get enabled() { return Boolean(this.token && this.pickup); },
  },

  welcomeCoupon: { code: "WELCOME10", percent: 10 },

  // products at or below this stock show in "Low stock" (changeable in admin → Settings)
  lowStockAt: 5,
};
