/* =========================================================
   Link previews (WhatsApp / Instagram / Facebook / X) and Google:
   every page gets Open Graph tags added on the way out; product
   pages get their own title, photo, price and star rating, plus
   robots.txt and sitemap.xml.
   ========================================================= */
import fs from "node:fs";
import path from "node:path";
import { config, FRONTEND_DIR } from "../config.js";
import { db } from "../db.js";
import { productOut } from "../routes/shop.js";
import { ratingsByProduct } from "../routes/community.js";

const PAGES = ["index", "about", "lookbook", "size-guide", "shipping", "returns", "contact", "privacy", "terms"];
const PRIVATE = new Set(["admin", "invoice", "checkout"]);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const abs = (u) => (/^https?:/.test(u) ? u : `${config.siteUrl}/${String(u).replace(/^\//, "")}`);

const cache = new Map();
function read(file) {
  const m = fs.statSync(file).mtimeMs, c = cache.get(file);
  if (c && c.m === m) return c.t;
  const t = fs.readFileSync(file, "utf8");
  cache.set(file, { m, t });
  return t;
}

async function productTags(id) {
  const row = id ? await db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(id) : null;
  if (!row) return null;
  const p = productOut(row), rating = (await ratingsByProduct())[p.id];
  const desc = (p.description || `${p.name} — wide-leg track pants with the HAG side stripe. Elastic drawstring waist, side pockets.`).slice(0, 200);
  const url = abs(`product.html?id=${encodeURIComponent(p.id)}`);
  const ld = {
    "@context": "https://schema.org", "@type": "Product", name: p.name, description: desc, sku: p.id,
    image: p.images.map(abs), brand: { "@type": "Brand", name: "HAG" }, color: p.name.split(" — ")[1] || undefined,
    offers: { "@type": "Offer", url, priceCurrency: "INR", price: p.price,
              availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" },
    ...(rating ? { aggregateRating: { "@type": "AggregateRating", ratingValue: rating.avg, reviewCount: rating.count } } : {}),
  };
  return {
    title: `HAG™ — ${p.name}`, desc, url, image: abs(p.img), type: "product",
    extra: `<meta property="product:price:amount" content="${p.price}" />\n  <meta property="product:price:currency" content="INR" />\n  ` +
           `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`,
  };
}

function withTags(html, t) {
  if (t.title) html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(t.title)}</title>`);
  if (t.desc) html = html.replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${esc(t.desc)}" />`);
  // already-escaped text when it comes from the page itself
  const title = t.title ? esc(t.title) : (/<title>([\s\S]*?)<\/title>/.exec(html) || [])[1] || "HAG™";
  const desc = t.desc ? esc(t.desc) : (/<meta name="description" content="([^"]*)"/.exec(html) || [])[1] || "";
  const tags = `
  <link rel="canonical" href="${esc(t.url)}" />
  <meta property="og:site_name" content="HAG™" />
  <meta property="og:type" content="${t.type || "website"}" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${desc}" />
  <meta property="og:url" content="${esc(t.url)}" />
  <meta property="og:image" content="${esc(t.image)}" />
  <meta property="og:locale" content="en_IN" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="theme-color" content="#0b0b0b" />
  ${t.extra || ""}${t.noindex ? '\n  <meta name="robots" content="noindex" />' : ""}
`;
  return html.replace("</head>", tags + "</head>");
}

export function seo(app) {
  app.get("/robots.txt", (_req, res) => {
    res.type("text/plain").send(`User-agent: *\nDisallow: /admin.html\nDisallow: /invoice.html\nDisallow: /checkout.html\nDisallow: /api/\n\nSitemap: ${config.siteUrl}/sitemap.xml\n`);
  });

  app.get("/sitemap.xml", async (_req, res) => {
    const pages = PAGES.filter((p) => fs.existsSync(path.join(FRONTEND_DIR, p + ".html")))
      .map((p) => ({ loc: p === "index" ? `${config.siteUrl}/` : abs(p + ".html") }));
    const products = (await db.prepare("SELECT id, updated_at FROM products WHERE active = 1 ORDER BY no").all())
      .map((p) => ({ loc: abs(`product.html?id=${encodeURIComponent(p.id)}`), mod: p.updated_at.slice(0, 10) }));
    res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      [...pages, ...products].map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.mod ? `<lastmod>${u.mod}</lastmod>` : ""}</url>`).join("\n") + "\n</urlset>\n");
  });

  // HTML pages: add the preview tags
  app.use(async (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    const m = /^\/(?:([a-z0-9-]+?)(?:\.html)?)?$/.exec(req.path);
    if (!m) return next();
    const page = m[1] || "index";
    const file = path.join(FRONTEND_DIR, page + ".html");
    if (!fs.existsSync(file)) return next();
    let tags = { url: page === "index" ? `${config.siteUrl}/` : abs(page + ".html"), image: abs("assets/trackpant.webp"), noindex: PRIVATE.has(page) };
    if (page === "product") tags = { ...tags, ...((await productTags(String(req.query.id || "").slice(0, 120))) || {}) };
    res.set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
    res.send(withTags(read(file), tags));
  });
}
