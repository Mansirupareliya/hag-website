/* =========================================================
   Catalog: the fabrics, sizes and fits the shop offers.
   Edited in admin → Catalog; saved in the settings table.
   ========================================================= */
import { db, getSetting, setSetting } from "../db.js";
import { HttpError, bad, clean } from "./http.js";

export const DEFAULT_CATALOG = {
  fabrics: [
    { key: "cotton", name: "Cotton", tagline: "soft, everyday, all-season.", title: "Soft brushed cotton",
      text: "Heavyweight 320 GSM cotton fleece, brushed inside for a soft, warm hand-feel. Made for every day, every season.",
      care: "Machine wash cold, inside out. Do not tumble dry. Iron on low." },
    { key: "linen", name: "Linen", tagline: "light, breathable, made for summer.", title: "Breathable linen blend",
      text: "A light linen-cotton blend that keeps you cool in the heat. Relaxed drape with a natural, textured finish.",
      care: "Gentle wash cold. Line dry in shade. Iron while slightly damp." },
    { key: "denim", name: "Denim", tagline: "rugged, structured, limited run.", title: "Rugged soft denim",
      text: "Mid-weight 11 oz denim with a touch of stretch. Structured look, track-pant comfort. Limited production run.",
      care: "Wash cold, inside out, with dark colours. Line dry to keep the colour deep." },
  ],
  sizes: [
    { value: "S", note: 'Waist 28–30"' },
    { value: "M", note: 'Waist 30–32"' },
    { value: "L", note: 'Waist 32–34"' },
    { value: "XL", note: 'Waist 34–36"' },
    { value: "XXL", note: 'Waist 36–38"' },
  ],
  fits: [
    { key: "WIDE", name: "Wide Leg", note: "Loose, full length" },
    { key: "RELAX", name: "Relaxed", note: "Easy, soft drape" },
    { key: "STRAIGHT", name: "Straight", note: "Clean, classic line" },
    { key: "TAPERED", name: "Tapered", note: "Narrow at the ankle" },
  ],
};

export const getCatalog = () => getSetting("catalog") || DEFAULT_CATALOG;

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);

/* check a catalog sent from the admin, keep the keys products already use, then save */
export async function saveCatalog(input) {
  const old = getCatalog();
  if (!input || typeof input !== "object") throw bad("Invalid catalog");
  const list = (v, what, min, max) => {
    if (!Array.isArray(v) || v.length < min) throw bad(`Add at least ${min} ${what}`);
    if (v.length > max) throw bad(`At most ${max} ${what}`);
    return v;
  };

  // fabrics — the key is fixed once made (products point at it); the name can change
  const fabricKeys = new Set();
  const fabrics = list(input.fabrics, "fabric", 1, 12).map((f, i) => {
    const name = clean(f.name, 30);
    if (!name) throw bad(`Fabric ${i + 1} needs a name`, { field: `fabric-${i}` });
    let key = old.fabrics.some((o) => o.key === f.key) ? f.key : slugify(name) || "fabric";
    for (let n = 2; fabricKeys.has(key); n++) key = `${slugify(name)}-${n}`;
    fabricKeys.add(key);
    return { key, name, tagline: clean(f.tagline, 80), title: clean(f.title, 80) || name,
             text: clean(f.text, 600), care: clean(f.care, 300) };
  });
  const names = fabrics.map((f) => f.name.toLowerCase());
  if (new Set(names).size !== names.length) throw bad("Two fabrics have the same name");

  const sizes = list(input.sizes, "size", 1, 12).map((s, i) => {
    const value = clean(s.value, 10).toUpperCase();
    if (!value) throw bad(`Size ${i + 1} needs a label`, { field: `size-${i}` });
    return { value, note: clean(s.note, 40) };
  });
  if (new Set(sizes.map((s) => s.value)).size !== sizes.length) throw bad("Two sizes have the same label");

  const fitKeys = new Set();
  const fits = list(input.fits, "fit", 1, 10).map((f, i) => {
    const name = clean(f.name, 30);
    if (!name) throw bad(`Fit ${i + 1} needs a name`, { field: `fit-${i}` });
    const base = name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20) || "FIT";
    let key = old.fits.some((o) => o.key === f.key) ? f.key : base;
    for (let n = 2; fitKeys.has(key); n++) key = `${base}-${n}`;
    fitKeys.add(key);
    return { key, name, note: clean(f.note, 40) };
  });
  if (new Set(fits.map((f) => f.name.toLowerCase())).size !== fits.length) throw bad("Two fits have the same name");

  // nothing a product still uses may disappear
  const used = async (col, keys) => (await db.prepare(`SELECT ${col} AS k, COUNT(*) AS n FROM products GROUP BY ${col}`).all()).filter((r) => !keys.has(r.k));
  const lostFabric = (await used("cat", fabricKeys))[0];
  if (lostFabric) {
    const label = (old.fabrics.find((f) => f.key === lostFabric.k) || {}).name || lostFabric.k;
    throw new HttpError(409, `${lostFabric.n} product${lostFabric.n > 1 ? "s use" : " uses"} ${label} — move ${lostFabric.n > 1 ? "them" : "it"} to another fabric first`);
  }
  const lostFit = (await used("fit", fitKeys))[0];
  if (lostFit) {
    const label = (old.fits.find((f) => f.key === lostFit.k) || {}).name || lostFit.k;
    throw new HttpError(409, `${lostFit.n} product${lostFit.n > 1 ? "s use" : " uses"} the ${label} fit — change ${lostFit.n > 1 ? "them" : "it"} first`);
  }

  const catalog = { fabrics, sizes, fits };
  await setSetting("catalog", catalog);
  return catalog;
}
