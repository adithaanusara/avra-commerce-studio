// Integration tests: run with `npm test`. Uses a temporary data directory and
// fake gateway credentials; no network calls are made to PayHere/Koko/WhatsApp.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-store-'));
const { publicKey: kokoPub, privateKey: kokoPriv } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const { publicKey: merchPub, privateKey: merchPriv } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  DATA_DIR: tmp, NODE_ENV: 'test', BASE_URL: 'http://localhost', GROQ_API_KEY: '', CHAT_PROVIDER: '',
  PAYHERE_MERCHANT_ID: '1211149', PAYHERE_MERCHANT_SECRET: 'test-secret-xyz', PAYHERE_SANDBOX: 'true',
  KOKO_MERCHANT_ID: 'kmid', KOKO_API_KEY: 'kkey', KOKO_SANDBOX: 'true',
  KOKO_PRIVATE_KEY: merchPriv.export({ type: 'pkcs8', format: 'pem' }),
  KOKO_PUBLIC_KEY: kokoPub.export({ type: 'spki', format: 'pem' }),
});

const { default: app } = await import('../server.js');
const { db } = await import('../lib/db.js');
const { hashPassword } = await import('../lib/auth.js');
const payhere = await import('../lib/payhere.js');
const { parseCsv, csvCell } = await import('../lib/csv.js');

let server, base;
before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
  db.prepare("INSERT INTO categories (name, slug) VALUES ('Dresses','dresses')").run();
  db.prepare(`INSERT INTO products (sku, slug, name, category_id, price, sizes, stock, images) VALUES ('T1','test-dress','Test Dress',1,500000,'["S","M"]',3,'[]')`).run();
  db.prepare(`INSERT INTO products (sku, slug, name, price, sizes, stock, images, active) VALUES ('T2','hidden','Hidden',100000,'["M"]',5,'[]',0)`).run();
  db.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)').run('owner', hashPassword('correct-horse-42-battery'));
});
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const req = (p, opts = {}) => fetch(base + p, { redirect: 'manual', ...opts, headers: { ...(opts.json ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) }, body: opts.json ? JSON.stringify(opts.json) : opts.body });
const customer = { firstName: 'Nimali', lastName: 'Perera', email: 'n@example.com', phone: '0771234567', address: '12 Galle Rd', city: 'Colombo', district: 'Colombo' };

test('lists only active products', async () => {
  const r = await (await req('/api/products')).json();
  assert.equal(r.total, 1);
  assert.equal(r.products[0].slug, 'test-dress');
  assert.equal((await req('/api/products/hidden')).status, 404);
});

test('security headers are present', async () => {
  const r = await req('/');
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('PayHere checkout hash matches documented formula', () => {
  const h = payhere.checkoutHash({ merchantId: '1211149', orderId: 'ItemNo12345', amount: '1000.00', currency: 'LKR', secret: 'secret' });
  const expected = crypto.createHash('md5').update('1211149ItemNo123451000.00LKR' + crypto.createHash('md5').update('secret').digest('hex').toUpperCase()).digest('hex').toUpperCase();
  assert.equal(h, expected);
});

test('order uses server prices, rejects bad input', async () => {
  let r = await req('/api/orders', { method: 'POST', json: { customer: { ...customer, phone: '123' }, paymentMethod: 'payhere', items: [{ productId: 1, size: 'S', qty: 1 }] } });
  assert.equal(r.status, 400);
  r = await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'payhere', items: [{ productId: 1, size: 'XL', qty: 1 }] } });
  assert.equal(r.status, 400, 'unknown size rejected');
  r = await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'payhere', items: [{ productId: 1, size: 'S', qty: 9 }] } });
  assert.equal(r.status, 400, 'over-stock rejected');
  r = await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'payhere', items: [{ productId: 2, size: 'M', qty: 1 }] } });
  assert.equal(r.status, 400, 'inactive product rejected');
  r = await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'cash', items: [{ productId: 1, size: 'S', qty: 1 }] } });
  assert.equal(r.status, 400, 'unknown payment method rejected');
  r = await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'payhere', items: [{ productId: 1, size: 'S', qty: 1, price: 1 }] } });
  assert.equal(r.status, 201);
  const o = await r.json();
  assert.equal(o.payment.fields.amount, '5400.00', 'Rs 5000 + Rs 400 delivery, client price ignored');
});

test('delivery fee by district: admin sets it, checkout charges the chosen district, free delivery still wins', async () => {
  const { login } = await import('../lib/auth.js');
  const { saveSettings } = await import('../lib/db.js');
  const { token, csrf } = login('owner', 'correct-horse-42-battery');
  const h = { cookie: `tt_admin=${token}`, 'x-csrf-token': csrf };
  const put = (b) => req('/api/admin/settings', { method: 'PUT', headers: h, json: b });
  assert.equal((await req('/api/admin/settings', { method: 'PUT', json: { districtFees: { Colombo: 300 } } })).status, 401, 'admin only');
  assert.equal((await put({ districtFees: { Atlantis: 300 } })).status, 400, 'unknown district rejected');
  assert.equal((await put({ districtFees: { Colombo: -5 } })).status, 400, 'negative fee rejected');
  assert.equal((await put({ districtFees: { Colombo: 'abc' } })).status, 400, 'non-number rejected');
  assert.equal((await put({ shippingFee: 400, freeShippingOver: 10000, districtFees: { Colombo: 300, Jaffna: 650, Kandy: '' } })).status, 200);
  const cfg = await (await req('/api/config')).json();
  assert.deepEqual(cfg.districtFees, { Colombo: 300, Jaffna: 650 }, 'empty = standard fee, not stored');
  // Orders are made directly (checkout over HTTP is rate limited per network and other tests need it).
  const { deliveryFee, createOrder } = await import('../lib/orders.js');
  const o = createOrder({ customer: { ...customer, district: 'Colombo' }, paymentMethod: 'payhere', items: [{ productId: 1, size: 'S', qty: 1 }] }, ['payhere']);
  assert.deepEqual([o.subtotal, o.shipping, o.total], [500000, 30000, 530000], 'the order charges the chosen district\'s fee');
  db.prepare('DELETE FROM orders WHERE id = ?').run(o.id);
  assert.equal(deliveryFee('Jaffna', 500000), 65000, 'Jaffna pays its own fee');
  assert.equal(deliveryFee('Kandy', 500000), 40000, 'a district without its own fee pays the standard fee');
  assert.equal(deliveryFee('', 500000), 40000, 'no district: standard fee');
  assert.equal(deliveryFee('Jaffna', 1000000), 0, 'free delivery over the amount, whatever the district');
  const html = await (await req('/shipping-returns')).text();
  assert.match(html, /300 – 650 \(depending on your district\)/, 'delivery policy shows the range');
  saveSettings({ districtFees: {} });
});

test('colour variants: public colours, order needs a valid colour', async () => {
  const images = [
    { src: '/uploads/r1.webp', thumb: '/uploads/r1-t.webp', color: 'Red' },
    { src: '/uploads/n1.webp', thumb: '/uploads/n1-t.webp', color: 'Navy' },
    { src: '/uploads/s1.webp', thumb: '/uploads/s1-t.webp' },
  ];
  db.prepare(`INSERT INTO products (sku, slug, name, price, sizes, stock, images) VALUES ('T3','two-colour','Two Colour Tee',250000,'["M"]',5,?)`).run(JSON.stringify(images));
  const { product } = await (await req('/api/products/two-colour')).json();
  assert.deepEqual(product.colors, [{ name: 'Red', thumb: '/uploads/r1-t.webp' }, { name: 'Navy', thumb: '/uploads/n1-t.webp' }]);
  const id = product.id;
  let r = await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'payhere', items: [{ productId: id, size: 'M', qty: 1 }] } });
  assert.equal(r.status, 400, 'missing colour rejected');
  r = await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'payhere', items: [{ productId: id, size: 'M', qty: 1, color: 'Green' }] } });
  assert.equal(r.status, 400, 'unknown colour rejected');
  r = await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'payhere', items: [{ productId: id, size: 'M', qty: 1, color: 'Navy' }] } });
  assert.equal(r.status, 201);
  const item = JSON.parse(db.prepare('SELECT items FROM orders WHERE order_no = ?').get((await r.json()).orderNo).items)[0];
  assert.equal(item.color, 'Navy');
  assert.equal(item.image, '/uploads/n1-t.webp', 'line image matches the chosen colour');
});

test('cross-site POST is blocked', async () => {
  const r = await req('/api/orders', { method: 'POST', headers: { Origin: 'https://evil.example' }, json: { customer } });
  assert.equal(r.status, 403);
});

test('custom size measurements are validated', async () => {
  let r = await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'payhere', items: [{ productId: 1, qty: 1, custom: { source: '3d-avatar', measurements: { bust: 500, waist: 70, hips: 95 } } }] } });
  assert.equal(r.status, 400);
  r = await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'payhere', items: [{ productId: 1, qty: 1, custom: { source: '3d-avatar', measurements: { bust: 88, waist: 70, hips: 95, evil: '<script>' } } }] } });
  assert.equal(r.status, 201);
  const { orderNo } = await r.json();
  const row = db.prepare('SELECT items FROM orders WHERE order_no = ?').get(orderNo);
  const item = JSON.parse(row.items)[0];
  assert.equal(item.size, 'Custom');
  assert.deepEqual(item.custom.measurements, { bust: 88, waist: 70, hips: 95 });
});

test('PayHere notify: forged rejected, valid marks paid once', async () => {
  const r = await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'payhere', items: [{ productId: 1, size: 'M', qty: 2 }] } });
  const { orderNo, token } = await r.json();
  const stockBefore = db.prepare('SELECT stock FROM products WHERE id = 1').get().stock;
  const form = (o) => new URLSearchParams(o).toString();
  const sig = (amount, status) => payhere.notifySignature({ merchantId: '1211149', orderId: orderNo, amount, currency: 'LKR', statusCode: status, secret: 'test-secret-xyz' });
  const post = (o) => req('/api/payments/payhere/notify', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form(o) });

  let res = await post({ merchant_id: '1211149', order_id: orderNo, payhere_amount: '10000.00', payhere_currency: 'LKR', status_code: '2', md5sig: 'BAD' });
  assert.equal(res.status, 400);
  // Valid signature but wrong amount (attacker paid less)
  res = await post({ merchant_id: '1211149', order_id: orderNo, payhere_amount: '1.00', payhere_currency: 'LKR', status_code: '2', md5sig: sig('1.00', '2') });
  assert.equal(res.status, 400);
  let st = await (await req(`/api/orders/${orderNo}?t=${token}`)).json();
  assert.equal(st.paymentStatus, 'pending');

  const good = { merchant_id: '1211149', order_id: orderNo, payment_id: '320025', payhere_amount: '10000.00', payhere_currency: 'LKR', status_code: '2', md5sig: sig('10000.00', '2') };
  assert.equal((await post(good)).status, 200);
  assert.equal((await post(good)).status, 200);
  st = await (await req(`/api/orders/${orderNo}?t=${token}`)).json();
  assert.equal(st.paymentStatus, 'paid');
  assert.equal(st.status, 'paid');
  assert.equal(db.prepare('SELECT stock FROM products WHERE id = 1').get().stock, stockBefore - 2, 'stock decremented exactly once');
  assert.equal((await req(`/api/orders/${orderNo}?t=wrong`)).status, 404, 'order requires access token');
  // Track-my-order lookup needs the matching email
  assert.equal((await req('/api/orders/lookup', { method: 'POST', json: { orderNo, email: 'other@example.com' } })).status, 404);
  const look = await req('/api/orders/lookup', { method: 'POST', json: { orderNo: orderNo.toLowerCase(), email: 'N@Example.com' } });
  assert.equal(look.status, 200);
  assert.equal((await look.json()).token, token);
});

test('Koko callback signature verification', async () => {
  const r = await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'koko', items: [{ productId: 1, size: 'S', qty: 1 }] } });
  const { orderNo, token, payment } = await r.json();
  assert.match(payment.action, /devapi\.paykoko\.com/);
  assert.ok(crypto.verify('sha256', Buffer.from(payment.fields.dataString), merchPub, Buffer.from(payment.fields.signature, 'base64')), 'request signed with merchant key');
  const post = (o) => req('/api/payments/koko/notify', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
  const signature = (s) => crypto.sign('sha256', Buffer.from(s), kokoPriv).toString('base64');
  assert.equal((await post({ orderId: orderNo, trnId: 'K1', status: 'SUCCESS', signature: signature(orderNo + 'K1FAILED') })).status, 400);
  assert.equal((await post({ orderId: orderNo, trnId: 'K1', status: 'SUCCESS', signature: signature(orderNo + 'K1SUCCESS') })).status, 200);
  const st = await (await req(`/api/orders/${orderNo}?t=${token}`)).json();
  assert.equal(st.paymentStatus, 'paid');
});

test('admin: auth, CSRF and brute-force lockout', async () => {
  assert.equal((await req('/api/admin/stats')).status, 401);
  let r = await req('/api/admin/login', { method: 'POST', json: { username: 'owner', password: 'wrong' } });
  assert.equal(r.status, 401);
  r = await req('/api/admin/login', { method: 'POST', json: { username: 'owner', password: 'correct-horse-42-battery' } });
  assert.equal(r.status, 200);
  const { csrf } = await r.json();
  const cookie = r.headers.get('set-cookie').split(';')[0];
  assert.match(r.headers.get('set-cookie'), /HttpOnly/i);
  assert.match(r.headers.get('set-cookie'), /SameSite=Strict/i);
  assert.equal((await req('/api/admin/stats', { headers: { cookie } })).status, 200);
  assert.equal((await req('/api/admin/categories', { method: 'POST', headers: { cookie }, json: { name: 'Tops' } })).status, 403, 'missing CSRF token');
  assert.equal((await req('/api/admin/categories', { method: 'POST', headers: { cookie, 'x-csrf-token': csrf }, json: { name: 'Tops' } })).status, 201);
  // Admin cannot mark an unpaid order as paid
  const o = db.prepare("SELECT order_no FROM orders WHERE payment_status = 'pending' LIMIT 1").get();
  assert.equal((await req(`/api/admin/orders/${o.order_no}`, { method: 'PATCH', headers: { cookie, 'x-csrf-token': csrf }, json: { status: 'paid' } })).status, 400);
  // PDF renders
  const pdf = await req(`/api/admin/orders/${o.order_no}/pdf`, { headers: { cookie } });
  assert.equal(pdf.status, 200);
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  assert.match(pdf.headers.get('content-disposition'), /^inline;/);
  const dl = await req(`/api/admin/orders/${o.order_no}/pdf?download=1`, { headers: { cookie } });
  assert.match(dl.headers.get('content-disposition'), new RegExp(`^attachment; filename="Order-${o.order_no}\\.pdf"`));
  assert.equal(dl.headers.get('cache-control'), 'private, no-store');
  assert.equal((await req(`/api/admin/orders/${o.order_no}/pdf?download=1`)).status, 401);
  // lockout after 5 failures
  db.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)').run('victim', hashPassword('another-pass-123456'));
  for (let i = 0; i < 5; i++) await req('/api/admin/login', { method: 'POST', json: { username: 'victim', password: 'x' } });
  r = await req('/api/admin/login', { method: 'POST', json: { username: 'victim', password: 'another-pass-123456' } });
  assert.equal(r.status, 429);
});

test('product page injects escaped SEO meta', async () => {
  db.prepare(`UPDATE products SET name = ? WHERE id = 1`).run('Dress "<script>alert(1)</script>"');
  const html = await (await req('/product/test-dress')).text();
  assert.ok(!html.includes('<script>alert(1)'));
  assert.match(html, /application\/ld\+json/);
});

test('CSV parse + formula-injection-safe export', () => {
  const rows = parseCsv('﻿sku,name,sizes\r\nA1,"Rose, ""Wrap"" Dress",S|M\n');
  assert.deepEqual(rows, [{ sku: 'A1', name: 'Rose, "Wrap" Dress', sizes: 'S|M' }]);
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
});

test('lookbook: admin looks show in-stock items, sale price only on reduced ones', async () => {
  const { saveSettings } = await import('../lib/db.js');
  const ins = db.prepare(`INSERT INTO products (sku, slug, name, price, compare_price, sizes, stock, images, active) VALUES (?, ?, ?, ?, ?, '["M"]', ?, '[{"src":"/uploads/x.webp","thumb":"/uploads/x-t.webp"}]', ?)`);
  const sale = ins.run('L1', 'sale-a', 'Sale A', 300000, 400000, 4, 1).lastInsertRowid;
  const full = ins.run('L2', 'full-b', 'Full Price B', 300000, null, 4, 1).lastInsertRowid;
  const gone = ins.run('L3', 'sold-c', 'Sold Out C', 300000, 400000, 0, 1).lastInsertRowid;
  let { looks } = await (await req('/api/looks')).json();
  const names = looks.flatMap((l) => l.products.map((p) => p.name));
  assert.deepEqual(names, ['Sale A'], 'auto looks: sale + in stock only');
  saveSettings({ looks: [
    { title: 'Mixed', image: null, productIds: [Number(sale), Number(full), Number(gone)] },
    { title: 'Empty', image: null, productIds: [Number(full)] },
    { title: 'Worn piece sold out', image: null, productIds: [Number(gone), Number(sale)] },
    { title: 'Worn piece full price', image: null, productIds: [Number(full), Number(sale)] },
  ] });
  ({ looks } = await (await req('/api/looks')).json());
  assert.deepEqual(looks.map((l) => l.title), ['Mixed', 'Empty', 'Worn piece full price'], 'a look is hidden only when the piece she wears (first item) is sold out');
  assert.deepEqual(looks[0].products.map((p) => p.name), ['Sale A', 'Full Price B'], 'sold-out items are dropped; full-price items stay');
  assert.equal(looks[0].products[1].comparePrice, null, 'a full-price item carries no sale price');
  assert.equal((await (await req('/api/looks')).json()).sale, true);
  saveSettings({ looks: [{ title: 'Full', image: null, productIds: [Number(full)] }] });
  const fullOnly = await (await req('/api/looks')).json();
  assert.equal(fullOnly.looks.length, 1, 'looks still show when nothing is reduced');
  assert.equal(fullOnly.sale, false, 'sale flag is off when nothing shown is reduced');
  saveSettings({ looks: [{ title: 'Mixed', image: null, productIds: [Number(sale), Number(full), Number(gone)] }] });
  ({ looks } = await (await req('/api/looks')).json());
  assert.equal(looks[0].image.src, '/uploads/x.webp', 'falls back to the first item photo');
  assert.equal(looks[0].image.cutout, false);
  saveSettings({ looks: [{ title: 'Cut', image: { src: '/uploads/m.webp', width: 600, height: 1500 }, productIds: [Number(sale)] }], cutouts: { [Number(sale)]: { src: '/uploads/g.webp', width: 400, height: 800 } } });
  ({ looks } = await (await req('/api/looks')).json());
  assert.equal(looks[0].image.cutout, true, 'admin model cut-out is used');
  assert.equal(looks[0].products[0].cutout.src, '/uploads/g.webp', 'garment cut-out is attached');
  saveSettings({ looks: [], cutouts: {} });
});

test('cut-out models: admin only, allow-listed names, admin pages may run WebAssembly', async () => {
  assert.equal((await req('/api/admin/cutout-models/silueta.onnx')).status, 401, 'signed-out visitors get nothing');
  const r = await req('/api/admin/login', { method: 'POST', json: { username: 'owner', password: 'correct-horse-42-battery' } });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await req('/api/admin/cutout-models/..%2Fstore.db', { headers: { cookie } })).status, 404, 'no path tricks');
  assert.equal((await req('/api/admin/cutout-models/other.onnx', { headers: { cookie } })).status, 404, 'only the two known models');
  const admin = await req('/admin/');
  assert.match(admin.headers.get('content-security-policy'), /script-src 'self' 'wasm-unsafe-eval'/);
  const store = await req('/');
  assert.doesNotMatch(store.headers.get('content-security-policy'), /wasm-unsafe-eval/, 'storefront CSP stays strict');
  assert.equal((await req('/vendor/ort/ort.webgpu.min.mjs')).status, 200);
  assert.equal((await req('/vendor/ort/package.json')).status, 404, 'only the runtime files are exposed');
});

test('admin links must stay on this site (no //other.site redirects)', async () => {
  const r = await req('/api/admin/login', { method: 'POST', json: { username: 'owner', password: 'correct-horse-42-battery' } });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const { csrf } = await r.json();
  const put = (heroLink) => req('/api/admin/settings', { method: 'PUT', headers: { cookie, 'x-csrf-token': csrf }, json: { heroLink } });
  assert.equal((await put('//evil.example')).status, 400);
  assert.equal((await put('/\\evil.example')).status, 400);
  assert.equal((await put('https://evil.example')).status, 400);
  assert.equal((await put('/shop?sale=1')).status, 200);
});

test('customer accounts: sign up, sign in, CSRF, orders saved to the account, guest orders claimed', async () => {
  const pid = Number(db.prepare(`INSERT INTO products (sku, slug, name, price, sizes, stock, images) VALUES ('ACC1','acc-dress','Account Dress',300000,'["S","M"]',10,'[]')`).run().lastInsertRowid);
  const cookieOf = (r) => r.headers.get('set-cookie').split(';')[0];
  // weak password and bad email rejected
  assert.equal((await req('/api/account/register', { method: 'POST', json: { email: 'a@b.co', password: 'short1' } })).status, 400);
  assert.equal((await req('/api/account/register', { method: 'POST', json: { email: 'not-an-email', password: 'goodpass123' } })).status, 400);
  let r = await req('/api/account/register', { method: 'POST', json: { email: 'Shopper@Example.com', password: 'goodpass123', name: 'Shopper' } });
  assert.equal(r.status, 201);
  let cookie = cookieOf(r); let { csrf } = await r.json();
  assert.match(r.headers.get('set-cookie'), /HttpOnly/i);
  assert.equal((await req('/api/account/register', { method: 'POST', json: { email: 'shopper@example.com', password: 'goodpass123' } })).status, 409);
  const me = await (await req('/api/account/me', { headers: { cookie } })).json();
  assert.equal(me.customer.email, 'shopper@example.com');
  // order placed while signed in is saved to the account
  r = await req('/api/orders', { method: 'POST', headers: { cookie }, json: { customer, paymentMethod: 'payhere', items: [{ productId: pid, size: 'S', qty: 1 }] } });
  assert.equal(r.status, 201, await r.clone().text());
  const mine = await (await req('/api/account/orders', { headers: { cookie } })).json();
  assert.equal(mine.orders.length, 1);
  // a guest order can only be added with its number + checkout email, and needs the CSRF header
  const guest = await (await req('/api/orders', { method: 'POST', json: { customer, paymentMethod: 'payhere', items: [{ productId: pid, size: 'M', qty: 1 }] } })).json();
  assert.equal((await req('/api/account/orders/claim', { method: 'POST', headers: { cookie }, json: { orderNo: guest.orderNo, email: customer.email } })).status, 403);
  assert.equal((await req('/api/account/orders/claim', { method: 'POST', headers: { cookie, 'x-csrf-token': csrf }, json: { orderNo: guest.orderNo, email: 'wrong@example.com' } })).status, 404);
  assert.equal((await req('/api/account/orders/claim', { method: 'POST', headers: { cookie, 'x-csrf-token': csrf }, json: { orderNo: guest.orderNo, email: customer.email } })).status, 200);
  assert.equal((await (await req('/api/account/orders', { headers: { cookie } })).json()).orders.length, 2);
  // signed out: no orders; wrong password rejected; right password signs in
  assert.equal((await req('/api/account/orders')).status, 401);
  assert.equal((await req('/api/account/login', { method: 'POST', json: { email: 'shopper@example.com', password: 'wrongpass99' } })).status, 401);
  r = await req('/api/account/login', { method: 'POST', json: { email: 'shopper@example.com', password: 'goodpass123', remember: true } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /Max-Age=/i);
  // admin reset link: old sessions end, new password works
  assert.equal((await req('/api/admin/customers/reset-link', { method: 'POST', json: { email: 'shopper@example.com' } })).status, 401);
  const { createResetLink } = await import('../lib/customers.js');
  const link = createResetLink('shopper@example.com');
  const token = new URL(link).searchParams.get('reset');
  assert.equal((await req('/api/account/reset', { method: 'POST', json: { token, password: 'newpass4567' } })).status, 200);
  assert.equal((await req('/api/account/orders', { headers: { cookie } })).status, 401);
  assert.equal((await req('/api/account/reset', { method: 'POST', json: { token, password: 'again12345' } })).status, 400);
  assert.equal((await req('/api/account/login', { method: 'POST', json: { email: 'shopper@example.com', password: 'newpass4567' } })).status, 200);
});

test('policies: admin text is rendered safely and only admins can change it', async () => {
  const { renderPolicy } = await import('../lib/policies.js');
  const s = { contactPhone: '+94 77 000 0000', contactEmail: '', legalName: '', businessReg: '', exchangeDays: 7, shippingFee: 400, freeShippingOver: 10000, address: 'Colombo' };
  const html = renderPolicy([
    '## Hi <script>alert(1)</script>',
    '- **bold** <img src=x onerror=alert(1)>',
    '- [ok](/refund-policy) [bad](javascript:alert(1)) [ext](//evil.example) [bs](/\\evil.example) [web](https://example.com)',
    '',
    'Call {phone} · {email} · fee Rs. {freeShippingOver} · {unknown} $& $1',
    'Operated by {legalName}',
  ].join('\n'), s);
  assert.doesNotMatch(html, /<script|<img|href="javascript|href="\/\/|href="\/\\/i);
  assert.equal((html.match(/<a /g) || []).length, 2, "only the safe links become links");
  assert.match(html, /<h2>Hi &lt;script&gt;/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<a href="\/refund-policy">ok<\/a>/);
  assert.match(html, /<a href="https:\/\/example.com" target="_blank" rel="noopener noreferrer">web<\/a>/);
  assert.match(html, /Call \+94 77 000 0000 · — · fee Rs. 10,000 · \{unknown\} \$&amp; \$1/);
  assert.doesNotMatch(html, /Operated by/, 'line with an empty legal name is hidden');

  // public page shows the default text with today's settings
  let page = await (await req('/terms')).text();
  assert.match(page, /1\. Orders/);
  assert.match(page, /Last updated: 23 December 2026/);
  assert.doesNotMatch(page, /<!--policy/);

  // not signed in: cannot read or change
  assert.equal((await req('/api/admin/policies')).status, 401);
  assert.equal((await req('/api/admin/policies/terms', { method: 'PUT', json: { text: 'x' } })).status, 401);

  // sign in directly (the login endpoint's rate limit is already used up by the tests above)
  const { login } = await import('../lib/auth.js');
  const { token, csrf } = login('owner', 'correct-horse-42-battery');
  const cookie = `tt_admin=${token}`;
  const h = { cookie, 'x-csrf-token': csrf };
  assert.equal((await req('/api/admin/policies/terms', { method: 'PUT', headers: { cookie }, json: { text: 'x' } })).status, 403, 'missing CSRF token');
  assert.equal((await req('/api/admin/policies/nope', { method: 'PUT', headers: h, json: { text: 'x' } })).status, 404);
  assert.equal((await req('/api/admin/policies/__proto__', { method: 'PUT', headers: h, json: { text: 'x' } })).status, 404);
  assert.equal((await req('/api/admin/policies/terms', { method: 'PUT', headers: h, json: { text: '   ' } })).status, 400);
  assert.equal((await req('/api/admin/policies/terms', { method: 'PUT', headers: h, json: { text: 'a'.repeat(40001) } })).status, 400);
  assert.equal((await req('/api/admin/policies/terms', { method: 'PUT', headers: h, json: { text: '## New terms\nHello <b>there</b> $&' } })).status, 200);
  page = await (await req('/terms')).text();
  assert.match(page, /<h2>New terms<\/h2>\n<p>Hello &lt;b&gt;there&lt;\/b&gt; \$&amp;<\/p>/);
  assert.doesNotMatch(page, /1\. Orders/);
  const list = await (await req('/api/admin/policies', { headers: { cookie } })).json();
  assert.equal(list.policies.find((p) => p.key === 'terms').isDefault, false);
  // reset brings back the original
  assert.equal((await req('/api/admin/policies/terms', { method: 'DELETE', headers: h })).status, 200);
  assert.match(await (await req('/terms')).text(), /1\. Orders/);
});

test('sale tool: % discount from the original price, remove restores it, admin only', async () => {
  const { login } = await import('../lib/auth.js');
  const { token, csrf } = login('owner', 'correct-horse-42-battery');
  const h = { cookie: `tt_admin=${token}`, 'x-csrf-token': csrf };
  const row = () => ({ ...db.prepare("SELECT price, compare_price FROM products WHERE sku = 'T1'").get() });
  const id = db.prepare("SELECT id FROM products WHERE sku = 'T1'").get().id;
  db.prepare('UPDATE products SET price = 495000, compare_price = NULL WHERE id = ?').run(id);
  assert.equal((await req('/api/admin/sale/apply', { method: 'POST', json: { ids: [id], percent: 20 } })).status, 401);
  assert.equal((await req('/api/admin/sale/apply', { method: 'POST', headers: { cookie: h.cookie }, json: { ids: [id], percent: 20 } })).status, 403, 'missing CSRF token');
  assert.equal((await req('/api/admin/sale/apply', { method: 'POST', headers: h, json: { ids: [id], percent: 95 } })).status, 400);
  assert.equal((await req('/api/admin/sale/apply', { method: 'POST', headers: h, json: { ids: [], percent: 20 } })).status, 400);
  let r = await (await req('/api/admin/sale/apply', { method: 'POST', headers: h, json: { ids: [id], percent: 20, roundTo: 10 } })).json();
  assert.equal(r.changed, 1);
  assert.deepEqual(row(), { price: 396000, compare_price: 495000 }); // 4950 * 0.8 = 3960
  // a new % is worked out from the original price, not stacked on the sale price
  await req('/api/admin/sale/apply', { method: 'POST', headers: h, json: { ids: [id], percent: 30, roundTo: 100 } });
  assert.deepEqual(row(), { price: 350000, compare_price: 495000 }); // 4950 * 0.7 = 3465 -> 3500
  const listed = await (await req('/api/products?sale=1')).json();
  assert.ok(listed.products.some((p) => p.id === id), 'shows in the public sale list');
  r = await (await req('/api/admin/sale/remove', { method: 'POST', headers: h, json: { ids: [id] } })).json();
  assert.equal(r.changed, 1);
  assert.deepEqual(row(), { price: 495000, compare_price: null });
});

test('homepage hero: image + video slides, file checks, order, home page swaps out the built-in video', async () => {
  const { login } = await import('../lib/auth.js');
  const { default: sharp } = await import('sharp');
  const { token, csrf } = login('owner', 'correct-horse-42-battery');
  const h = { cookie: `tt_admin=${token}`, 'x-csrf-token': csrf };
  const box = (type, body) => { const b = Buffer.alloc(8 + body.length); b.writeUInt32BE(8 + body.length); b.write(type, 4, 'latin1'); body.copy(b, 8); return b; };
  // Minimal MP4: ftyp + a sample description naming the codec (all the server reads).
  const mp4 = (codec, brand = 'isom') => Buffer.concat([box('ftyp', Buffer.from(`${brand}\0\0\0\0isomavc1`, 'latin1')), box('stsd', Buffer.concat([Buffer.alloc(8), box(codec, Buffer.alloc(32))])), box('mdat', Buffer.alloc(256))]);
  const png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#a33' } }).png().toBuffer();
  const poster = await sharp({ create: { width: 640, height: 360, channels: 3, background: '#333' } }).jpeg().toBuffer();
  const send = (pathName, fields, files, headers = h) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    for (const [k, [buf, name]] of Object.entries(files)) fd.append(k, new Blob([buf]), name);
    return req(`/api/admin${pathName}`, { method: 'POST', headers, body: fd });
  };

  assert.equal((await req('/api/admin/hero')).status, 401);
  assert.equal((await send('/hero/slides', { type: 'image' }, { media: [png, 'a.png'] }, { cookie: h.cookie })).status, 403, 'missing CSRF token');
  // slides mode needs a slide first
  assert.equal((await req('/api/admin/hero/mode', { method: 'PUT', headers: h, json: { mode: 'slides' } })).status, 400);

  let r = await send('/hero/slides', { type: 'image', title: 'New <b>season</b>', link: '/shop' }, { media: [png, 'a.png'] });
  assert.equal(r.status, 200);
  let st = await r.json();
  assert.equal(st.slides.length, 1);
  const img = st.slides[0];
  assert.match(img.desktop.src, /^\/uploads\/[\w-]+\.webp$/);

  // video checks: HEVC, MKV, fake files and outside links are refused
  for (const [buf, re] of [[mp4('hvc1'), /HEVC/], [Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from('....matroska........')]), /MKV/], [Buffer.from('<html>not a video</html>'), /MP4/]]) {
    r = await send('/hero/slides', { type: 'video' }, { media: [buf, 'x.mp4'] });
    assert.equal(r.status, 400); assert.match((await r.json()).error, re);
  }
  r = await send('/hero/slides', { type: 'video', link: '//evil.example' }, { media: [mp4('avc1'), 'v.mp4'] });
  assert.equal(r.status, 400);
  r = await send('/hero/slides', { type: 'video', mediaWidth: '1920', mediaHeight: '1080' }, { media: [mp4('avc1'), 'v.mp4'], poster: [poster, 'cover.jpg'], mobileMedia: [mp4('avc1'), 'p.mp4'] });
  assert.equal(r.status, 200);
  st = await r.json();
  const vid = st.slides[1];
  assert.equal(vid.type, 'video');
  assert.match(vid.desktop.src, /\.mp4$/); assert.match(vid.desktop.poster, /\.webp$/); assert.equal(vid.desktop.width, 1920);
  assert.ok(vid.mobile?.src);
  const v = await req(vid.desktop.src, { headers: { range: 'bytes=0-15' } });
  assert.equal(v.status, 206, 'videos stream in parts');
  assert.equal(v.headers.get('content-type'), 'video/mp4');

  // reorder, then show the slides on the home page
  assert.equal((await req('/api/admin/hero/order', { method: 'PUT', headers: h, json: { ids: [img.id] } })).status, 400);
  st = await (await req('/api/admin/hero/order', { method: 'PUT', headers: h, json: { ids: [vid.id, img.id] } })).json();
  assert.deepEqual(st.slides.map((x) => x.id), [vid.id, img.id]);
  assert.equal((await req('/api/admin/hero/mode', { method: 'PUT', headers: h, json: { mode: 'slides' } })).status, 200);
  const cfg = await (await req('/api/config')).json();
  assert.equal(cfg.hero.length, 2);
  assert.equal(cfg.hero[1].title, 'New <b>season</b>', 'sent as data; the page escapes it');
  assert.equal(cfg.hero[0].id, undefined);
  let home = await (await req('/')).text();
  assert.doesNotMatch(home, /hero-video"|\/media\/hero-1080/);
  assert.match(home, /class="hero hero-video hero-custom" id="hero"/);
  assert.match(home, new RegExp(`rel="preload" as="image" href="${vid.desktop.poster}"`));

  // edit keeps files that weren't replaced; a new type needs a new file
  r = await send(`/hero/slides/${img.id}`, { type: 'video' }, {});
  assert.equal(r.status, 400);
  st = await (await send(`/hero/slides/${img.id}`, { type: 'image', title: 'Renamed' }, {})).json();
  assert.equal(st.slides[1].desktop.src, img.desktop.src);
  assert.equal(st.slides[1].title, 'Renamed');
  assert.equal((await send('/hero/slides/nope', { type: 'image' }, {})).status, 404);

  // removing a slide deletes its files; removing the last one brings the video back
  assert.equal((await req(`/api/admin/hero/slides/${vid.id}`, { method: 'DELETE', headers: h })).status, 200);
  await new Promise((res) => setTimeout(res, 50));
  assert.equal((await req(vid.desktop.src)).status, 404);
  st = await (await req(`/api/admin/hero/slides/${img.id}`, { method: 'DELETE', headers: h })).json();
  assert.equal(st.mode, 'video');
  home = await (await req('/')).text();
  assert.match(home, /<video id="hero-video"/);
});

test('women menu pictures: admin can change picture, label and link per slot, and reset', async () => {
  const { login } = await import('../lib/auth.js');
  const { default: sharp } = await import('sharp');
  const { token, csrf } = login('owner', 'correct-horse-42-battery');
  const h = { cookie: `tt_admin=${token}`, 'x-csrf-token': csrf };
  const jpg = await sharp({ create: { width: 900, height: 1125, channels: 3, background: '#468' } }).jpeg().toBuffer();
  const post = (slot, fields, file, headers = h) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    if (file) fd.append('image', new Blob([file]), 'a.jpg');
    return req(`/api/admin/settings/menu-tiles/${slot}`, { method: 'POST', headers, body: fd });
  };
  assert.equal((await post(0, { label: 'x' }, null, {})).status, 401);
  assert.equal((await post(0, { label: 'x' }, null, { cookie: h.cookie })).status, 403);
  assert.equal((await post(3, { label: 'x' })).status, 400);
  assert.equal((await post(0, { link: 'https://evil.example' })).status, 400);
  assert.equal((await post(0, {}, Buffer.from('<svg/>'))).status, 400);
  let s = await (await post(1, { label: 'Co-ord sets', link: '/shop?category=co-ord-sets' }, jpg)).json();
  assert.match(s.menuTiles[1].src, /^\/uploads\/[\w-]+\.webp$/);
  const meta = await sharp(Buffer.from(await (await req(s.menuTiles[1].src)).arrayBuffer())).metadata();
  assert.deepEqual([meta.width, meta.height], [900, 1125]);
  // label-only change keeps the picture
  const src = s.menuTiles[1].src;
  s = await (await post(1, { label: 'Sets' })).json();
  assert.equal(s.menuTiles[1].src, src);
  const cfg = await (await req('/api/config')).json();
  assert.equal(cfg.menuTiles[1].label, 'Sets'); assert.equal(cfg.menuTiles[0], null);
  s = await (await req('/api/admin/settings/menu-tiles/1', { method: 'DELETE', headers: h })).json();
  assert.equal(s.menuTiles[1], null);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await req(src)).status, 404, 'old picture deleted');
});

test('gift packs: admin builds a pack, customers pick sizes, order uses the pack price and stock', async () => {
  const { login } = await import('../lib/auth.js');
  const { default: sharp } = await import('sharp');
  const { token, csrf } = login('owner', 'correct-horse-42-battery');
  const h = { cookie: `tt_admin=${token}`, 'x-csrf-token': csrf };
  const jpg = await sharp({ create: { width: 800, height: 1000, channels: 3, background: '#c84' } }).jpeg().toBuffer();
  const a = Number(db.prepare(`INSERT INTO products (sku, slug, name, price, sizes, stock, images) VALUES ('G1','gp-dress','Gift Dress',400000,'["S","M"]',2,'[]')`).run().lastInsertRowid);
  const b = Number(db.prepare(`INSERT INTO products (sku, slug, name, price, sizes, stock, images) VALUES ('G2','gp-top','Gift Top',300000,'["M","L"]',5,?)`)
    .run(JSON.stringify([{ src: '/uploads/gr.webp', thumb: '/uploads/gr-t.webp', color: 'Red' }, { src: '/uploads/gb.webp', thumb: '/uploads/gb-t.webp', color: 'Blue' }])).lastInsertRowid);
  const save = (fields, files = {}, id = '', headers = h) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, typeof v === 'string' ? v : JSON.stringify(v));
    for (const [k, v] of Object.entries(files)) fd.append(k, new Blob([v]), `${k}.jpg`);
    return req(`/api/admin/gift-packs${id ? '/' + id : ''}`, { method: 'POST', headers, body: fd });
  };
  const items = [{ type: 'product', productId: a }, { type: 'product', productId: b }, { type: 'extra', name: 'Greeting card', file: 'x0' }];
  assert.equal((await save({ name: 'P', price: '1000', items }, { cover: jpg, x0: jpg }, '', {})).status, 401);
  assert.equal((await save({ name: 'P', price: '1000', items }, { cover: jpg, x0: jpg }, '', { cookie: h.cookie })).status, 403);
  assert.equal((await save({ name: 'P', price: '1000', items }, { x0: jpg })).status, 400, 'display photo required');
  assert.equal((await save({ name: 'P', price: '1000', items: [{ type: 'extra', name: 'Card', file: 'x0' }] }, { cover: jpg, x0: jpg })).status, 400, 'needs clothes');
  assert.equal((await save({ name: 'P', price: '1000', items: [items[0], { type: 'extra', name: 'Card', keep: '/uploads/someone-elses.webp' }] }, { cover: jpg })).status, 400, 'cannot borrow other photos');
  assert.equal((await save({ name: 'P', price: '1000', items }, { cover: jpg, x0: jpg, evil: jpg })).status, 400, 'unexpected file field');
  let r = await save({ name: 'Birthday Pack', description: 'A dress, a top and a card.', price: '6500', comparePrice: '7000', items }, { cover: jpg, x0: jpg });
  assert.equal(r.status, 201);
  const pack = await r.json();
  assert.equal(pack.price, 650000);
  assert.match(pack.cover.src, /^\/uploads\/[\w-]+\.webp$/);
  const card = pack.items[2].image.src;

  // Shop: list + one pack with the clothes' sizes and colours; no per-item prices.
  const list = (await (await req('/api/gift-packs')).json()).packs;
  assert.deepEqual(list.map((k) => k.slug), ['birthday-pack']);
  const { pack: pub } = await (await req('/api/gift-packs/birthday-pack')).json();
  assert.deepEqual(pub.items.map((i) => i.type), ['product', 'product', 'extra']);
  assert.deepEqual(pub.items[1].product.sizes, ['M', 'L']);
  assert.equal(pub.items[1].product.price, undefined, 'no per-item price');
  const page = await (await req('/gift-packs/birthday-pack')).text();
  assert.match(page, /<title>Birthday Pack — Gift pack/);

  // Wrong choices are refused by the order check itself (HTTP orders are rate-limited per network).
  const { createOrder, applyPayment } = await import('../lib/orders.js');
  const refused = (picks, qty = 1) => assert.throws(() => createOrder({ customer, paymentMethod: 'payhere', items: [{ packId: pack.id, qty, picks }] }, ['payhere']), (e) => e.status === 400);
  refused([{ productId: a, size: 'S' }]);                                                   // every item needs a size
  refused([{ productId: a, size: 'XL' }, { productId: b, size: 'M', color: 'Red' }]);       // unknown size
  refused([{ productId: a, size: 'S' }, { productId: b, size: 'M' }]);                      // colour needed
  refused([{ productId: b, size: 'M', color: 'Red' }, { productId: a, size: 'S' }]);        // items must match the pack
  refused([{ productId: a, size: 'S' }, { productId: b, size: 'M', color: 'Red' }], 3);     // stock: only 2 dresses
  const o = createOrder({ customer, paymentMethod: 'payhere', items: [{ packId: pack.id, qty: 1, picks: [{ productId: a, size: 'S' }, { productId: b, size: 'M', color: 'Red' }], price: 1 }] }, ['payhere']);
  assert.equal(o.total, 690000, 'pack price Rs 6500 + Rs 400 delivery; client price ignored');
  const placed = { orderNo: o.order_no, token: o.access_token };
  const line = o.items[0];
  assert.deepEqual(line.pack.items.map((x) => [x.name, x.size, x.color || null]), [['Gift Dress', 'S', null], ['Gift Top', 'M', 'Red']]);
  assert.deepEqual(line.pack.extras, ['Greeting card']);
  // Paid → each piece of clothing comes off stock.
  await applyPayment(placed.orderNo, 'paid', 'test');
  assert.equal(db.prepare('SELECT stock FROM products WHERE id = ?').get(a).stock, 1);
  assert.equal(db.prepare('SELECT stock FROM products WHERE id = ?').get(b).stock, 4);
  const pub2 = await (await req(`/api/orders/${placed.orderNo}?t=${placed.token}`)).json();
  assert.equal(pub2.items[0].pack.items[1].color, 'Red');

  // A sold-out piece hides the pack from the shop.
  db.prepare('UPDATE products SET stock = 0 WHERE id = ?').run(a);
  assert.equal((await (await req('/api/gift-packs')).json()).packs.length, 0);
  assert.equal((await req('/api/gift-packs/birthday-pack')).status, 404);
  refused([{ productId: a, size: 'S' }, { productId: b, size: 'M', color: 'Red' }]);
  db.prepare('UPDATE products SET stock = 2 WHERE id = ?').run(a);

  // Edit keeps the card photo; removing the card deletes its file; delete removes the cover.
  r = await save({ name: 'Birthday Pack', price: '6000', items: [items[0], items[1], { type: 'extra', name: 'Card', keep: card }] }, {}, pack.id);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).items[2].image.src, card);
  r = await save({ name: 'Birthday Pack', price: '6000', items: [items[0], items[1]] }, {}, pack.id);
  assert.equal(r.status, 200);
  await new Promise((res) => setTimeout(res, 50));
  assert.equal((await req(card)).status, 404, 'unused photo deleted');
  assert.equal((await req(`/api/admin/gift-packs/${pack.id}`, { method: 'DELETE', headers: h })).status, 200);
  await new Promise((res) => setTimeout(res, 50));
  assert.equal((await req(pack.cover.src)).status, 404);

  // Page text is edited in the admin and shown to customers.
  const put = (body, headers = { ...h, 'content-type': 'application/json' }) => req('/api/admin/gift-packs/page', { method: 'PUT', headers, body: JSON.stringify(body) });
  assert.equal((await put({ title: 'X', points: [] }, { 'content-type': 'application/json' })).status, 401);
  assert.equal((await put({ title: '', points: [] })).status, 400, 'heading needed');
  assert.equal((await put({ title: 'X', points: Array(7).fill('a') })).status, 400, 'up to 6 points');
  assert.equal((await put({ eyebrow: 'For her', title: 'Gift Boxes', intro: 'Hi', onePrice: '', points: ['Free gift wrap', '{exchangeDays}-day exchange', ' '] })).status, 200);
  let gpage = (await (await req("/api/gift-packs")).json()).page;
  assert.deepEqual(gpage, { eyebrow: 'For her', title: 'Gift Boxes', intro: 'Hi', onePrice: '', points: ['Free gift wrap', '7-day exchange'] });
  assert.equal((await put({ reset: true })).status, 200);
  gpage = (await (await req("/api/gift-packs")).json()).page;
  assert.equal(gpage.title, "Gift Packs");
  assert.equal(gpage.points[1], '7-day easy exchange on the clothes');
});

test('fabrics: admin adds cloth to a design, shoppers order it made to order', async () => {
  const { login } = await import('../lib/auth.js');
  const { default: sharp } = await import('sharp');
  const { createOrder, applyPayment } = await import('../lib/orders.js');
  const { token, csrf } = login('owner', 'correct-horse-42-battery');
  const h = { cookie: `tt_admin=${token}`, 'x-csrf-token': csrf };
  const jpg = await sharp({ create: { width: 600, height: 600, channels: 3, background: '#36c' } }).jpeg().toBuffer();
  const id = Number(db.prepare(`INSERT INTO products (sku, slug, name, price, sizes, stock, images) VALUES ('F1','fab-dress','Fabric Dress',500000,'["S","M"]',0,'[{"src":"/x.webp","thumb":"/x-t.webp","color":"Red"}]')`).run().lastInsertRowid);
  const add = (name, file = jpg, headers = h) => { const fd = new FormData(); fd.append('name', name); if (file) fd.append('image', new Blob([file]), 'f.jpg'); return req(`/api/admin/products/${id}/fabrics`, { method: 'POST', headers, body: fd }); };
  assert.equal((await add('Blue cotton', jpg, {})).status, 401);
  assert.equal((await add('Blue cotton', null)).status, 400, 'photo needed');
  assert.equal((await add('', jpg)).status, 400, 'name needed');
  let r = await add('Blue cotton');
  assert.equal(r.status, 200);
  assert.equal((await add('blue COTTON')).status, 400, 'no duplicate names');
  await add('Linen');
  let p = await r.json();
  const { product: pub } = await (await req('/api/products/fab-dress')).json().then((x) => (x.product ? x : { product: x }));
  assert.deepEqual(pub.fabrics.map((f) => f.name), ['Blue cotton', 'Linen']);
  const blue = pub.fabrics[0];
  assert.equal((await req(blue.src)).status, 200);
  // Rename + reorder.
  const lin = pub.fabrics[1];
  p = await (await req(`/api/admin/products/${id}/fabrics/${lin.id}`, { method: 'PUT', headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'White linen', move: -1 }) })).json();
  assert.deepEqual(p.fabrics.map((f) => f.name), ['White linen', 'Blue cotton']);

  // Ordering: sold out ready-made, but a fabric order is made to order; the colour is still chosen; bad fabric refused.
  const order = (it) => createOrder({ customer, paymentMethod: 'payhere', items: [{ productId: id, qty: 1, size: 'S', ...it }] }, ['payhere']);
  assert.throws(() => order({ color: 'Red' }), (e) => e.status === 400, 'ready-made sold out');
  assert.throws(() => order({ fabric: 'nope' }), (e) => e.status === 400, 'unknown fabric');
  assert.throws(() => order({ fabric: blue.id }), (e) => e.status === 400, 'colour still needed with a fabric');
  const o = order({ fabric: blue.id, color: 'Red' });
  assert.equal(o.items[0].fabric.name, 'Blue cotton');
  assert.equal(o.items[0].color, 'Red');
  await applyPayment(o.order_no, 'paid', 'test');
  assert.equal(db.prepare('SELECT stock FROM products WHERE id = ?').get(id).stock, 0);
  const view = await (await req(`/api/orders/${o.order_no}?t=${o.access_token}`)).json();
  const vline = (view.order || view).items[0];
  assert.equal(vline.fabric.name, 'Blue cotton');

  // Remove deletes the photo file.
  assert.equal((await req(`/api/admin/products/${id}/fabrics/${blue.id}`, { method: 'DELETE', headers: h })).status, 200);
  await new Promise((res) => setTimeout(res, 50));
  assert.equal((await req(blue.src)).status, 404);
});

test('colour cut-outs: admin uploads one per colour, shoppers get the chosen colour, stale ones are dropped', async () => {
  const { login } = await import('../lib/auth.js');
  const { default: sharp } = await import('sharp');
  const { token, csrf } = login('owner', 'correct-horse-42-battery');
  const h = { cookie: `tt_admin=${token}`, 'x-csrf-token': csrf };
  const png = await sharp({ create: { width: 300, height: 600, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0.5 } } }).png().toBuffer();
  const imgs = [{ src: '/b.webp', thumb: '/b-t.webp', color: 'Black' }, { src: '/w.webp', thumb: '/w-t.webp', color: 'White' }];
  const id = Number(db.prepare(`INSERT INTO products (sku, slug, name, price, sizes, stock, images) VALUES ('CCUT1','cc-two-tone','Two Tone Cut',500000,'["S"]',3,?)`).run(JSON.stringify(imgs)).lastInsertRowid);
  const up = (color, headers = h) => { const fd = new FormData(); fd.append('color', color); fd.append('image', new Blob([png]), 'c.png'); return req(`/api/admin/products/${id}/color-cut`, { method: 'POST', headers, body: fd }); };
  assert.equal((await up('White', {})).status, 401);
  assert.equal((await up('Pink')).status, 400, 'unknown colour refused');
  const r = await up('White');
  assert.equal(r.status, 200);
  assert.equal((await r.json()).colorCuts.White.from, '/w.webp');
  const pub = (await (await req('/api/products/cc-two-tone')).json()).product;
  assert.ok(pub.colorCutouts.White.src.startsWith('/uploads/'));
  assert.equal(pub.colorCutouts.White.from, undefined, 'source photo not exposed');
  // The White photos change: the old cut-out no longer matches and is not served.
  db.prepare('UPDATE products SET images = ? WHERE id = ?').run(JSON.stringify([imgs[0], { ...imgs[1], src: '/w2.webp' }]), id);
  assert.equal((await (await req('/api/products/cc-two-tone')).json()).product.colorCutouts, undefined);
  db.prepare('DELETE FROM products WHERE id = ?').run(id);
});

test('dressora try-on: chosen colour photo goes to the relay, callback is signed, result is copied to the shop', async () => {
  const sharp = (await import('sharp')).default;
  const http = await import('node:http');
  const png = await sharp({ create: { width: 40, height: 60, channels: 3, background: '#a0f' } }).png().toBuffer();
  const got = [];
  const relay = http.createServer(async (rq, rs) => {
    if (rq.url === '/out.png') { rs.setHeader('content-type', 'image/png'); rs.end(png); return; }
    let b = ''; for await (const c of rq) b += c;
    got.push(JSON.parse(b));
    rs.setHeader('content-type', 'application/json'); rs.end('{"ok":true}');
  });
  await new Promise((r) => relay.listen(0, '127.0.0.1', r));
  const relayBase = `http://127.0.0.1:${relay.address().port}`;
  process.env.DRESSORA_WEBHOOK_URL = relayBase + '/hook';
  const imgs = [{ src: '/uploads/a.webp', thumb: '/uploads/a-t.webp', tryon: '/uploads/a.jpg', color: 'Black' }, { src: '/uploads/b.webp', thumb: '/uploads/b-t.webp', tryon: '/uploads/b.jpg', color: 'White' }];
  db.prepare(`INSERT INTO products (sku, slug, name, price, sizes, stock, images, try_on_image) VALUES ('DR1','dr-two','Dr Two',100000,'["M","L"]',3,?, '/uploads/a.jpg')`).run(JSON.stringify(imgs));
  try {
    // A phone photo with location data: the copy shared with the relay has no metadata.
    const photo = await sharp({ create: { width: 300, height: 500, channels: 3, background: '#ccc' } }).withExif({ IFD0: { Make: 'TestPhone' } }).jpeg().toBuffer();
    const fd = new FormData();
    fd.append('product_id', 'dr-two'); fd.append('request_id', 'req-1'); fd.append('size', 'L'); fd.append('color', 'White');
    fd.append('person_image', new Blob([photo], { type: 'image/jpeg' }), 'me.jpg');
    const start = await (await req('/api/dressora/try-on', { method: 'POST', body: fd })).json();
    assert.equal(start.status, 'pending');
    for (let i = 0; i < 50 && !got.length; i++) await new Promise((r) => setTimeout(r, 50));
    const p = got[0];
    assert.ok(p.garmentImage.endsWith('/uploads/b.jpg'), 'White photo is the garment');
    assert.equal(p.size, 'L');
    assert.match(p.personImage, /\/uploads\/dressora-temp\/person-[a-z0-9]+-[0-9a-f]{32}\.jpg$/);
    const stored = path.join(tmp, 'uploads', 'dressora-temp', p.personImage.split('/').pop());
    assert.equal((await sharp(fs.readFileSync(stored)).metadata()).exif, undefined, 'metadata removed');
    const served = await req('/uploads/dressora-temp/' + p.personImage.split('/').pop());
    assert.equal(served.headers.get('cache-control'), 'private, no-store');

    const pending = await (await req('/api/dressora/try-on-status', { method: 'POST', json: { request_id: 'req-1' } })).json();
    assert.equal(pending.status, 'pending');
    const forged = await req('/api/dressora/try-on-complete', { method: 'POST', json: { requestId: 'req-1', resultImageUrl: relayBase + '/out.png' }, headers: { 'X-AI-Fit-Token': 'wrong' } });
    assert.equal(forged.status, 403);
    const ok = await req('/api/dressora/try-on-complete', { method: 'POST', json: { requestId: 'req-1', resultImageUrl: relayBase + '/out.png' }, headers: { 'X-AI-Fit-Token': p.callbackToken } });
    assert.equal(ok.status, 200);
    const done = await (await req('/api/dressora/try-on-status', { method: 'POST', json: { request_id: 'req-1' } })).json();
    assert.equal(done.status, 'completed');
    assert.match(done.resultImageUrl, /\/uploads\/dressora-temp\/result-[a-z0-9]+-[0-9a-f]{32}\.png$/, 'result copied to the shop');

    // The main colour uses the product's try-on photo; an unknown product is refused.
    const fd2 = new FormData();
    fd2.append('product_id', 'dr-two'); fd2.append('request_id', 'req-2');
    fd2.append('person_image', new Blob([photo], { type: 'image/jpeg' }), 'me.jpg');
    await req('/api/dressora/try-on', { method: 'POST', body: fd2 });
    for (let i = 0; i < 50 && got.length < 2; i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(got[1].garmentImage.endsWith('/uploads/a.jpg'));
    assert.equal(got[1].size, 'M');
    const fd3 = new FormData();
    fd3.append('product_id', 'nope'); fd3.append('person_image', new Blob([photo], { type: 'image/jpeg' }), 'me.jpg');
    assert.equal((await req('/api/dressora/try-on', { method: 'POST', body: fd3 })).status, 400);
  } finally {
    relay.close(); delete process.env.DRESSORA_WEBHOOK_URL;
    db.prepare("DELETE FROM products WHERE sku = 'DR1'").run();
  }
});

test('order alert email: owner gets the order details and PDF, customer text is escaped', async () => {
  const { orderAlertMail, emailOrderAlert } = await import('../lib/order-mail.js');
  const order = {
    order_no: 'TT-MAIL1', payment_method: 'payhere', subtotal: 500000, shipping: 0, total: 500000, notes: '<b>leave at gate</b>',
    customer: { firstName: 'Ann\r\nBcc: x@evil.test', lastName: '<script>', phone: '0771234567', email: 'a@example.com', address: '1 Main St', city: 'Colombo' },
    items: [{ name: 'Test dress', color: 'Red', size: 'M', qty: 2, price: 250000 }],
  };
  const m = orderAlertMail(order);
  assert.doesNotMatch(m.subject, /[\r\n]/, 'no header injection through the subject');
  assert.match(m.subject, /^New order TT-MAIL1 — Rs\./);
  assert.match(m.text, /Test dress · Red · Size M × 2/);
  assert.match(m.text, /\/admin\/#\/orders\/TT-MAIL1/);
  assert.doesNotMatch(m.html, /<script>|<b>leave/, 'customer input is escaped in the HTML');
  assert.equal(await emailOrderAlert(order, Buffer.from('%PDF')), 'email not set up', 'no SMTP in tests');

  const { login } = await import('../lib/auth.js');
  const { token, csrf } = login('owner', 'correct-horse-42-battery');
  const cookie = `tt_admin=${token}`;
  const put = (orderEmail) => req('/api/admin/settings', { method: 'PUT', headers: { cookie, 'x-csrf-token': csrf }, json: { orderEmail } });
  assert.equal((await put('not-an-email')).status, 400);
  assert.equal((await put('Owner@Example.com')).status, 200);
  const s = await (await req('/api/admin/settings', { headers: { cookie } })).json();
  assert.equal(s.orderEmail, 'owner@example.com');
  assert.equal(s._mail.alertTo, 'owner@example.com');
  assert.equal((await req('/api/config')).headers.get('content-type')?.includes('json') && JSON.stringify(await (await req('/api/config')).json()).includes('owner@example.com'), false, 'alert email is not public');
  assert.equal((await put('')).status, 200);
});

test('customer emails and order stages: thank-you + courier email, editable wording, courier details', async () => {
  const { renderCustomerMail, sendCustomerMail } = await import('../lib/customer-mail.js');
  const order = {
    order_no: 'TT-CM1', access_token: 'tok', subtotal: 500000, shipping: 0, total: 500000,
    customer: { firstName: 'Ann\r\nBcc: x@evil.test', lastName: '<script>', email: 'a@example.com', address: '<b>1 Main St</b>', city: 'Colombo' },
    items: [{ name: 'Test dress', color: 'Red', size: 'M', qty: 2, price: 250000 }],
  };
  let m = renderCustomerMail('confirmation', order);
  assert.doesNotMatch(m.subject, /[\r\n]/, 'no header injection through the subject');
  assert.match(m.subject, /TT-CM1/);
  assert.match(m.text, /^Hi Ann Bcc: x@evil\.test,/, 'customer name filled in');
  assert.match(m.text, /Test dress · Red · Size M × 2/);
  assert.match(m.text, /order\?no=TT-CM1&t=tok/);
  assert.doesNotMatch(m.html, /<script>|<b>1 Main/, 'customer input is escaped');
  m = renderCustomerMail('shipped', { ...order, courier: 'Domex', tracking_no: '', tracking_url: '' });
  assert.match(m.text, /handed over to Domex/);
  assert.doesNotMatch(m.text, /Tracking number:|Track your parcel:/, 'tracking lines left out when empty');
  m = renderCustomerMail('shipped', { ...order, courier: 'Domex', tracking_no: 'DX1', tracking_url: 'https://track.example/DX1' });
  assert.match(m.text, /Tracking number: DX1/);
  assert.match(m.text, /Track your parcel: https:\/\/track\.example\/DX1/);
  assert.equal(await sendCustomerMail('confirmation', { ...order, order_no: 'NOPE' }), 'email not set up', 'no SMTP in tests');

  const { login } = await import('../lib/auth.js');
  const { token, csrf } = login('owner', 'correct-horse-42-battery');
  const h = { cookie: `tt_admin=${token}`, 'x-csrf-token': csrf };
  // Wording can be changed, is validated, and "original wording" is stored as the default.
  const put = (customerMails) => req('/api/admin/settings', { method: 'PUT', headers: h, json: { customerMails } });
  assert.equal((await put({ confirmation: { on: true, subject: 'Hi', body: 'x'.repeat(4001) } })).status, 400);
  assert.equal((await put({ confirmation: { on: false, subject: 'Thanks {firstName}! Order {orderNo}', body: 'Dear {firstName}, we got {orderNo}.' } })).status, 200);
  let s = await (await req('/api/admin/settings', { headers: h })).json();
  assert.equal(s.customerMails.confirmation.subject, 'Thanks {firstName}! Order {orderNo}');
  assert.equal(s.customerMails.confirmation.on, false);
  assert.match(s.customerMails.shipped.body, /handed over to \{courier\}/, 'unsaved email keeps the default');
  const pv = await (await req('/api/admin/settings/customer-mail/preview', { method: 'POST', headers: h, json: { kind: 'confirmation', subject: 'Order {orderNo} for {firstName}', body: 'Hello {firstName}' } })).json();
  assert.equal(pv.subject, 'Order TT-SAMPLE for Nethmi');
  assert.equal(await sendCustomerMail('confirmation', { ...order, order_no: 'NOPE' }), 'turned off in Settings');
  assert.equal((await put({ confirmation: { ...s._mail.defaults.confirmation } })).status, 200);
  s = await (await req('/api/admin/settings', { headers: h })).json();
  assert.equal(s.customerMails.confirmation.subject, s._mail.defaults.confirmation.subject);
  assert.equal(JSON.stringify(await (await req('/api/config')).json()).includes('customerMails'), false, 'templates are not public');

  // Stages: unpaid orders can't be prepared; "with courier" needs the courier; details show to the customer.
  const unpaid = db.prepare("SELECT order_no FROM orders WHERE payment_status != 'paid' LIMIT 1").get();
  const patch = (no, json) => req(`/api/admin/orders/${no}`, { method: 'PATCH', headers: h, json });
  assert.equal((await patch(unpaid.order_no, { status: 'processing' })).status, 400);
  const paid = db.prepare("SELECT order_no, access_token FROM orders WHERE payment_status = 'paid' LIMIT 1").get();
  assert.equal((await patch(paid.order_no, { status: 'ready' })).status, 200);
  assert.equal((await patch(paid.order_no, { status: 'shipped', courier: '' })).status, 400, 'courier required');
  assert.equal((await patch(paid.order_no, { status: 'shipped', courier: 'Domex', trackingUrl: 'http://x.test' })).status, 400, 'https tracking link only');
  assert.equal((await patch(paid.order_no, { status: 'shipped', courier: 'Domex', trackingNo: 'DX<1>' })).status, 400, 'tracking number characters');
  const r = await (await patch(paid.order_no, { status: 'shipped', courier: 'Domex', trackingNo: 'DX123', notify: true })).json();
  assert.equal(r.mail, 'email not set up');
  const pub = await (await req(`/api/orders/${paid.order_no}?t=${paid.access_token}`)).json();
  assert.equal(pub.status, 'shipped');
  assert.equal(pub.courier, 'Domex');
  assert.equal(pub.trackingNo, 'DX123');
  const ad = await (await req(`/api/admin/orders/${paid.order_no}`, { headers: h })).json();
  assert.equal(JSON.parse(ad.customer_mail).shipped, 'email not set up');
  assert.ok(ad.shipped_at, 'shipped time saved');
  assert.deepEqual((await (await req('/api/admin/couriers', { headers: h })).json()).couriers, ['Domex']);
  assert.equal((await req('/api/admin/couriers')).status, 401);
  const pv2 = await (await req(`/api/admin/orders/${paid.order_no}/customer-mail/preview`, { method: 'POST', headers: h, json: { kind: 'shipped', courier: 'Koombiyo', trackingNo: 'K9' } })).json();
  assert.match(pv2.text, /handed over to Koombiyo/, 'preview uses the details being typed');
  assert.match(pv2.text, /Tracking number: K9/);
  assert.equal(db.prepare('SELECT courier FROM orders WHERE order_no = ?').get(paid.order_no).courier, 'Domex', 'preview saves nothing');
  assert.equal((await req(`/api/admin/orders/${paid.order_no}/customer-mail/preview`, { method: 'POST', json: { kind: 'shipped' } })).status, 401);
  const resend = await req(`/api/admin/orders/${paid.order_no}/customer-mail`, { method: 'POST', headers: h, json: { kind: 'shipped' } });
  assert.equal((await resend.json()).status, 'email not set up');
});

test('shop filters: size, availability and price narrow the list; counts ignore their own filter', async () => {
  const get = async (q) => (await req(`/api/products?${q}`)).json();
  const all = await get('limit=48');
  const p = all.products.find((x) => x.sizes?.length);
  assert.ok(p, 'a product with sizes');
  const size = p.sizes[0];
  const bySize = await get(`size=${encodeURIComponent(size)}&limit=48`);
  assert.ok(bySize.total >= 1 && bySize.products.every((x) => x.sizes.includes(size)));
  const f = await (await req(`/api/products/facets?size=${encodeURIComponent(size)}`)).json();
  assert.ok(f.sizes.length >= 1 && f.sizes.every((s) => typeof s.count === 'number'));
  assert.ok(f.sizes.find((s) => s.size === size).count >= bySize.total, 'size counts ignore the size filter');
  assert.equal(f.stock.in + f.stock.out, bySize.total, 'availability counts use the size filter');
  const inStock = await get('stock=in&limit=48');
  assert.ok(inStock.products.every((x) => x.stock > 0 || x.inStock !== false));
  const prices = all.products.map((x) => x.price).sort((a, b) => a - b);
  const mid = Math.round(prices[Math.floor(prices.length / 2)] / 100);
  const cheap = await get(`max=${mid}&limit=48`);
  assert.ok(cheap.products.every((x) => x.price <= mid * 100));
  const dear = await get(`min=${mid}&limit=48`);
  assert.ok(dear.products.every((x) => x.price >= mid * 100));
  assert.equal((await get('min=abc&stock=maybe&size=' + 'x'.repeat(30))).total, all.total, 'bad filter values are ignored');
  assert.equal((await req("/api/products?size=M')--")).status, 200, 'size values are bound, not inlined');
});

test('shopping assistant: off without a key, validates input, read-only tools, only real product cards', async () => {
  const chat = await import('../lib/chat.js');
  // No AI key in the test environment: hidden from the page and the endpoint says unavailable.
  assert.equal((await (await req('/api/config')).json()).chat, false);
  assert.equal((await req('/api/chat', { method: 'POST', json: { messages: [{ role: 'user', text: 'hi' }] } })).status, 503);

  // Input checks.
  assert.throws(() => chat.cleanHistory([]), /type a message/);
  assert.throws(() => chat.cleanHistory([{ role: 'assistant', text: 'hello' }]), /type a message/);
  assert.throws(() => chat.cleanHistory([{ role: 'user', text: 'x'.repeat(chat.LIMITS.messageChars + 1) }]), /under/);
  const long = Array.from({ length: 39 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: 'q' + i }));
  const kept = chat.cleanHistory(long);
  assert.ok(kept.length <= chat.LIMITS.messages && kept[0].role === 'user' && kept.at(-1).role === 'user');

  // Tools read the catalogue only; inactive products never appear; unknown tools refuse.
  const seen = new Map();
  const found = chat.runTool('search_products', { query: 'account dress' }, seen);
  assert.equal(found.products[0].name, 'Account Dress');
  assert.equal(found.products[0].price, 'Rs. 3,000.00');
  assert.ok(!JSON.stringify(chat.runTool('search_products', { query: 'hidden', in_stock_only: false }, seen)).includes('Hidden'));
  assert.ok(chat.runTool('get_product', { product: 'hidden' }, seen).error);
  assert.ok(chat.runTool('list_orders', {}, seen).error);

  // Groq loop with a fake provider: an invented product id is dropped, the key never reaches the page.
  const saved = { ...chat.chatConfig };
  const realFetch = globalThis.fetch;
  let call = 0, sentAuth = '';
  globalThis.fetch = async (url, opts) => {
    if (!String(url).startsWith('https://api.groq.com/')) return realFetch(url, opts);
    sentAuth = opts.headers.authorization;
    call++;
    const msg = call === 1
      ? { tool_calls: [{ id: 't1', type: 'function', function: { name: 'search_products', arguments: '{"query":"account"}' } }] }
      : { tool_calls: [{ id: 't2', type: 'function', function: { name: 'answer', arguments: JSON.stringify({ text: 'Try the Account Dress!', product_ids: [7, 9999] }) } }] };
    return new Response(JSON.stringify({ choices: [{ message: msg, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), { headers: { 'content-type': 'application/json' } });
  };
  try {
    Object.assign(chat.chatConfig, { provider: 'groq', key: 'gsk-test-secret' });
    const r = await req('/api/chat', { method: 'POST', json: { messages: [{ role: 'user', text: 'any dresses?' }] } });
    assert.equal(r.status, 200);
    const body = await r.text();
    const out = JSON.parse(body);
    assert.equal(out.text, 'Try the Account Dress!');
    assert.deepEqual(out.products.map((p) => p.slug), ['acc-dress']);
    assert.equal(sentAuth, 'Bearer gsk-test-secret');
    assert.ok(!body.includes('gsk-test-secret'));
  } finally {
    globalThis.fetch = realFetch;
    Object.assign(chat.chatConfig, saved);
  }
});

test('clean addresses: pages work without .html and old links redirect, keeping the query', async () => {
  for (const p of ['/terms', '/privacy-policy', '/refund-policy', '/shipping-returns', '/contact', '/shop', '/cart', '/account']) {
    assert.equal((await req(p)).status, 200, p);
  }
  const r1 = await req('/privacy.html');
  assert.equal(r1.status, 301); assert.equal(r1.headers.get('location'), '/privacy-policy');
  const r2 = await req('/order.html?no=TT1&t=abc');
  assert.equal(r2.status, 301); assert.equal(r2.headers.get('location'), '/order?no=TT1&t=abc');
  assert.equal((await req('/refund')).headers.get('location'), '/refund-policy');
  assert.equal((await req('/shop.html')).headers.get('location'), '/shop');
  assert.equal((await req('/index.html')).status, 200);
});

test('admin forgot password: one-time, expiring link that unlocks and signs out', async () => {
  const { createResetToken } = await import('../lib/admin-reset.js');
  // Mail is off in tests: the endpoint answers without sending and without leaking anything.
  let r = await req('/api/admin/forgot', { method: 'POST', json: { email: 'attacker@example.com' } });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { sentTo: '' });

  db.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)').run('resetme', hashPassword('old-password-123456'));
  const id = db.prepare("SELECT id FROM admins WHERE username = 'resetme'").get().id;
  const { sha256 } = await import('../lib/util.js');
  db.prepare('INSERT INTO sessions (token_hash, admin_id, csrf, expires_at) VALUES (?, ?, ?, ?)').run(sha256('sess-resetme'), id, 'c', Date.now() + 60_000);
  const cookie = 'tt_admin=sess-resetme';
  assert.equal((await req('/api/admin/stats', { headers: { cookie } })).status, 200);
  db.prepare('UPDATE admins SET locked_until = ? WHERE id = ?').run(Date.now() + 60_000, id);

  assert.equal((await req('/api/admin/reset', { method: 'POST', json: { token: 'nope', password: 'brand-new-pass-777' } })).status, 400);
  const token = createResetToken(id);
  assert.equal((await req('/api/admin/reset', { method: 'POST', json: { token, password: 'short1' } })).status, 400, 'weak password refused');
  r = await req('/api/admin/reset', { method: 'POST', json: { token, password: 'brand-new-pass-777' } });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).username, 'resetme');
  assert.equal((await req('/api/admin/reset', { method: 'POST', json: { token, password: 'another-new-pass-888' } })).status, 400, 'link works once');
  assert.equal((await req('/api/admin/stats', { headers: { cookie } })).status, 401, 'old sessions signed out');
  const { verifyPassword } = await import('../lib/auth.js');
  const row = db.prepare('SELECT * FROM admins WHERE id = ?').get(id);
  assert.ok(verifyPassword('brand-new-pass-777', row.password_hash), 'new password saved');
  assert.equal(row.locked_until, 0, 'lock cleared');

  const old = createResetToken(id);
  db.prepare('UPDATE admin_resets SET expires_at = ? WHERE admin_id = ?').run(Date.now() - 1, id);
  assert.equal((await req('/api/admin/reset', { method: 'POST', json: { token: old, password: 'brand-new-pass-999' } })).status, 400, 'expired link refused');
});

test('orders Excel report: admin only, valid xlsx, bad period rejected', async () => {
  assert.equal((await req('/api/admin/orders-report.xlsx?period=all')).status, 401);
  const { login } = await import('../lib/auth.js');
  const { token } = login('owner', 'correct-horse-42-battery');
  const cookie = `tt_admin=${token}`;
  for (const [p, v] of [['all', 'all'], ['year', '2026'], ['month', '2026-12'], ['day', '2026-12-30']]) {
    const r = await req(`/api/admin/orders-report.xlsx?period=${p}&value=${v}`, { headers: { cookie } });
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-type'), /spreadsheetml/);
    assert.match(r.headers.get('content-disposition'), /attachment; filename="tuutoo-orders-[\w-]+\.xlsx"/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const buf = Buffer.from(await r.arrayBuffer());
    assert.equal(buf.subarray(0, 2).toString(), 'PK');
  }
  for (const q of ['period=day&value=2026-02-30', 'period=month&value=2026-13', 'period=year&value=abc', 'period=week&value=1']) {
    assert.equal((await req(`/api/admin/orders-report.xlsx?${q}`, { headers: { cookie } })).status, 400, q);
  }
  const yrs = await (await req('/api/admin/orders-report/years', { headers: { cookie } })).json();
  assert.ok(Array.isArray(yrs.years) && yrs.years.length >= 1);
});

test('hero slide video alternates: only allow-listed types and /uploads files are passed on and cleaned up', async () => {
  const { publicHero, heroFiles } = await import('../lib/hero.js');
  const av1 = 'video/webm; codecs="av01.0.08M.08, opus"';
  const slide = { id: 'a1', type: 'video', desktop: { src: '/uploads/abc.mp4', poster: '/uploads/abc.webp', alts: [
    { src: '/uploads/abc-av1.webm', type: av1 }, { src: 'https://evil.example/x.webm', type: av1 }, { src: '/uploads/x.webm', type: 'video/evil' }] }, mobile: null };
  const [pub] = publicHero({ hero: [slide] });
  assert.deepEqual(pub.desktop.alts, [{ src: '/uploads/abc-av1.webm', type: av1 }]);
  assert.deepEqual(heroFiles(slide).sort(), ['/uploads/abc-av1.webm', '/uploads/abc.mp4', '/uploads/abc.webp']);
  assert.equal(publicHero({ hero: [{ ...slide, desktop: { src: '/uploads/abc.mp4' } }] })[0].desktop.alts, undefined);
});
