/* /api — reviews, wishlist and "email me when it's back" alerts */
import { Router } from "express";
import { db, tx } from "../db.js";
import { requireUser } from "../lib/auth.js";
import { bad, notFound, clean, email, int } from "../lib/http.js";
import { saveImage } from "../lib/uploads.js";

const r = Router();

/* one product in many colours shares its reviews: same fabric + same name before the " — " */
const baseOf = (name) => name.split(" — ")[0];
export async function familyIds(p) {
  return (await db.prepare("SELECT id, name FROM products WHERE cat = ?").all(p.cat))
    .filter((x) => baseOf(x.name) === baseOf(p.name)).map((x) => x.id);
}
const inList = (ids) => ids.map(() => "?").join(",");

/* star average + count for every product (shown on the product cards) */
export async function ratingsByProduct() {
  const rows = await db.prepare(`SELECT p.id, p.cat, p.name, r.rating FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.status = 'live'`).all();
  const fam = new Map();
  for (const x of rows) {
    const k = x.cat + "|" + baseOf(x.name);
    const f = fam.get(k) || { sum: 0, count: 0 };
    f.sum += x.rating; f.count++;
    fam.set(k, f);
  }
  const out = {};
  for (const p of await db.prepare("SELECT id, cat, name FROM products").all()) {
    const f = fam.get(p.cat + "|" + baseOf(p.name));
    if (f) out[p.id] = { avg: Math.round((f.sum / f.count) * 10) / 10, count: f.count };
  }
  return out;
}

const PHOTO = /^\/uploads\/r-[a-z0-9-]+\.(webp|jpg|png)$/;
const FEEL = ["small", "true", "large"];
const reviewOut = (x, colours) => {
  let photos = [];
  try { photos = JSON.parse(x.photos || "[]"); } catch {}
  return {
    id: x.id, name: x.name, rating: x.rating, title: x.title, body: x.body, size: x.size, fitFeel: x.fit_feel,
    colour: colours.get(x.product_id) || "", photos, verified: Boolean(x.verified), reply: x.reply,
    createdAt: x.created_at, edited: x.updated_at !== x.created_at,
  };
};

/* did this shopper receive this product (any colour)? → "Verified buyer" */
async function boughtIt(user, ids) {
  return Boolean(await db.prepare(`SELECT 1 FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE i.product_id IN (${inList(ids)}) AND o.status = 'delivered'
      AND (o.user_id = ? OR (o.user_id IS NULL AND lower(o.email) = ?)) LIMIT 1`).get(...ids, user.id, user.email));
}

const findProduct = async (id) => {
  const p = await db.prepare("SELECT * FROM products WHERE id = ?").get(clean(id, 120));
  if (!p) throw notFound("Product not found");
  return p;
};

/* ---------- reviews ---------- */
r.get("/products/:id/reviews", async (req, res) => {
  const p = await findProduct(req.params.id);
  const ids = await familyIds(p);
  const colours = new Map((await db.prepare(`SELECT id, name FROM products WHERE id IN (${inList(ids)})`).all(...ids))
    .map((x) => [x.id, x.name.split(" — ")[1] || ""]));
  const all = await db.prepare(`SELECT * FROM reviews WHERE status = 'live' AND product_id IN (${inList(ids)}) ORDER BY id DESC`).all(...ids);

  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, fit = { small: 0, true: 0, large: 0 };
  let sum = 0, withPhotos = 0;
  for (const x of all) {
    dist[x.rating]++; sum += x.rating;
    if (fit[x.fit_feel] !== undefined) fit[x.fit_feel]++;
    if (x.photos !== "[]") withPhotos++;
  }
  const list = all.map((x) => reviewOut(x, colours));
  const sort = clean(req.query.sort, 10);
  if (sort === "top") list.sort((a, b) => b.rating - a.rating || (b.photos.length - a.photos.length));
  else if (sort === "low") list.sort((a, b) => a.rating - b.rating);
  else if (sort === "photos") list.sort((a, b) => b.photos.length - a.photos.length);

  let mine = null, verified = false;
  if (req.user) {
    const m = await db.prepare(`SELECT * FROM reviews WHERE user_id = ? AND product_id IN (${inList(ids)}) ORDER BY id DESC LIMIT 1`).get(req.user.id, ...ids);
    mine = m ? { ...reviewOut(m, colours), status: m.status, productId: m.product_id } : null;
    verified = await boughtIt(req.user, ids);
  }
  res.json({
    summary: { count: all.length, avg: all.length ? Math.round((sum / all.length) * 10) / 10 : 0, dist, fit, withPhotos },
    reviews: list.slice(0, 60), mine, verified,
  });
});

r.post("/products/:id/reviews", requireUser, async (req, res) => {
  const p = await findProduct(req.params.id);
  const ids = await familyIds(p);
  const b = req.body || {};
  const rating = int(b.rating, "rating", { min: 1, max: 5 });
  const title = clean(b.title, 80);
  const body = clean(b.body, 1500);
  if (body.length < 10) throw bad("Tell us a little more (at least 10 characters)", { field: "body" });
  if ((body.match(/https?:\/\//gi) || []).length) throw bad("Please remove links from your review", { field: "body" });
  const size = clean(b.size, 10);
  const fitFeel = FEEL.includes(b.fitFeel) ? b.fitFeel : "";
  const photos = Array.isArray(b.photos) ? b.photos.map(String).filter((u) => PHOTO.test(u)).slice(0, 3) : [];
  const name = (req.user.name.split(" ")[0] + (req.user.name.split(" ")[1] ? " " + req.user.name.split(" ")[1][0] + "." : "")).slice(0, 40);
  const verified = (await boughtIt(req.user, ids)) ? 1 : 0;

  // one review per shopper per product family: writing again updates it
  const old = await db.prepare(`SELECT * FROM reviews WHERE user_id = ? AND product_id IN (${inList(ids)})`).get(req.user.id, ...ids);
  if (old) {
    await db.prepare(`UPDATE reviews SET rating = ?, title = ?, body = ?, size = ?, fit_feel = ?, photos = ?, verified = ?, name = ?,
                updated_at = hag_now() WHERE id = ?`)
      .run(rating, title, body, size, fitFeel, JSON.stringify(photos), verified, name, old.id);
  } else {
    await db.prepare(`INSERT INTO reviews (product_id, user_id, name, rating, title, body, size, fit_feel, photos, verified)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, product_id) DO NOTHING`)
      .run(p.id, req.user.id, name, rating, title, body, size, fitFeel, JSON.stringify(photos), verified);
  }
  res.status(old ? 200 : 201).json({ ok: true, updated: Boolean(old) });
});

r.delete("/reviews/mine/:id", requireUser, async (req, res) => {
  const { changes } = await db.prepare("DELETE FROM reviews WHERE id = ? AND user_id = ?").run(Number(req.params.id), req.user.id);
  if (!changes) throw notFound("Review not found");
  res.json({ ok: true });
});

r.post("/reviews/photos", requireUser, (req, res) => {
  res.status(201).json({ url: saveImage(req.body.data, { prefix: "r-", maxMb: 3 }) });
});

/* ---------- wishlist (saved in the account; guests keep theirs in the browser) ---------- */
r.get("/wishlist", requireUser, async (req, res) => {
  res.json({ ids: (await db.prepare("SELECT product_id FROM wishlist WHERE user_id = ? ORDER BY created_at, product_id").all(req.user.id)).map((x) => x.product_id) });
});
r.put("/wishlist", requireUser, async (req, res) => {
  const wanted = Array.isArray(req.body.ids) ? [...new Set(req.body.ids.map((x) => clean(String(x), 120)))].slice(0, 100) : null;
  if (!wanted) throw bad("Invalid wishlist");
  const real = new Set((await db.prepare("SELECT id FROM products").all()).map((x) => x.id));
  const ids = wanted.filter((id) => real.has(id));
  await tx(async () => {
    await db.prepare("DELETE FROM wishlist WHERE user_id = ?").run(req.user.id);
    const add = db.prepare("INSERT INTO wishlist (user_id, product_id) VALUES (?, ?) ON CONFLICT DO NOTHING");
    for (const id of ids) await add.run(req.user.id, id);
  });
  res.json({ ids });
});

/* ---------- "email me when it's back in stock" ---------- */
r.post("/products/:id/notify", async (req, res) => {
  const p = await findProduct(req.params.id);
  const mail = email(req.body.email);
  if (p.stock > 0 && p.active) return res.json({ ok: true, inStock: true });
  await db.prepare(`INSERT INTO stock_alerts (product_id, email) VALUES (?, ?)
              ON CONFLICT (product_id, email) DO UPDATE SET notified_at = NULL, created_at = hag_now()`).run(p.id, mail);
  res.status(201).json({ ok: true });
});

export default r;
