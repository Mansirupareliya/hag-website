# HAG™ — website + backend

```
HAG WEBSITE/
├── FRONTEND/      the website (HTML, CSS, JS, images) + admin dashboard (admin.html)
└── BACKEND/       Node.js server: API, database, logins, orders, payments
```

The backend also serves the website, so you only run **one** thing.

## Run it on your computer

Needs **Node.js 22.13 or newer** (https://nodejs.org).

```powershell
cd "D:\HAG WEBSITE\BACKEND"
npm install        # first time only
npm start
```

Then open:

| Page | Address |
|---|---|
| Shop | http://localhost:3000 |
| Admin dashboard | http://localhost:3000/admin.html |

The admin login is `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `BACKEND/.env`.
Change the password there, then run `npm run reset-db` once (or change it before the first start).

> Opening `index.html` directly (double-click / file://) won't work any more — the site needs the server for accounts, prices and orders.

## What the backend does

| Feature | How it works |
|---|---|
| **Accounts** | Sign up / log in from the 👤 panel. Passwords are hashed (scrypt); the login is a secure httpOnly cookie (30 days with "Remember me"). |
| **Products** | Prices and stock live in the database. Change them in **Admin → Products** — the shop updates straight away. Hide a product with the "In shop" switch. |
| **Orders** | Checkout sends the bag to the server, which re-checks every price, stock and coupon (the browser is never trusted for money). Stock is reserved when the order is placed and returned if it's cancelled. |
| **Tracking** | Admin moves an order: Placed → Confirmed → Packed → Shipped → Out for delivery → Delivered, with an optional note, courier and AWB number. The customer sees it live in their account panel. Customers can cancel until the order ships. |
| **Coupons** | `WELCOME10` (10% off, once per customer) is given to newsletter subscribers. Create more in **Admin → Coupons**. |
| **Newsletter** | Emails are saved; see and copy them in **Admin → Newsletter**. |
| **Payments** | Cash on delivery works now. UPI / card use **Razorpay** and switch on by themselves when you add keys (below). |

## Turn on online payments (Razorpay)

1. Make an account at https://dashboard.razorpay.com → **Settings → API Keys**.
2. Put the keys in `BACKEND/.env` (use the **test** keys `rzp_test_…` first):
   ```
   RAZORPAY_KEY_ID=rzp_test_xxxxx
   RAZORPAY_KEY_SECRET=xxxxx
   ```
3. Restart the server. UPI and Card become selectable at checkout. Each payment's signature is checked on the server before the order is confirmed.
4. When everything works, swap in the **live** keys.

## Settings (`BACKEND/.env`)

Copy `.env.example` to `.env` if it's missing. Main settings: `PORT`, `JWT_SECRET` (long random text), `ADMIN_*`, shipping prices
(`FREE_SHIPPING_ABOVE`, `SHIPPING_STANDARD`, `SHIPPING_EXPRESS`), Razorpay keys. **Never share `.env`.**

## Useful commands (inside `BACKEND/`)

| Command | What it does |
|---|---|
| `npm start` | start the server |
| `npm run dev` | start and restart automatically when you edit backend files |
| `npm run reset-db` | delete all data (orders, accounts, coupons) and start fresh — stop the server first |

The database is one file: `BACKEND/data/hag.db` (SQLite). Back it up by copying that file while the server is stopped.

## Putting it online

Any Node host works (Render, Railway, a VPS with Nginx…):

1. Upload both folders (keep them side by side).
2. In `BACKEND/`: `npm install --omit=dev`, then `npm start`.
3. Set `NODE_ENV=production`, a new `JWT_SECRET`, a strong `ADMIN_PASSWORD`, and your Razorpay keys.
4. Use HTTPS (most hosts do this for you).
5. Make sure `BACKEND/data/` is on a **persistent disk**, otherwise orders are lost on redeploy.

## Still to connect (needs outside services)

- **Emails** (order confirmation, password reset) — needs an email service such as Resend, Brevo or Amazon SES.
- **Live courier tracking** — today the admin types the courier and AWB; a courier API (Shiprocket, Delhivery) could update it automatically.
