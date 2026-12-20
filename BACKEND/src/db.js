/* =========================================================
   HAG™ backend — database (PostgreSQL)
   Connection: in BACKEND/.env, either separate settings
     DB_HOST=localhost  DB_PORT=5432  DB_NAME=hag  DB_USER=postgres  DB_PASSWORD=…
   or one link: DATABASE_URL=postgres://user:password@host:5432/hag
   The database (here "hag") and its tables are created on first start.
   If an older SQLite file (data/hag.db) exists and Postgres is still
   empty, everything in it is copied over once (the file is kept as a backup).

   Queries use "?" placeholders: db.prepare(sql).get/all/run(...args) — all async.
   Inside tx(async () => …) every query runs in the same transaction.
   ========================================================= */
import fs from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { config } from "./config.js";
import { SEED_PRODUCTS } from "./seed-products.js";
import { HttpError } from "./lib/http.js";

// COUNT/SUM come back as bigint and AVG/ROUND as numeric: read them as plain JS numbers
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));

if (!config.databaseUrl) {
  console.error("\n✖ The database settings are missing in BACKEND/.env — add:\n" +
    "    DB_HOST=localhost\n    DB_PORT=5432\n    DB_NAME=hag\n    DB_USER=postgres\n    DB_PASSWORD=your Postgres password\n");
  process.exit(1);
}

/* "?" → "$1, $2 …" (question marks inside quotes are left alone) */
const cache = new Map();
function toPg(sql) {
  let out = cache.get(sql);
  if (out) return out;
  let n = 0, quote = null;
  out = "";
  for (const ch of sql) {
    if (quote) { if (ch === quote) quote = null; out += ch; continue; }
    if (ch === "'" || ch === '"') { quote = ch; out += ch; continue; }
    out += ch === "?" ? `$${++n}` : ch;
  }
  cache.set(sql, out);
  return out;
}

const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
pool.on("error", (err) => console.error("database:", err.message));
const txStore = new AsyncLocalStorage();

async function query(sql, args = []) {
  const client = txStore.getStore() || pool;
  try {
    return await client.query(toPg(sql), args);
  } catch (err) {
    // bad numbers in the URL (e.g. /reviews/abc) — a client mistake, not a server error
    if (err.code === "22P02" || err.code === "22003") throw new HttpError(400, "Invalid input");
    throw err;
  }
}

export const db = {
  prepare: (sql) => ({
    get: async (...args) => (await query(sql, args)).rows[0],
    all: async (...args) => (await query(sql, args)).rows,
    run: async (...args) => { const r = await query(sql, args); return { changes: r.rowCount, rows: r.rows }; },
  }),
  exec: (sql) => query(sql),
  pool,
};

/* run fn inside one transaction (all or nothing) */
export async function tx(fn) {
  if (txStore.getStore()) return fn();                 // already inside one
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const out = await txStore.run(client, fn);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/* first start: create the database itself if it doesn't exist yet */
async function ensureDatabase() {
  try {
    const c = await pool.connect();
    c.release();
  } catch (err) {
    if (err.code === "28P01" || err.code === "28000") {
      console.error(`\n✖ Postgres refused the login for user "${decodeURIComponent(new URL(config.databaseUrl).username)}" — check DB_USER and DB_PASSWORD in BACKEND/.env.\n`);
      process.exit(1);
    }
    if (err.code === "ECONNREFUSED") {
      console.error(`\n✖ Can't reach Postgres at ${new URL(config.databaseUrl).host} — check DB_HOST and DB_PORT, and that the PostgreSQL service is running (Windows: Services → postgresql-x64-19 → Start).\n`);
      process.exit(1);
    }
    if (err.code !== "3D000") throw err;              // 3D000 = database does not exist
    const url = new URL(config.databaseUrl);
    const name = decodeURIComponent(url.pathname.slice(1));
    if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw err;
    url.pathname = "/postgres";
    const admin = new pg.Client({ connectionString: url.toString() });
    await admin.connect();
    try { await admin.query(`CREATE DATABASE "${name}"`); } finally { await admin.end(); }
    console.log(`✓ created the Postgres database "${name}"`);
  }
}

/* timestamps are kept as ISO text (2026-12-06T04:33:59.917Z), the same as the shop always used */
const SCHEMA = `
CREATE OR REPLACE FUNCTION hag_now() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;
-- start of the day, N days ago (UTC) — used by the dashboard
CREATE OR REPLACE FUNCTION hag_since(days int) RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT to_char(date_trunc('day', now() AT TIME ZONE 'UTC') - make_interval(days => days), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  phone         TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin')),
  created_at    TEXT NOT NULL DEFAULT hag_now()
);

CREATE TABLE IF NOT EXISTS products (
  id          TEXT PRIMARY KEY,
  no          INTEGER NOT NULL,
  name        TEXT NOT NULL,
  cat         TEXT NOT NULL,
  color       TEXT NOT NULL,
  price       INTEGER NOT NULL CHECK (price >= 0),
  mrp         INTEGER,
  stock       INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  tag         TEXT,
  img         TEXT NOT NULL,
  fit         TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  images      TEXT NOT NULL DEFAULT '[]',
  active      INTEGER NOT NULL DEFAULT 1,
  updated_at  TEXT NOT NULL DEFAULT hag_now()
);

CREATE TABLE IF NOT EXISTS orders (
  id                  SERIAL PRIMARY KEY,
  no                  TEXT NOT NULL UNIQUE,
  user_id             INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name                TEXT NOT NULL,
  email               TEXT NOT NULL,
  phone               TEXT NOT NULL,
  line1               TEXT NOT NULL,
  line2               TEXT NOT NULL DEFAULT '',
  city                TEXT NOT NULL,
  state               TEXT NOT NULL,
  pincode             TEXT NOT NULL,
  delivery            TEXT NOT NULL CHECK (delivery IN ('standard','express')),
  pay                 TEXT NOT NULL CHECK (pay IN ('upi','card','cod')),
  payment_status      TEXT NOT NULL CHECK (payment_status IN ('cod','pending','paid','failed','refunded')),
  razorpay_order_id   TEXT,
  razorpay_payment_id TEXT,
  subtotal            INTEGER NOT NULL,
  shipping            INTEGER NOT NULL,
  express             INTEGER NOT NULL DEFAULT 0,
  discount            INTEGER NOT NULL DEFAULT 0,
  coupon              TEXT,
  total               INTEGER NOT NULL,
  status              TEXT NOT NULL,
  courier             TEXT NOT NULL DEFAULT '',
  tracking_no         TEXT NOT NULL DEFAULT '',
  admin_note          TEXT NOT NULL DEFAULT '',
  created_at          TEXT NOT NULL DEFAULT hag_now(),
  updated_at          TEXT NOT NULL DEFAULT hag_now()
);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS orders_email ON orders(lower(email));

CREATE TABLE IF NOT EXISTS order_items (
  id         SERIAL PRIMARY KEY,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  name       TEXT NOT NULL,
  cat        TEXT NOT NULL,
  img        TEXT NOT NULL,
  size       TEXT NOT NULL,
  fit        TEXT NOT NULL,
  qty        INTEGER NOT NULL CHECK (qty > 0),
  price      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS order_items_product ON order_items(product_id);

CREATE TABLE IF NOT EXISTS order_events (
  id       SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status   TEXT NOT NULL,
  note     TEXT NOT NULL DEFAULT '',
  at       TEXT NOT NULL DEFAULT hag_now()
);
CREATE INDEX IF NOT EXISTS order_events_order ON order_events(order_id);

CREATE TABLE IF NOT EXISTS messages (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  phone      TEXT NOT NULL DEFAULT '',
  topic      TEXT NOT NULL,
  order_no   TEXT NOT NULL DEFAULT '',
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'new',
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT hag_now()
);

CREATE TABLE IF NOT EXISTS reviews (
  id         SERIAL PRIMARY KEY,
  product_id TEXT NOT NULL,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  rating     INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title      TEXT NOT NULL DEFAULT '',
  body       TEXT NOT NULL,
  size       TEXT NOT NULL DEFAULT '',
  fit_feel   TEXT NOT NULL DEFAULT '',
  photos     TEXT NOT NULL DEFAULT '[]',
  verified   INTEGER NOT NULL DEFAULT 0,
  status     TEXT NOT NULL DEFAULT 'live',
  reply      TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT hag_now(),
  updated_at TEXT NOT NULL DEFAULT hag_now()
);
CREATE UNIQUE INDEX IF NOT EXISTS reviews_one_each ON reviews(user_id, product_id);
CREATE INDEX IF NOT EXISTS reviews_product ON reviews(product_id);

CREATE TABLE IF NOT EXISTS wishlist (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT hag_now(),
  PRIMARY KEY (user_id, product_id)
);

CREATE TABLE IF NOT EXISTS stock_alerts (
  id          SERIAL PRIMARY KEY,
  product_id  TEXT NOT NULL,
  email       TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT hag_now(),
  notified_at TEXT,
  UNIQUE (product_id, email)
);

CREATE TABLE IF NOT EXISTS subscribers (
  id         SERIAL PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT hag_now()
);

CREATE TABLE IF NOT EXISTS coupons (
  code           TEXT PRIMARY KEY,
  percent        INTEGER NOT NULL CHECK (percent BETWEEN 1 AND 90),
  min_total      INTEGER NOT NULL DEFAULT 0,
  max_uses       INTEGER,
  uses           INTEGER NOT NULL DEFAULT 0,
  once_per_email INTEGER NOT NULL DEFAULT 0,
  active         INTEGER NOT NULL DEFAULT 1,
  expires_at     TEXT,
  created_at     TEXT NOT NULL DEFAULT hag_now()
);

-- shop settings changed from the admin (shipping rates, catalog, size chart…) + a log of admin actions
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- courier: the last scan reported by Delhivery (shown in the admin) and when it was checked
ALTER TABLE orders ADD COLUMN IF NOT EXISTS courier_status TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS courier_checked_at TEXT;

CREATE TABLE IF NOT EXISTS admin_log (
  id      SERIAL PRIMARY KEY,
  user_id INTEGER,
  who     TEXT NOT NULL,
  action  TEXT NOT NULL,
  target  TEXT NOT NULL DEFAULT '',
  detail  TEXT NOT NULL DEFAULT '',
  at      TEXT NOT NULL DEFAULT hag_now()
);
`;
// copy order matters (orders before their items, users before orders)
export const TABLES = ["users", "products", "orders", "order_items", "order_events", "messages", "reviews",
  "wishlist", "stock_alerts", "subscribers", "coupons", "settings", "admin_log"];

/* ---------- settings: kept in memory, saved to the database ---------- */
const settings = new Map();
export function getSetting(key) {
  return settings.has(key) ? structuredClone(settings.get(key)) : undefined;
}
export async function setSetting(key, value) {
  await db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
    .run(key, JSON.stringify(value));
  settings.set(key, structuredClone(value));
}
async function loadSettings() {
  settings.clear();
  for (const row of await db.prepare("SELECT key, value FROM settings").all()) {
    try { settings.set(row.key, JSON.parse(row.value)); } catch {}
  }
}

/* ---------- one-time copy from the old SQLite file ---------- */
async function importSqlite() {
  if (!fs.existsSync(config.sqliteFile)) return false;
  const { DatabaseSync } = await import("node:sqlite");
  const old = new DatabaseSync(config.sqliteFile, { readOnly: true });
  const has = new Set(old.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));
  let total = 0;
  await tx(async () => {
    for (const table of TABLES) {
      if (!has.has(table)) continue;
      const pgCols = new Set((await db.prepare("SELECT column_name FROM information_schema.columns WHERE table_name = ? AND table_schema = current_schema()").all(table)).map((c) => c.column_name));
      const cols = old.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name).filter((c) => pgCols.has(c));
      const rows = old.prepare(`SELECT ${cols.map((c) => `"${c}"`).join(", ")} FROM ${table}`).all();
      const ins = db.prepare(`INSERT INTO ${table} (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map(() => "?").join(", ")}) ON CONFLICT DO NOTHING`);
      for (const r of rows) await ins.run(...cols.map((c) => r[c]));
      total += rows.length;
      // the next new row continues after the copied ids
      if (pgCols.has("id") && (await db.prepare("SELECT pg_get_serial_sequence(?, 'id') AS s").get(table)).s)
        await db.exec(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), GREATEST((SELECT COALESCE(MAX(id), 0) FROM ${table}), 1), (SELECT COUNT(*) > 0 FROM ${table}))`);
      if (rows.length) console.log(`  ↳ ${table}: ${rows.length}`);
    }
  });
  old.close();
  return total > 0;
}

/* ---------- start up ---------- */
await ensureDatabase();
await db.exec(SCHEMA);

const empty = async (t) => !(await db.prepare(`SELECT 1 FROM ${t} LIMIT 1`).get());
if (await empty("users") && await empty("products") && await empty("orders")) {
  console.log(`Copying the old SQLite data (${config.sqliteFile}) into Postgres…`);
  if (await importSqlite()) console.log("✓ old data copied — data/hag.db is kept as a backup and no longer used");
  else console.log("  (no old data found)");
}

/* first start: add the products and the welcome coupon */
if (await empty("products")) {
  const ins = db.prepare(`INSERT INTO products (id, no, name, cat, color, price, stock, tag, img, fit)
                          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  await tx(async () => {
    for (const [i, p] of SEED_PRODUCTS.entries()) {
      const id = p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      await ins.run(id, i + 1, p.name, p.cat, p.color, p.price, p.stock, p.tag || null, p.img, p.fit);
    }
  });
  console.log(`✓ added ${SEED_PRODUCTS.length} products`);
}
await db.prepare("INSERT INTO coupons (code, percent, once_per_email) VALUES (?, ?, 1) ON CONFLICT (code) DO NOTHING")
  .run(config.welcomeCoupon.code, config.welcomeCoupon.percent);

await loadSettings();
Object.assign(config.shipping, getSetting("shipping") || {});
if (getSetting("lowStockAt") !== undefined) config.lowStockAt = getSetting("lowStockAt");
