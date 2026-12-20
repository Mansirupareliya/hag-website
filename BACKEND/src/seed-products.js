/* The starting catalogue, copied into the database on first start.
   After that, change prices / stock from the admin dashboard (admin.html). */
const PHOTO = "assets/trackpant.webp";

export const SEED_PRODUCTS = [
  // ---- COTTON ----
  { name: "Stripe Track — Grey Melange", cat: "cotton", color: "#d9d9d6", price: 1999, stock: 24, tag: "BESTSELLER", img: PHOTO, fit: "WIDE" },
  { name: "Stripe Track — Jet Black", cat: "cotton", color: "#111111", price: 1999, stock: 18, img: PHOTO, fit: "WIDE" },
  { name: "Stripe Track — Navy", cat: "cotton", color: "#1f2a4d", price: 1999, stock: 15, img: PHOTO, fit: "WIDE" },
  { name: "Stripe Track — Bone White", cat: "cotton", color: "#efe9dc", price: 1999, stock: 20, img: PHOTO, fit: "WIDE" },
  // ---- LINEN ----
  { name: "Linen Track — Sand", cat: "linen", color: "#cdb994", price: 2499, stock: 12, tag: "NEW", img: PHOTO, fit: "RELAX" },
  { name: "Linen Track — Off White", cat: "linen", color: "#f1ede2", price: 2499, stock: 14, img: PHOTO, fit: "RELAX" },
  { name: "Linen Track — Olive", cat: "linen", color: "#6b6b45", price: 2499, stock: 9, img: PHOTO, fit: "RELAX" },
  { name: "Linen Track — Charcoal", cat: "linen", color: "#3d3d3b", price: 2499, stock: 11, img: PHOTO, fit: "RELAX" },
  // ---- DENIM ----
  { name: "Denim Track — Indigo", cat: "denim", color: "#2c3e6b", price: 2799, stock: 10, tag: "LTD", img: PHOTO, fit: "WIDE" },
  { name: "Denim Track — Washed Black", cat: "denim", color: "#3a3a3a", price: 2799, stock: 8, img: PHOTO, fit: "WIDE" },
  { name: "Denim Track — Ice Blue", cat: "denim", color: "#a9bfd6", price: 2799, stock: 11, img: PHOTO, fit: "WIDE" },
  { name: "Denim Track — Mid Blue", cat: "denim", color: "#4f6f9c", price: 2799, stock: 13, img: PHOTO, fit: "WIDE" },
];

// sizes, fits and fabric texts live in lib/catalog.js (editable in admin → Catalog)
