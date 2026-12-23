# Tuutoo Clothing — online store

Women's clothing store with ready-made sizes, made-to-measure ordering through the 3D fitting room, PayHere and Koko payments, order PDFs sent to the owner's WhatsApp, and an admin panel.

- **Backend:** Node.js 22.13+ (Express 5), SQLite via the built-in `node:sqlite` module (no database server needed)
- **Storefront:** plain HTML/CSS/JS in `public/`
- **3D fitting room:** the existing Avra studio in `../dist`, served at `/studio/` with a shop bridge (`public/js/studio-bridge.js`)

## Run it locally

```sh
cd store
npm install
npm run seed                      # categories, 3 banners + 26 DEMO products with sample photos (seed-data/CREDITS.md)
npm run create-admin -- owner     # asks for a password (12+ chars)
cp .env.example .env              # then edit: BASE_URL=http://localhost:3000, PayHere sandbox keys
npm start                         # http://localhost:3000   admin: http://localhost:3000/admin/
npm test                          # 11 integration tests (payments, security, admin)
```

Remove demo products when real ones are added: `npm run seed -- --remove-demo`.

## How the main features work

| Feature | Where |
|---|---|
| Products, categories, 600+ items, search, sort, pagination | `lib/products.js`, `public/shop.html` |
| Bulk upload: CSV import/export + images named by SKU (`TT1023.jpg`, `TT1023-2.jpg`) | Admin → Bulk import |
| Custom size: customer types measurements **or** creates a 3D avatar from photos | `public/js/product.js`, `public/js/studio-bridge.js` |
| PayHere hosted checkout + verified notify callback | `lib/payhere.js`, `routes/payments.js` |
| Koko instalments (RSA-signed request + verified callback) | `lib/koko.js` |
| Order PDF (open or download from Admin → Orders) | `lib/pdf.js` |
| Admin: dashboard, orders, status, PDF, resend WhatsApp, products, banners, settings | `public/admin/`, `routes/admin.js` |
| Privacy, terms, refund, delivery/exchange pages | `tools/pages/*.html` → `python3 tools/build-pages.py` |

### Custom-size order flow
1. Customer picks **Custom size** on a product.
2. **Create my 3D avatar** opens `/studio/?product=<slug>`. The product photo is loaded into the try-on automatically, and the feminine base is selected.
3. Customer adds front + side photos and height. The studio estimates measurements; the customer reviews and confirms them.
4. **Fit this dress on me** fills the garment measurements from her body size (+ ease) and dresses the avatar.
5. **Use my measurements** returns to the product with the numbers; she adds to bag and pays.
6. When payment is verified, the owner gets a PDF on WhatsApp with all items and the measurements.

Photos never leave the customer's browser. Only the confirmed numbers are sent.

> **Accuracy:** photo-based measurement is an estimate (camera angle, clothing and lighting affect it). No photo method gives 100%. The flow therefore makes the customer review every value, and the tailor works from the **confirmed numbers** in the PDF. For tricky orders, confirm bust/waist/hips with the customer on WhatsApp before cutting.

### 3D try-on photos
The studio works best with a clear **front photo of the garment on a plain background** (flat lay or on a mannequin). In the product editor, mark that image with **3D**. Products of type *Other* (pants, sets) offer measurements without the 3D preview.

## Payment setup

### PayHere
1. Sign up at payhere.lk, finish business verification.
2. Settings → Domains & Credentials → add your domain → copy **Merchant ID** and **Merchant Secret** into `.env`.
3. Keep `PAYHERE_SANDBOX=true` and test with PayHere's sandbox test cards. Check that the order turns **Paid** in the admin (this needs the site to be reachable on the public internet: the notify URL is `BASE_URL/api/payments/payhere/notify`).
4. Switch to `PAYHERE_SANDBOX=false` with the live credentials.

### Koko
Apply as a Koko merchant. They provide a merchant ID, API key, and their public key, and you generate a key pair (send them your public key). Put the values in `.env`. **Test in the Koko sandbox first.** The field names follow Koko's published plugin integration; confirm them against the merchant pack Koko sends you.

### Payzy / Mintpay
Not connected yet. Both need a merchant agreement and API documentation from the provider. Add them as new modules next to `lib/koko.js` once you have the documentation.

## Order PDFs
When a payment is confirmed, the order PDF is generated and saved. It is also emailed to Settings → **Order alert email** (or `ADMIN_EMAIL`) when SMTP is set up; the order page shows whether the email went out, and **Email PDF to owner** sends it again. On the customer's thank-you page, **Send order on WhatsApp** opens WhatsApp with the order number filled in (the customer presses Send). In Admin → Orders, use **Download** on any row, or **Open PDF** / **Download PDF** on the order page.

## Order stages and customer emails
After payment an order moves through **Paid → Preparing → Ready to ship → Handed to courier → Delivered**. The order page shows one plain next-step button at a time (Start preparing, Packed – ready to ship, Mark as delivered). At **Hand to courier** the owner types only the courier company and tracking number (tracking link optional); the page shows the exact email the customer will get, then **Save and email the customer** sends it. **Change courier details** fixes a mistake and can email again. A hidden "Change the stage by hand" box handles corrections and cancellations. The customer's order page shows the same progress and, once shipped, the courier and tracking number.

Customers get two emails (needs SMTP):
- **Thank-you email**: sent by itself when the payment goes through, with the order summary.
- **Courier email**: sent when you press **Save and email the customer** on the courier form.

Edit the subject and wording of both in Settings → **Customer emails** (`{firstName}`, `{orderNo}`, `{courier}`, `{trackingNo}` and others are filled in per order; **Preview** and **Send a sample to me** let you check them first). Replies go to the Contact email. The order page shows whether each email went out and can resend it.

## Deploy (VPS recommended, e.g. DigitalOcean/Linode/AWS Lightsail, Ubuntu)
SQLite and uploaded images need a persistent disk, so use a VPS (not serverless hosting).

```sh
# on the server
sudo apt install -y nginx && curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash - && sudo apt install -y nodejs
git clone <repo> /srv/tuutoo && cd /srv/tuutoo/store && npm ci --omit=dev
cp .env.example .env && nano .env          # production values
npm run create-admin -- owner
sudo npm i -g pm2 && pm2 start server.js --name tuutoo && pm2 save && pm2 startup
```

nginx (with HTTPS from `sudo certbot --nginx`):

```nginx
server {
  server_name www.example.lk example.lk;
  client_max_body_size 80m;           # bulk image uploads
  location / { proxy_pass http://127.0.0.1:3000; proxy_set_header Host $host;
               proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme; }
}
```

**Backups:** copy `store/data/` (database + images + invoices) off the server every day, for example with a cron job using `sqlite3 data/store.db ".backup ..."` plus `rsync data/uploads`.

## Security summary
- Prices, stock and totals are always recalculated on the server; the browser only sends product IDs, sizes and quantities.
- An order is marked **paid** only by a gateway callback with a valid signature **and** a matching amount and currency. Admins can't set "paid" by hand. Callbacks are idempotent, so stock is deducted once.
- Card details only go to PayHere/Koko hosted pages, and gateway secrets stay on the server.
- Admin: scrypt password hashes, HttpOnly + SameSite=Strict + `__Host-` cookie, CSRF token, 8-hour sessions, rate limiting and lockout after 5 failed logins.
- Strict Content-Security-Policy (no inline scripts), HSTS in production, `frame-ancestors 'none'`, nosniff, cross-origin POST blocking.
- Uploads: magic-byte check and re-encoding through sharp, which removes EXIF/GPS metadata. Random file names.
- Customer order pages need a secret access token in the link.
- CSV export guards against spreadsheet formula injection.

Before launch: put real contact details in Admin → Settings (they appear in the policies), review the policy texts with the business owner, and run a sandbox payment end to end on the live domain.
