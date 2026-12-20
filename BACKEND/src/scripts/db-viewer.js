/* =========================================================
   HAG™ — local database viewer (READ-ONLY)
   npm run db   →   http://127.0.0.1:4000
   Opens the shop's PostgreSQL database read-only: you can look,
   sort and search, but nothing can be changed from here (every
   connection is read-only). Only this computer can open it.
   Password hashes are hidden.
   ========================================================= */
import http from "node:http";
import pg from "pg";
import { config } from "../config.js";

const PORT = Number(process.env.DB_VIEWER_PORT) || 4000;
if (!config.databaseUrl) { console.error("The database settings (DB_USER, DB_PASSWORD...) are missing in BACKEND/.env"); process.exit(1); }
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 3, options: "-c default_transaction_read_only=on" });
const rows = async (sql, args = []) => (await pool.query(sql, args)).rows;
const HIDE = /hash|secret|token/i;               // never shown
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const qid = (n) => `"${n.replace(/"/g, '""')}"`;

async function tables() {
  const list = await rows("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name");
  for (const t of list) t.rows = (await rows(`SELECT COUNT(*) AS n FROM ${qid(t.name)}`))[0].n;
  return list;
}

function cell(col, v) {
  if (HIDE.test(col)) return `<i class="mute">hidden</i>`;
  if (v === null) return `<i class="mute">—</i>`;
  let s = String(v);
  if (s.length > 160) return `<details><summary>${esc(s.slice(0, 120))}…</summary><pre>${esc(prettyJson(s))}</pre></details>`;
  if (/^\/uploads\/.+\.(png|jpe?g|webp)$/i.test(s)) return `<a href="http://localhost:3000${esc(s)}" target="_blank">${esc(s)}</a>`;
  return esc(s);
}
function prettyJson(s) { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; } }

async function page(url) {
  const all = await tables();
  const t = url.searchParams.get("t") || all[0]?.name;
  const known = all.find((x) => x.name === t);
  let body = `<p>Pick a table.</p>`;
  if (known) {
    const cols = (await rows("SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position", [t])).map((c) => c.name);
    const sortable = cols.filter((c) => !HIDE.test(c));
    const sort = sortable.includes(url.searchParams.get("s")) ? url.searchParams.get("s") : null;
    const dir = url.searchParams.get("d") === "asc" ? "ASC" : "DESC";
    const q = (url.searchParams.get("q") || "").trim();
    const pageNo = Math.max(1, Number(url.searchParams.get("p")) || 1);
    const per = 100;
    const searchable = cols.filter((c) => !HIDE.test(c));
    const where = q ? `WHERE ${searchable.map((c) => `CAST(${qid(c)} AS TEXT) ILIKE $1`).join(" OR ")}` : "";
    const args = q ? [`%${q.replace(/[\\%_]/g, "\\$&")}%`] : [];      // search for the text as typed (% and _ are not wildcards)
    const total = (await rows(`SELECT COUNT(*) AS n FROM ${qid(t)} ${where}`, args))[0].n;
    // newest first by default (tables with an id), otherwise by the first column
    const order = sort ? `ORDER BY ${qid(sort)} ${dir}` : cols.includes("id") ? "ORDER BY id DESC" : `ORDER BY ${qid(cols[0])}`;
    const data = await rows(`SELECT * FROM ${qid(t)} ${where} ${order} LIMIT ${per} OFFSET ${(pageNo - 1) * per}`, args);
    const link = (o) => { const u = new URLSearchParams({ t, ...(q && { q }), ...(sort && { s: sort, d: dir.toLowerCase() }), ...o }); return `?${u}`; };
    const pages = Math.max(1, Math.ceil(total / per));
    body = `
      <header class="top"><h1>${esc(t)}</h1><span class="mute">${total} row${total === 1 ? "" : "s"}${q ? ` matching “${esc(q)}”` : ""}</span>
        <form><input type="hidden" name="t" value="${esc(t)}" /><input name="q" value="${esc(q)}" placeholder="Search this table…" /><button>Search</button>${q ? ` <a href="?t=${encodeURIComponent(t)}">clear</a>` : ""}</form></header>
      <div class="wrap"><table><thead><tr>${cols.map((c) => `<th><a href="${link({ s: c, d: sort === c && dir === "DESC" ? "asc" : "desc", p: 1 })}">${esc(c)}${sort === c ? (dir === "DESC" ? " ↓" : " ↑") : ""}</a></th>`).join("")}</tr></thead>
      <tbody>${data.map((r) => `<tr>${cols.map((c) => `<td>${cell(c, r[c])}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${cols.length}" class="mute">No rows.</td></tr>`}</tbody></table></div>
      ${pages > 1 ? `<nav class="pg">${pageNo > 1 ? `<a href="${link({ p: pageNo - 1 })}">← Prev</a>` : ""}<span>Page ${pageNo} / ${pages}</span>${pageNo < pages ? `<a href="${link({ p: pageNo + 1 })}">Next →</a>` : ""}</nav>` : ""}`;
  }
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>HAG™ — PostgreSQL (read-only)</title><style>
*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,sans-serif;background:#f3f2ec;color:#111;display:grid;grid-template-columns:230px minmax(0,1fr);min-height:100vh}
aside{background:#111;color:#eee;padding:18px 12px;position:sticky;top:0;height:100vh;overflow:auto}
aside b{display:block;font-size:18px;letter-spacing:.04em;margin:0 6px 4px}aside small{display:block;margin:0 6px 16px;color:#D7FF3A}
aside a{display:flex;justify-content:space-between;color:#ddd;text-decoration:none;padding:7px 10px;border-radius:8px}aside a:hover{background:#222}
aside a.on{background:#D7FF3A;color:#111;font-weight:600}aside a span{opacity:.6}
main{padding:22px;min-width:0}.top{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;margin-bottom:14px}h1{margin:0;font-size:22px}
form{margin-left:auto;display:flex;gap:6px;align-items:center}input{padding:8px 10px;border:1px solid #ccc;border-radius:8px;width:240px}button{padding:8px 14px;border:0;border-radius:8px;background:#111;color:#D7FF3A;cursor:pointer}
.wrap{overflow:auto;background:#fff;border-radius:10px;box-shadow:0 1px 3px #0001;max-height:calc(100vh - 130px)}
table{border-collapse:collapse;width:max-content;min-width:100%}th,td{padding:7px 10px;border-bottom:1px solid #eee;text-align:left;vertical-align:top;max-width:380px;word-break:break-word}
th{position:sticky;top:0;background:#fafaf6;font-size:12px;text-transform:uppercase;letter-spacing:.03em;z-index:1}th a{color:#111;text-decoration:none}
tr:hover td{background:#fbffe6}.mute{color:#999}pre{white-space:pre-wrap;font-size:12px;margin:6px 0 0}summary{cursor:pointer}
.pg{display:flex;gap:14px;align-items:center;margin-top:12px}.pg a{color:#111}
@media (max-width:700px){body{grid-template-columns:1fr}aside{position:static;height:auto}form{margin-left:0}input{width:100%}}
</style></head><body>
<aside><b>HAG™ DATABASE</b><small>PostgreSQL · read-only · nothing can be changed here</small>
${all.map((x) => `<a href="?t=${encodeURIComponent(x.name)}" class="${x.name === t ? "on" : ""}">${esc(x.name)}<span>${x.rows}</span></a>`).join("")}</aside>
<main>${body}</main></body></html>`;
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (url.pathname !== "/") { res.writeHead(404).end(); return; }
    const html = await page(url);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY" });
    res.end(html);
  } catch (e) {
    res.writeHead(500, { "content-type": "text/plain" }).end("Error: " + e.message);
  }
}).listen(PORT, "127.0.0.1", () => console.log(`HAG database viewer (read-only): http://127.0.0.1:${PORT}`));
