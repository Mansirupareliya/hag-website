/* npm run reset-db — deletes ALL shop data in Postgres (orders, accounts, products, coupons, settings)
   so the shop starts fresh on the next start. Asks you to type RESET first. */
import readline from "node:readline/promises";
import pg from "pg";
import { config } from "../config.js";

const TABLES = ["admin_log", "settings", "coupons", "subscribers", "stock_alerts", "wishlist", "reviews", "messages",
  "order_events", "order_items", "orders", "products", "users"];
if (!config.databaseUrl) { console.error("The database settings (DB_USER, DB_PASSWORD...) are missing in BACKEND/.env"); process.exit(1); }
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question(`This deletes every order, account and product in ${new URL(config.databaseUrl).pathname.slice(1)}. Type RESET to go on: `);
rl.close();
if (answer.trim() !== "RESET") { console.log("Nothing deleted."); process.exit(0); }
const client = new pg.Client({ connectionString: config.databaseUrl });
await client.connect();
await client.query(`DROP TABLE IF EXISTS ${TABLES.join(", ")} CASCADE`);
await client.end();
console.log("Done — the tables are created again (with the starting products) on the next start.");
