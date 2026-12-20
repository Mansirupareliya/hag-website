/* =========================================================
   Size chart (body measurements in inches) — edited in admin → Fabrics, sizes & fits.
   One row per size in the catalog. waist / hip are body ranges [min, max];
   length (waist to hem) and inseam are the garment's measurements.
   ========================================================= */
import { getSetting, setSetting } from "../db.js";
import { getCatalog } from "./catalog.js";
import { bad } from "./http.js";

export const DEFAULT_SIZE_CHART = {
  rows: {
    S: { waist: [28, 30], hip: [37, 39], length: 40, inseam: 29 },
    M: { waist: [30, 32], hip: [39, 41], length: 41, inseam: 29.5 },
    L: { waist: [32, 34], hip: [41, 43], length: 42, inseam: 30 },
    XL: { waist: [34, 36], hip: [43, 45], length: 42.5, inseam: 30.5 },
    XXL: { waist: [36, 38], hip: [45, 47], length: 43, inseam: 31 },
  },
  model: 'Model is 5\'11" (180 cm), waist 31" — wearing size M.',
};

/* the saved chart, limited to the sizes the shop sells right now (in catalog order) */
export function getSizeChart() {
  const saved = getSetting("sizeChart") || DEFAULT_SIZE_CHART;
  const rows = {};
  for (const s of getCatalog().sizes) rows[s.value] = saved.rows?.[s.value] || DEFAULT_SIZE_CHART.rows[s.value] || null;
  return { rows, model: saved.model ?? DEFAULT_SIZE_CHART.model };
}

const num = (v, label, size) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 10 || n > 80) throw bad(`${size}: enter ${label} in inches (10–80)`);
  return Math.round(n * 2) / 2;        // nearest half inch
};
const range = (v, label, size) => {
  if (!Array.isArray(v) || v.length !== 2) throw bad(`${size}: enter ${label} as from – to`);
  const a = num(v[0], label, size), b = num(v[1], label, size);
  if (b < a) throw bad(`${size}: ${label} "to" must be bigger than "from"`);
  return [a, b];
};

export async function saveSizeChart(input) {
  if (!input || typeof input !== "object") throw bad("Invalid size chart");
  const rows = {};
  for (const s of getCatalog().sizes) {
    const r = input.rows?.[s.value];
    if (!r) continue;                                  // a size can be left without measurements
    rows[s.value] = {
      waist: range(r.waist, "waist", s.value),
      hip: range(r.hip, "hip", s.value),
      length: num(r.length, "length", s.value),
      inseam: num(r.inseam, "inseam", s.value),
    };
  }
  const model = typeof input.model === "string" ? input.model.trim().slice(0, 160) : "";
  await setSetting("sizeChart", { rows, model });
  return getSizeChart();
}
