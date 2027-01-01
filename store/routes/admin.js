import { Router } from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { db, getSettings, saveSettings, tx } from '../lib/db.js';
import { login, setSessionCookie, clearSession, requireAdmin } from '../lib/auth.js';
import { accountInfo, startChange, confirmChange, cancelChange } from '../lib/admin-account.js';
import { requestReset, resetWithToken } from '../lib/admin-reset.js';
import { listProducts, getProductById, publicProduct, productFabrics, productColors, MAX_FABRICS, SIZE_ORDER, GARMENT_STYLES } from '../lib/products.js';
import { getOrder, hydrate, invoiceFor, notifyOwner, ORDER_STATUSES, FULFILMENT_STATUSES, DISTRICTS } from '../lib/orders.js';
import { customerMails, cleanCustomerMails, renderCustomerMail, sendCustomerMail, DEFAULT_CUSTOMER_MAILS, PLACEHOLDERS as MAIL_PLACEHOLDERS, CUSTOMER_MAIL_KINDS } from '../lib/customer-mail.js';
import { orderAlertTo } from '../lib/order-mail.js';
import { orderReport } from '../lib/order-report.js';
import { mailReady, sendMail } from '../lib/mail.js';
import { saveProductImage, saveBannerImage, saveMenuImage, saveGiftImage, saveFabricImage, deleteImageFiles } from '../lib/images.js';
import { MAX_PACK_ITEMS, packItems, adminPack, getPackById, GIFT_PAGE_DEFAULT, GIFT_PAGE_LIMITS, giftPageText } from '../lib/giftpacks.js';
import { parseCsv, csvCell } from '../lib/csv.js';
import { modelPath } from '../lib/cutout-models.js';
import { listCustomers, createResetLink } from '../lib/customers.js';
import { MAX_SLIDES, MAX_VIDEO_BYTES, saveHeroVideo, saveHeroImage, saveHeroPoster, heroSlides, heroFiles, deleteHeroFiles } from '../lib/hero.js';
import { POLICIES, PLACEHOLDERS, MAX_POLICY_CHARS, getPolicy, savePolicy, resetPolicy, renderPolicy } from '../lib/policies.js';
import { chatConfigured } from '../lib/chat.js';
import { HttpError, bad, str, int, json, slugify, rupeesToCents, normalizeSriLankaPhone, randomToken } from '../lib/util.js';

export const router = Router();

// A link on this site only: "/shop" yes; "//other.site" or "/\\other.site" (browsers read both as another website) no.
const sitePath = (v) => /^\/(?![/\\])/.test(v);

// Photos straight from a camera are often 10–20 MB, so images may be up to 25 MB each (they are
// resized to WebP on upload). nginx caps one request at 200 MB; the admin page splits bigger saves.
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 20, fields: 40, fieldSize: 64 * 1024 },
});
const bulkUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 60 } });
const heroUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_VIDEO_BYTES, files: 4, fields: 20, fieldSize: 8 * 1024 } });
const csvUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } });

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many login attempts. Try again later.' } });

router.post('/login', loginLimiter, (req, res) => {
  const { token, csrf, username } = login(req.body?.username, req.body?.password);
  setSessionCookie(res, token);
  res.json({ username, csrf });
});

// Forgot password: the link goes only to the server-set recovery email (see lib/admin-reset.js).
const forgotLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests. Try again in an hour.' } });
const resetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many tries. Try again later.' } });
router.post('/forgot', forgotLimiter, async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await requestReset()); });
router.post('/reset', resetLimiter, (req, res) => { res.set('Cache-Control', 'no-store'); res.json(resetWithToken(req.body?.token, req.body?.password)); });

router.use(requireAdmin);
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.post('/logout', (req, res) => { clearSession(req, res); res.json({ ok: true }); });
router.get('/me', (req, res) => res.json({ username: req.admin.username, csrf: req.admin.csrf }));

// Account: change the sign-in password / username. Needs the current password plus an OTP emailed to ADMIN_EMAIL.
const accountLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: (req) => `a${req.admin.id}`, message: { error: 'Too many tries. Wait 15 minutes and try again.' } });
const afterChange = (req, res, r) => {
  if (r.passwordChanged) {
    // Sign out everywhere, including this browser.
    db.prepare('DELETE FROM sessions WHERE admin_id = ?').run(req.admin.id);
    clearSession(req, res);
  }
  res.json({ done: true, ...r, signedOut: r.passwordChanged, account: r.passwordChanged ? null : accountInfo(req.admin.id) });
};
router.get('/account', (req, res) => res.json(accountInfo(req.admin.id)));
router.post('/account/change', accountLimiter, async (req, res) => {
  const r = await startChange(req.admin.id, { current: req.body?.current, username: req.body?.username, password: req.body?.password });
  if (r.done) return afterChange(req, res, r);
  res.json({ ...r, account: accountInfo(req.admin.id) });
});
router.post('/account/confirm', accountLimiter, (req, res) => afterChange(req, res, confirmChange(req.admin.id, req.body?.code)));
router.post('/account/cancel', (req, res) => { cancelChange(req.admin.id); res.json(accountInfo(req.admin.id)); });

router.get('/stats', (req, res) => {
  const q = (sql, ...a) => db.prepare(sql).get(...a);
  res.json({
    products: q('SELECT COUNT(*) n FROM products').n,
    activeProducts: q('SELECT COUNT(*) n FROM products WHERE active = 1').n,
    lowStock: q('SELECT COUNT(*) n FROM products WHERE active = 1 AND stock <= 2').n,
    ordersToday: q(`SELECT COUNT(*) n FROM orders WHERE payment_status = 'paid' AND date(created_at) = date('now')`).n,
    toProcess: q(`SELECT COUNT(*) n FROM orders WHERE status IN ('paid','processing','ready')`).n,
    revenue30: q(`SELECT COALESCE(SUM(total),0) s FROM orders WHERE payment_status = 'paid' AND created_at >= datetime('now','-30 days')`).s,
    paid30: q(`SELECT COUNT(*) n FROM orders WHERE payment_status = 'paid' AND created_at >= datetime('now','-30 days')`).n,
    recent: db.prepare(`SELECT order_no, status, payment_status, total, customer, created_at FROM orders ORDER BY id DESC LIMIT 8`).all()
      .map((o) => ({ ...o, customer: json(o.customer, {}) })),
  });
});

/*
 * Sales over time for the dashboard chart. period = day (last 30 days), week (last 12 weeks, Mon–Sun)
 * or month (last 12 months). Counts paid orders that were not cancelled, in Sri Lanka time (UTC+5:30).
 * Also returns the previous range's totals (for the % change) and the best-selling products in the range.
 */
const SL_OFFSET_MS = 330 * 60 * 1000;
const SALES = { day: 30, week: 12, month: 12 };
router.get('/sales', (req, res) => {
  const period = SALES[req.query.period] ? req.query.period : 'day';
  const n = SALES[period];
  const pad = (x) => String(x).padStart(2, '0');
  const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  // Work in "Sri Lanka wall-clock" dates held in UTC fields.
  const today = new Date(Date.now() + SL_OFFSET_MS); today.setUTCHours(0, 0, 0, 0);
  const startOf = (d) => {
    const x = new Date(d);
    if (period === 'week') x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
    if (period === 'month') x.setUTCDate(1);
    return x;
  };
  const step = (d, k) => {
    const x = new Date(d);
    if (period === 'day') x.setUTCDate(x.getUTCDate() + k);
    else if (period === 'week') x.setUTCDate(x.getUTCDate() + 7 * k);
    else x.setUTCMonth(x.getUTCMonth() + k);
    return x;
  };
  const first = step(startOf(today), -(n - 1));
  const prevFirst = step(first, -n);
  const buckets = Array.from({ length: n }, (_, i) => ({ start: ymd(step(first, i)), revenue: 0, orders: 0, items: 0 }));
  const index = new Map(buckets.map((b, i) => [b.start, i]));
  const toUtc = (d) => new Date(d.getTime() - SL_OFFSET_MS).toISOString().replace('T', ' ').slice(0, 19);
  const rows = db.prepare(`SELECT total, items, created_at FROM orders
    WHERE payment_status = 'paid' AND status != 'cancelled' AND created_at >= ? ORDER BY created_at`).all(toUtc(prevFirst));
  const prev = { revenue: 0, orders: 0, items: 0 };
  const top = new Map();
  for (const r of rows) {
    const local = new Date(new Date(r.created_at.replace(' ', 'T') + 'Z').getTime() + SL_OFFSET_MS);
    const items = json(r.items, []);
    const qty = items.reduce((s, it) => s + (Number(it.qty) || 0), 0);
    const day = new Date(local); day.setUTCHours(0, 0, 0, 0);
    if (day < first) { prev.revenue += r.total; prev.orders += 1; prev.items += qty; continue; }
    const b = buckets[index.get(ymd(startOf(day)))];
    if (!b) continue;
    b.revenue += r.total; b.orders += 1; b.items += qty;
    for (const it of items) {
      const key = it.productId || it.name;
      const t = top.get(key) || { productId: it.productId || null, name: it.name, image: it.image || null, qty: 0, revenue: 0 };
      t.qty += Number(it.qty) || 0; t.revenue += (Number(it.price) || 0) * (Number(it.qty) || 0);
      top.set(key, t);
    }
  }
  const sum = (k) => buckets.reduce((s, b) => s + b[k], 0);
  res.json({
    period, buckets,
    totals: { revenue: sum('revenue'), orders: sum('orders'), items: sum('items') },
    previous: prev,
    top: [...top.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, 5),
  });
});

/* ---------------- Categories ---------------- */
router.get('/categories', (req, res) => {
  res.json(db.prepare(`SELECT c.*, COUNT(p.id) AS count FROM categories c LEFT JOIN products p ON p.category_id = c.id GROUP BY c.id ORDER BY c.sort, c.name`).all());
});
router.post('/categories', (req, res) => {
  const name = str(req.body?.name, { max: 60, required: true, name: 'Category name' });
  const sort = Number.isInteger(+req.body?.sort) ? +req.body.sort : 0;
  let slug = slugify(name);
  if (db.prepare('SELECT 1 FROM categories WHERE slug = ?').get(slug)) throw bad('A category with that name exists.');
  const r = db.prepare('INSERT INTO categories (name, slug, sort) VALUES (?, ?, ?)').run(name, slug, sort);
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});
router.put('/categories/:id', (req, res) => {
  const name = str(req.body?.name, { max: 60, required: true, name: 'Category name' });
  const sort = Number.isInteger(+req.body?.sort) ? +req.body.sort : 0;
  db.prepare('UPDATE categories SET name = ?, sort = ? WHERE id = ?').run(name, sort, int(req.params.id, { min: 1 }));
  res.json({ ok: true });
});
// Homepage "Shop by category" photo for one category (portrait works best, e.g. 1200x1800).
const catById = (id) => db.prepare('SELECT * FROM categories WHERE id = ?').get(int(id, { min: 1, name: 'Category' }));
router.post('/categories/:id/image', upload.single('image'), async (req, res) => {
  const c = catById(req.params.id);
  if (!c) throw bad('Category not found.');
  if (!req.file) throw bad('Choose a photo.');
  const im = await saveBannerImage(req.file.buffer, { maxWidth: 1400, minWidth: 500 });
  const catImages = { ...(getSettings().catImages || {}) };
  if (catImages[c.slug]?.src) deleteImageFiles([{ src: catImages[c.slug].src }]);
  catImages[c.slug] = im;
  saveSettings({ catImages });
  res.json({ catImages });
});
router.delete('/categories/:id/image', (req, res) => {
  const c = catById(req.params.id);
  if (!c) throw bad('Category not found.');
  const catImages = { ...(getSettings().catImages || {}) };
  if (catImages[c.slug]?.src) deleteImageFiles([{ src: catImages[c.slug].src }]);
  delete catImages[c.slug];
  saveSettings({ catImages });
  res.json({ catImages });
});

router.delete('/categories/:id', (req, res) => {
  const gone = catById(req.params.id);
  const imgs = { ...(getSettings().catImages || {}) };
  if (gone && imgs[gone.slug]) { deleteImageFiles([{ src: imgs[gone.slug].src }]); delete imgs[gone.slug]; saveSettings({ catImages: imgs }); }
  db.prepare('DELETE FROM categories WHERE id = ?').run(int(req.params.id, { min: 1 }));
  res.json({ ok: true });
});

/* ---------------- Products ---------------- */
function adminProduct(p) {
  const pub = publicProduct(p);
  return { ...pub, stock: p.stock, active: !!p.active, categoryId: p.category_id, rawImages: json(p.images, []), railCut: (getSettings().cutouts || {})[p.id] || null,
    colorCuts: (getSettings().colorCutouts || {})[p.id] || {} };
}

/** Drops colour cut-outs whose colour is gone or whose first photo changed (all of them when the product is deleted). */
function pruneColorCuts(id, images = []) {
  const all = { ...(getSettings().colorCutouts || {}) }, cuts = { ...(all[id] || {}) };
  let changed = false;
  for (const [name, c] of Object.entries(cuts)) {
    const first = images.find((im) => im.color === name);
    if (!first || c?.from !== first.src) { if (c?.src) deleteImageFiles([{ src: c.src }]); delete cuts[name]; changed = true; }
  }
  if (!changed) return;
  if (Object.keys(cuts).length) all[id] = cuts; else delete all[id];
  saveSettings({ colorCutouts: all });
}

router.get('/products', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const r = listProducts({ admin: true, q: str(req.query.q, { max: 80 }) || undefined, category: str(req.query.category, { max: 80 }) || undefined, sort: str(req.query.sort, { max: 20 }) || 'newest', sale: req.query.sale === '1', page, limit: req.query.sale === '1' ? 200 : 30 });
  res.json({ total: r.total, page: r.page, pages: r.pages, products: r.rows.map(adminProduct) });
});

/* Sale tool: put many products on sale at once by percentage, or take them off sale.
   The original price is kept in compare_price, so a second discount is worked out from the
   original price (not stacked), and "Remove sale" puts the original price back. */
router.get('/sale/products', (req, res) => {
  const r = listProducts({ admin: true, q: str(req.query.q, { max: 80 }) || undefined, category: str(req.query.category, { max: 80 }) || undefined, sort: 'name', limit: 2000 });
  res.json({ total: r.total, products: r.rows.map((p) => ({
    id: p.id, name: p.name, sku: p.sku || '', active: !!p.active, category: p.category_name || '',
    price: p.price, comparePrice: p.compare_price > p.price ? p.compare_price : null,
    thumb: json(p.images, [])[0]?.thumb || '',
  })) });
});
const saleIds = (v) => {
  if (!Array.isArray(v) || !v.length) throw bad('Choose at least one product.');
  if (v.length > 2000) throw bad('Too many products at once (max 2000).');
  return [...new Set(v.map((x) => int(x, { min: 1, name: 'Product' })))];
};
function salePrice(original, percent, roundTo) {
  const step = roundTo * 100; // rupees -> cents
  const price = Math.round((original * (100 - percent)) / 100 / step) * step;
  return price >= 100 && price < original ? price : null;
}
router.post('/sale/apply', (req, res) => {
  const ids = saleIds(req.body?.ids);
  const percent = int(req.body?.percent, { min: 1, max: 90, name: 'Discount %' });
  const roundTo = [1, 10, 50, 100].includes(Number(req.body?.roundTo)) ? Number(req.body.roundTo) : 10;
  const get = db.prepare('SELECT id, price, compare_price FROM products WHERE id = ?');
  const upd = db.prepare(`UPDATE products SET price = ?, compare_price = ?, updated_at = datetime('now') WHERE id = ?`);
  const changed = [], skipped = [];
  tx(() => {
    for (const id of ids) {
      const p = get.get(id);
      if (!p) continue;
      const original = p.compare_price > p.price ? p.compare_price : p.price;
      const price = salePrice(original, percent, roundTo);
      if (price == null) { skipped.push(id); continue; }
      upd.run(price, original, id); changed.push(id);
    }
  });
  console.log(`[admin] ${req.admin.username} put ${changed.length} product(s) on ${percent}% sale`);
  res.json({ changed: changed.length, skipped: skipped.length, products: changed.map((id) => adminProduct(getProductById(id))) });
});
router.post('/sale/remove', (req, res) => {
  const ids = saleIds(req.body?.ids);
  const upd = db.prepare(`UPDATE products SET price = compare_price, compare_price = NULL, updated_at = datetime('now') WHERE id = ? AND compare_price > price`);
  let changed = 0;
  tx(() => { for (const id of ids) changed += Number(upd.run(id).changes); });
  console.log(`[admin] ${req.admin.username} took ${changed} product(s) off sale`);
  res.json({ changed });
});

router.get('/products/:id', (req, res) => {
  const p = getProductById(int(req.params.id, { min: 1 }));
  if (!p) throw new HttpError(404, 'Product not found.');
  res.json(adminProduct(p));
});

function uniqueSlug(base, exceptId = 0) {
  let slug = slugify(base), n = 1;
  while (db.prepare('SELECT 1 FROM products WHERE slug = ? AND id != ?').get(slug, exceptId)) slug = `${slugify(base)}-${++n}`;
  return slug;
}

function parseSizes(v) {
  const arr = Array.isArray(v) ? v : String(v || '').split(/[,|]/);
  const sizes = [...new Set(arr.map((s) => str(s, { max: 20 })).filter(Boolean))].slice(0, 15);
  return sizes.sort((a, b) => (SIZE_ORDER.indexOf(a) + 1 || 99) - (SIZE_ORDER.indexOf(b) + 1 || 99));
}

function parseProductFields(b) {
  const garmentType = ['dress', 'shirt', 'other'].includes(b.garmentType) ? b.garmentType : 'dress';
  const optInt = (v, name, lo, hi) => (v === '' || v == null ? null : int(v, { min: lo, max: hi, name }));
  const categoryId = b.categoryId ? int(b.categoryId, { min: 1, name: 'Category' }) : null;
  if (categoryId && !db.prepare('SELECT 1 FROM categories WHERE id = ?').get(categoryId)) throw bad('Unknown category.');
  const price = rupeesToCents(b.price, { name: 'Price' });
  if (price < 100) throw bad('Price must be at least Rs. 1.');
  return {
    name: str(b.name, { max: 140, required: true, name: 'Product name' }),
    sku: str(b.sku, { max: 40, name: 'SKU' }) || null,
    description: str(b.description, { max: 5000, name: 'Description' }),
    category_id: categoryId,
    price,
    compare_price: rupeesToCents(b.comparePrice, { name: 'Original price', allowEmpty: true }),
    sizes: JSON.stringify(parseSizes(b.sizes)),
    stock: int(b.stock || 0, { min: 0, max: 100000, name: 'Stock' }),
    garment_type: garmentType,
    garment_style: (GARMENT_STYLES[garmentType] || []).includes(b.garmentStyle) ? b.garmentStyle : null,
    garment_length: optInt(b.garmentLength, 'Garment length', 30, 180),
    sleeve_length: optInt(b.sleeveLength, 'Sleeve length', 0, 90),
    customizable: b.customizable === 'false' || b.customizable === false ? 0 : 1,
    featured: b.featured === 'true' || b.featured === true ? 1 : 0,
    active: b.active === 'false' || b.active === false ? 0 : 1,
  };
}

/** Homepage rows ticked on the product form ("New arrivals", "Best sellers"); keys left out stay as they are. */
function saveHomeRows(id, b) {
  for (const [key, col] of [['showNew', 'show_new'], ['showBest', 'show_best']]) {
    if (key in b) db.prepare(`UPDATE products SET ${col} = ? WHERE id = ?`).run(b[key] === 'true' || b[key] === true ? 1 : 0, Number(id));
  }
}

function skuTaken(sku, exceptId = 0) {
  return sku && db.prepare('SELECT 1 FROM products WHERE sku = ? AND id != ?').get(sku, exceptId);
}

async function processImages(files) {
  const out = [];
  for (const f of files || []) out.push(await saveProductImage(f.buffer));
  return out;
}

const MAX_IMAGES = 30;

/**
 * Builds the final image list from `imageMeta`: a JSON array in display order of
 * {src} (keep a saved photo) or {file: n} (the n-th uploaded file), each with an optional colour.
 * Without imageMeta, falls back to `keepImages` + new uploads (older admin pages).
 */
async function buildImages(body, files, current = []) {
  const meta = json(body.imageMeta, null);
  if (!Array.isArray(meta)) {
    const keepSrc = json(body.keepImages, null);
    const kept = Array.isArray(keepSrc) ? keepSrc.map((s) => current.find((im) => im.src === s)).filter(Boolean) : current;
    return [...kept, ...(await processImages(files))].slice(0, MAX_IMAGES);
  }
  if (meta.length > MAX_IMAGES) throw bad(`A product can have up to ${MAX_IMAGES} photos.`);
  const uploaded = await processImages(files);
  const images = [], used = new Set();
  for (const m of meta) {
    if (!m || typeof m !== 'object') continue;
    let im = null;
    if (typeof m.src === 'string') im = current.find((c) => c.src === m.src);
    else if (Number.isInteger(m.file) && m.file >= 0 && m.file < uploaded.length && !used.has(m.file)) { im = uploaded[m.file]; used.add(m.file); }
    if (!im || images.some((x) => x.src === im.src)) continue;
    const color = str(m.color, { max: 40, name: 'Colour name' });
    const { src, thumb, tryon } = im;
    images.push(color ? { src, thumb, tryon, color } : { src, thumb, tryon });
  }
  // Uploaded files the page did not place (should not happen) are not kept on disk.
  deleteImageFiles(uploaded.filter((_, i) => !used.has(i)));
  return images;
}

function chooseTryOn(images, index) {
  const i = Number.isInteger(+index) ? +index : 0;
  return (images[i] || images[0])?.tryon || null;
}
/** Optional back photo for the 3D try-on; '' or -1 means none. */
function chooseBack(images, index) {
  if (index === '' || index == null || +index < 0 || !Number.isInteger(+index)) return null;
  return images[+index]?.tryon || null;
}
/** A changed front/back try-on photo makes its old cut-out stale: delete it. */
function staleCuts(existing, front, back) {
  const out = {};
  for (const [col, now] of [['try_on_cut', front], ['try_on_back_cut', back]]) {
    const was = col === 'try_on_cut' ? existing?.try_on_image : existing?.try_on_back;
    const cut = json(existing?.[col], null);
    if (cut?.src && was !== now) { deleteImageFiles([{ src: cut.src }]); out[col] = null; } else out[col] = existing?.[col] ?? null;
  }
  return out;
}

router.post('/products', upload.array('images', 20), async (req, res) => {
  const f = parseProductFields(req.body);
  if (skuTaken(f.sku)) throw bad('That SKU is already used.');
  const images = await buildImages(req.body, req.files);
  const slug = uniqueSlug(f.name);
  const r = db.prepare(`INSERT INTO products (sku, slug, name, description, category_id, price, compare_price, sizes, stock, images, try_on_image, try_on_back, garment_type, garment_style, garment_length, sleeve_length, customizable, featured, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    f.sku, slug, f.name, f.description, f.category_id, f.price, f.compare_price, f.sizes, f.stock,
    JSON.stringify(images), chooseTryOn(images, req.body.tryOnIndex), chooseBack(images, req.body.tryOnBackIndex), f.garment_type, f.garment_style, f.garment_length, f.sleeve_length, f.customizable, f.featured, f.active);
  saveHomeRows(r.lastInsertRowid, req.body);
  res.status(201).json(adminProduct(getProductById(r.lastInsertRowid)));
});

router.put('/products/:id', upload.array('images', 20), async (req, res) => {
  const id = int(req.params.id, { min: 1 });
  const existing = getProductById(id);
  if (!existing) throw new HttpError(404, 'Product not found.');
  const f = parseProductFields(req.body);
  if (skuTaken(f.sku, id)) throw bad('That SKU is already used.');
  const current = json(existing.images, []);
  const images = await buildImages(req.body, req.files, current);
  const removed = current.filter((im) => !images.some((x) => x.src === im.src));
  const slug = f.name !== existing.name ? uniqueSlug(f.name, id) : existing.slug;
  const front = chooseTryOn(images, req.body.tryOnIndex), back = chooseBack(images, req.body.tryOnBackIndex);
  const cuts = staleCuts(existing, front, back);
  db.prepare(`UPDATE products SET sku=?, slug=?, name=?, description=?, category_id=?, price=?, compare_price=?, sizes=?, stock=?, images=?, try_on_image=?, try_on_back=?, try_on_cut=?, try_on_back_cut=?, garment_type=?, garment_style=?, garment_length=?, sleeve_length=?, customizable=?, featured=?, active=?, updated_at=datetime('now') WHERE id=?`).run(
    f.sku, slug, f.name, f.description, f.category_id, f.price, f.compare_price, f.sizes, f.stock, JSON.stringify(images),
    front, back, cuts.try_on_cut, cuts.try_on_back_cut, f.garment_type, f.garment_style, f.garment_length, f.sleeve_length, f.customizable, f.featured, f.active, id);
  deleteImageFiles(removed);
  pruneColorCuts(id, images);
  saveHomeRows(id, req.body);
  res.json(adminProduct(getProductById(id)));
});

router.patch('/products/:id', (req, res) => {
  // Quick inline edits from the product table: stock / active / price
  const id = int(req.params.id, { min: 1 });
  const p = getProductById(id);
  if (!p) throw new HttpError(404, 'Product not found.');
  const b = req.body || {};
  const stock = b.stock !== undefined ? int(b.stock, { min: 0, max: 100000, name: 'Stock' }) : p.stock;
  const active = b.active !== undefined ? (b.active ? 1 : 0) : p.active;
  const price = b.price !== undefined ? rupeesToCents(b.price) : p.price;
  db.prepare(`UPDATE products SET stock=?, active=?, price=?, updated_at=datetime('now') WHERE id=?`).run(stock, active, price, id);
  res.json(adminProduct(getProductById(id)));
});

router.delete('/products/:id', (req, res) => {
  const p = getProductById(int(req.params.id, { min: 1 }));
  if (!p) throw new HttpError(404, 'Product not found.');
  db.prepare('DELETE FROM products WHERE id = ?').run(p.id);
  pruneColorCuts(p.id);
  deleteImageFiles([...json(p.images, []), ...productFabrics(p), ...[p.size_guide, p.try_on_cut, p.try_on_back_cut].map((v) => json(v, null)).filter((v) => v?.src)]);
  res.json({ ok: true });
});

// CSV import: creates or updates by SKU. Columns:
// sku,name,category,price,compare_price,sizes,stock,description,garment_type,garment_length,sleeve_length,featured,active
router.post('/products/import', csvUpload.single('file'), (req, res) => {
  if (!req.file) throw bad('Choose a CSV file.');
  const rows = parseCsv(req.file.buffer.toString('utf8'));
  if (!rows.length) throw bad('The CSV has no rows.');
  if (rows.length > 2000) throw bad('Import at most 2000 rows at a time.');
  const report = { created: 0, updated: 0, errors: [] };
  const catBySlug = (name) => {
    if (!name) return null;
    const slug = slugify(name);
    let c = db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug);
    if (!c) c = { id: Number(db.prepare('INSERT INTO categories (name, slug) VALUES (?, ?)').run(name.slice(0, 60), slug).lastInsertRowid) };
    return c.id;
  };
  tx(() => {
    rows.forEach((r, i) => {
      try {
        const f = parseProductFields({
          name: r.name, sku: r.sku, description: r.description, price: r.price, comparePrice: r.compare_price,
          sizes: r.sizes, stock: r.stock || 0, garmentType: r.garment_type || 'dress', garmentLength: r.garment_length,
          sleeveLength: r.sleeve_length, featured: /^(1|yes|true)$/i.test(r.featured || '') ? 'true' : 'false',
          active: /^(0|no|false)$/i.test(r.active || '') ? 'false' : 'true', customizable: /^(0|no|false)$/i.test(r.customizable || '') ? 'false' : 'true',
        });
        f.category_id = catBySlug(str(r.category, { max: 60 }));
        const existing = f.sku && db.prepare('SELECT id, name, slug FROM products WHERE sku = ?').get(f.sku);
        if (existing) {
          db.prepare(`UPDATE products SET name=?, description=?, category_id=?, price=?, compare_price=?, sizes=?, stock=?, garment_type=?, garment_length=?, sleeve_length=?, customizable=?, featured=?, active=?, updated_at=datetime('now') WHERE id=?`)
            .run(f.name, f.description, f.category_id, f.price, f.compare_price, f.sizes, f.stock, f.garment_type, f.garment_length, f.sleeve_length, f.customizable, f.featured, f.active, existing.id);
          report.updated++;
        } else {
          db.prepare(`INSERT INTO products (sku, slug, name, description, category_id, price, compare_price, sizes, stock, garment_type, garment_length, sleeve_length, customizable, featured, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(f.sku, uniqueSlug(f.name), f.name, f.description, f.category_id, f.price, f.compare_price, f.sizes, f.stock, f.garment_type, f.garment_length, f.sleeve_length, f.customizable, f.featured, f.active);
          report.created++;
        }
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        report.errors.push(`Row ${i + 2}: ${e.message}`);
      }
    });
  });
  res.json(report);
});

router.get('/products-export.csv', (req, res) => {
  const rows = db.prepare(`SELECT p.*, c.name AS category FROM products p LEFT JOIN categories c ON c.id = p.category_id ORDER BY p.id`).all();
  const cols = ['sku', 'name', 'category', 'price', 'compare_price', 'sizes', 'stock', 'description', 'garment_type', 'garment_length', 'sleeve_length', 'featured', 'active'];
  const lines = [cols.join(',')].concat(rows.map((p) => [p.sku, p.name, p.category, p.price / 100, p.compare_price ? p.compare_price / 100 : '', json(p.sizes, []).join('|'), p.stock, p.description, p.garment_type, p.garment_length ?? '', p.sleeve_length ?? '', p.featured, p.active].map(csvCell).join(',')));
  res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', 'attachment; filename="products.csv"').send('﻿' + lines.join('\r\n'));
});

// Bulk images: file names like "TT1023.jpg", "TT1023-2.jpg" attach to product SKU TT1023.
router.post('/products/bulk-images', bulkUpload.array('images', 60), async (req, res) => {
  const report = { attached: 0, errors: [] };
  const groups = new Map();
  for (const f of req.files || []) {
    const base = f.originalname.replace(/\.[^.]+$/, '');
    const m = base.match(/^(.+?)(?:[-_ ](\d{1,2}))?$/);
    const sku = m[1].trim(), n = m[2] ? +m[2] : 1;
    if (!groups.has(sku)) groups.set(sku, []);
    groups.get(sku).push({ n, f });
  }
  for (const [sku, list] of groups) {
    const p = db.prepare('SELECT id, images, try_on_image FROM products WHERE sku = ?').get(sku);
    if (!p) { report.errors.push(`${sku}: no product with this SKU`); continue; }
    list.sort((a, b) => a.n - b.n);
    const images = json(p.images, []);
    for (const { f } of list) {
      try { images.push(await saveProductImage(f.buffer)); report.attached++; }
      catch (e) { report.errors.push(`${f.originalname}: ${e.message}`); }
    }
    db.prepare(`UPDATE products SET images = ?, try_on_image = COALESCE(try_on_image, ?), updated_at = datetime('now') WHERE id = ?`)
      .run(JSON.stringify(images.slice(0, MAX_IMAGES)), images[0]?.tryon || null, p.id);
  }
  res.json(report);
});

/* ---------------- Orders ---------------- */

router.get('/orders', (req, res) => {
  const where = [], args = [];
  const status = str(req.query.status, { max: 30 });
  if (status && ORDER_STATUSES.includes(status)) { where.push('status = ?'); args.push(status); }
  else if (req.query.status !== 'all') where.push(`status != 'pending_payment'`);
  const q = str(req.query.q, { max: 80 });
  if (q) { where.push('(order_no LIKE ? OR customer LIKE ?)'); args.push(`%${q}%`, `%${q}%`); }
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) n FROM orders ${w}`).get(...args).n;
  const rows = db.prepare(`SELECT * FROM orders ${w} ORDER BY id DESC LIMIT 30 OFFSET ?`).all(...args, (page - 1) * 30).map(hydrate);
  res.json({ total, page, pages: Math.max(1, Math.ceil(total / 30)), orders: rows.map(({ access_token, ...o }) => withPhotos(o)) });
});

// Photos for the order screens: the picture saved with the order, else the product's current one (same colour
// if it has one). Gift pack pieces get their own. `photo` = small, `photoFull` = large, both from /uploads only.
function withPhotos(o) {
  const cache = new Map();
  const productPhotos = (id) => {
    if (!cache.has(id)) cache.set(id, json(db.prepare('SELECT images FROM products WHERE id = ?').get(Number(id))?.images, []));
    return cache.get(id);
  };
  const local = (u) => (typeof u === 'string' && u.startsWith('/uploads/') ? u : null);
  const pick = (productId, color, saved) => {
    const photos = productId ? productPhotos(productId) : [];
    const match = (saved && photos.find((im) => im.thumb === saved || im.src === saved))
      || (color && photos.find((im) => im.color === color)) || photos[0];
    const photo = local(saved) || local(match?.thumb) || local(match?.src);
    return photo ? { photo, photoFull: local(match?.src) || photo } : {};
  };
  o.items = o.items.map((it) => {
    const pieces = (it.pack?.items || []).map((x) => ({ ...x, ...pick(x.productId, x.color, null) }));
    const own = pick(it.productId, it.color, it.image);
    const cover = own.photo ? own : pieces.find((x) => x.photo) || {};
    return { ...it, ...(cover.photo ? { photo: cover.photo, photoFull: cover.photoFull } : {}), ...(it.pack ? { pack: { ...it.pack, items: pieces } } : {}) };
  });
  return o;
}

function orderOr404(no) {
  const o = getOrder(no);
  if (!o) throw new HttpError(404, 'Order not found.');
  return o;
}

router.get('/orders/:no', (req, res) => {
  const { access_token, ...o } = withPhotos(orderOr404(req.params.no));
  o.events = db.prepare('SELECT provider, verified, payload, created_at FROM payment_events WHERE order_no = ? ORDER BY id').all(o.order_no);
  res.json(o);
});

// Excel report of the orders in a day / month / year / all time (customer details inside: admin only, never cached).
router.get('/orders-report.xlsx', (req, res) => {
  const { file, filename } = orderReport(String(req.query.period || ''), String(req.query.value || ''));
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
  }).send(file);
});
// The years that have orders, for the report picker.
router.get('/orders-report/years', (req, res) => {
  const r = db.prepare(`SELECT MIN(created_at) a, MAX(created_at) z FROM orders WHERE status != 'pending_payment'`).get();
  const now = new Date(Date.now() + 330 * 60000).getUTCFullYear();
  const first = r.a ? Math.min(now, Number(r.a.slice(0, 4))) : now;
  res.json({ years: Array.from({ length: now - first + 1 }, (_, i) => now - i) });
});

// Courier names used before, for the suggestions list on the order page.
router.get('/couriers', (req, res) => {
  res.json({ couriers: db.prepare(`SELECT courier, MAX(id) last FROM orders WHERE courier IS NOT NULL AND courier != '' GROUP BY courier ORDER BY last DESC LIMIT 20`).all().map((r) => r.courier) });
});

/**
 * Change an order's stage. "shipped" needs the courier name (tracking number and link optional);
 * with notify: true the customer is emailed the "handed to courier" message.
 */
router.patch('/orders/:no', async (req, res) => {
  const o = orderOr404(req.params.no);
  const b = req.body || {};
  const status = str(b.status, { max: 30 });
  if (!ORDER_STATUSES.includes(status)) throw bad('Invalid status.');
  if (status === 'paid' && o.payment_status !== 'paid') throw bad('Payment status comes from the payment gateway. It cannot be set to paid manually.');
  if (FULFILMENT_STATUSES.includes(status) && o.payment_status !== 'paid') throw bad('This order is not paid yet, so it cannot be prepared or shipped.');
  let courier = o.courier || '', trackingNo = o.tracking_no || '', trackingUrl = o.tracking_url || '';
  if ('courier' in b) courier = str(b.courier, { max: 60, name: 'Courier' });
  if ('trackingNo' in b) {
    trackingNo = str(b.trackingNo, { max: 60, name: 'Tracking number' });
    if (trackingNo && !/^[A-Za-z0-9][A-Za-z0-9 ./_-]*$/.test(trackingNo)) throw bad('Tracking number can only have letters, numbers, spaces and - / . _');
  }
  if ('trackingUrl' in b) {
    trackingUrl = str(b.trackingUrl, { max: 300, name: 'Tracking link' });
    if (trackingUrl) {
      let u; try { u = new URL(trackingUrl); } catch { u = null; }
      if (!u || u.protocol !== 'https:') throw bad('Tracking link must be a full https:// link.');
      trackingUrl = u.href;
    }
  }
  if (status === 'shipped' && !courier) throw bad('Enter the courier company to mark this order as handed to the courier.');
  const shippedNow = status === 'shipped' && o.status !== 'shipped';
  db.prepare(`UPDATE orders SET status = ?, courier = ?, tracking_no = ?, tracking_url = ?, shipped_at = CASE WHEN ? THEN datetime('now') ELSE shipped_at END, updated_at = datetime('now') WHERE id = ?`)
    .run(status, courier || null, trackingNo || null, trackingUrl || null, shippedNow ? 1 : 0, o.id);
  let mail = null;
  if (b.notify && ['shipped', 'delivered'].includes(status) && courier) mail = await sendCustomerMail('shipped', getOrder(o.order_no), { force: true });
  res.json({ ok: true, mail });
});

// What the customer would get, using this order and the courier details being typed (nothing is saved).
router.post('/orders/:no/customer-mail/preview', (req, res) => {
  const o = orderOr404(req.params.no);
  const kind = String(req.body?.kind || '');
  if (!CUSTOMER_MAIL_KINDS.includes(kind)) throw bad('Unknown email.');
  const b = req.body || {};
  const draft = { ...o, courier: str(b.courier ?? o.courier, { max: 60 }), tracking_no: str(b.trackingNo ?? o.tracking_no, { max: 60 }), tracking_url: /^https:\/\//.test(String(b.trackingUrl || '')) ? str(b.trackingUrl, { max: 300 }) : '' };
  const { subject, text } = renderCustomerMail(kind, draft);
  res.json({ to: o.customer?.email || '', subject, text });
});

// Send (or resend) a customer email for this order.
router.post('/orders/:no/customer-mail', async (req, res) => {
  const o = orderOr404(req.params.no);
  const kind = String(req.body?.kind || '');
  if (!CUSTOMER_MAIL_KINDS.includes(kind)) throw bad('Unknown email.');
  if (o.payment_status !== 'paid') throw bad('This order is not paid yet.');
  if (kind === 'shipped' && !o.courier) throw bad('Add the courier first.');
  res.json({ status: await sendCustomerMail(kind, o, { force: true }) });
});

router.get('/orders/:no/pdf', async (req, res) => {
  const o = orderOr404(req.params.no);
  const buf = await invoiceFor(o);
  const mode = req.query.download ? 'attachment' : 'inline';
  res.set('Content-Type', 'application/pdf').set('Cache-Control', 'private, no-store')
    .set('Content-Disposition', `${mode}; filename="Order-${o.order_no}.pdf"`).send(buf);
});

router.post('/orders/:no/email', async (req, res) => {
  const o = orderOr404(req.params.no);
  res.json({ status: await notifyOwner(o) });
});

/* ---------------- Settings ---------------- */
/* Customer accounts: search, and a one-time password reset link to send the customer (e.g. on WhatsApp). */
router.get('/customers', (req, res) => res.json({ customers: listCustomers(str(req.query.q, { max: 80 })) }));
router.post('/customers/reset-link', (req, res) => res.json({ link: createResetLink(str(req.body?.email, { max: 120, required: true, name: 'Email' })) }));

router.get('/settings', (req, res) => res.json({
  ...getSettings(), customerMails: customerMails(),
  _chat: { keySet: chatConfigured() },
  _mail: { ready: mailReady(), alertTo: orderAlertTo(), defaults: DEFAULT_CUSTOMER_MAILS, placeholders: MAIL_PLACEHOLDERS },
}));

// Preview a customer email (saved or unsaved wording) with a made-up order, and optionally send it to the owner.
const SAMPLE_ORDER = {
  order_no: 'TT-SAMPLE', access_token: 'sample', total: 540000, subtotal: 500000, shipping: 40000,
  customer: { firstName: 'Nethmi', lastName: 'Perera', email: '', address: 'No. 12, Flower Road', city: 'Colombo 07', district: 'Colombo' },
  items: [{ name: 'Linen Wrap Dress', color: 'Sage', size: 'M', qty: 1 }, { name: 'Satin Slip Skirt', color: 'Black', size: 'S', qty: 1 }],
  courier: 'Domex', tracking_no: 'DX123456789', tracking_url: '',
};
router.post('/settings/customer-mail/preview', async (req, res) => {
  const kind = String(req.body?.kind || '');
  if (!CUSTOMER_MAIL_KINDS.includes(kind)) throw bad('Unknown email.');
  const t = cleanCustomerMails({ [kind]: req.body })[kind];
  const d = DEFAULT_CUSTOMER_MAILS[kind];
  const mail = renderCustomerMail(kind, SAMPLE_ORDER, { subject: t.subject || d.subject, body: t.body || d.body });
  if (!req.body?.send) return res.json(mail);
  const to = orderAlertTo();
  if (!mailReady()) throw bad('Email is not set up on the server yet.');
  if (!to) throw bad('Add an order alert email first.');
  await sendMail({ to, subject: `[Sample] ${mail.subject}`, text: mail.text, html: mail.html });
  res.json({ sentTo: to });
});

router.put('/settings', (req, res) => {
  const b = req.body || {};
  const patch = {};
  for (const k of ['storeName', 'tagline', 'contactEmail', 'address', 'legalName']) if (k in b) patch[k] = str(b[k], { max: 200, name: k });
  if ('businessReg' in b) patch.businessReg = str(b.businessReg, { max: 40, name: 'Business registration number' });
  if ('announcement' in b) patch.announcement = str(b.announcement, { max: 600, name: 'Announcement' });
  if ('announcementColor' in b) {
    if (!['black', 'red', 'yellow', 'white', 'custom'].includes(b.announcementColor)) throw bad('Choose a colour for the announcement bar.');
    patch.announcementColor = b.announcementColor;
  }
  if ('saleEndsAt' in b) {
    const v = String(b.saleEndsAt || '').trim();
    if (v && !(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}:00+05:30`)))) throw bad('Choose the date and time the sale ends.');
    patch.saleEndsAt = v;
  }
  for (const k of ['announcementBg', 'announcementText']) if (k in b) {
    if (!/^#[0-9a-f]{6}$/i.test(String(b[k]))) throw bad('Custom colours must look like #1a2b3c.');
    patch[k] = String(b[k]).toLowerCase();
  }
  for (const k of ['facebook', 'instagram', 'tiktok']) if (k in b) {
    const v = str(b[k], { max: 300, name: k });
    if (v && !/^https:\/\//.test(v)) throw bad(`${k} link must start with https://`);
    patch[k] = v;
  }
  if ('heroMode' in b) patch.heroMode = b.heroMode === 'images' ? 'images' : 'video';
  if ('heroLink' in b) {
    const v = str(b.heroLink, { max: 200 });
    if (v && !sitePath(v)) throw bad('Banner link must be a site path like /shop');
    patch.heroLink = v || '/shop';
  }
  if ('contactPhone' in b) patch.contactPhone = str(b.contactPhone, { max: 30 });
  if ('orderEmail' in b) {
    const v = str(b.orderEmail, { max: 120 }).toLowerCase();
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw bad('Order alert email does not look like an email address.');
    patch.orderEmail = v;
  }
  if ('customerMails' in b) patch.customerMails = cleanCustomerMails(b.customerMails);
  if ('ownerWhatsapp' in b) {
    const v = str(b.ownerWhatsapp, { max: 20 });
    if (v && !normalizeSriLankaPhone(v)) throw bad('Owner WhatsApp must be a Sri Lankan mobile number, e.g. 0771234567.');
    patch.ownerWhatsapp = v ? normalizeSriLankaPhone(v) : '';
  }
  // Seasonal effects: on/off + first and last day (YYYY-MM-DD, Sri Lanka); "yearly" repeats them every year.
  const season = (v, what) => {
    const day = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(Date.parse(`${d}T00:00:00+05:30`));
    if (!day(v?.from) || !day(v?.to)) throw bad(`${what}: choose the first and last day.`);
    if (!v.yearly && v.from > v.to) throw bad(`${what}: the last day must be on or after the first day.`);
    return { on: !!v.on, from: v.from, to: v.to, yearly: !!v.yearly };
  };
  if ('snow' in b) patch.snow = { ...season(b.snow, 'Snow'), amount: b.snow.amount === 'medium' ? 'medium' : 'light', hat: b.snow.hat !== false };
  if ('newYear' in b) patch.newYear = season(b.newYear, 'New Year fireworks');
  if ('chatbot' in b) patch.chatbot = { on: b.chatbot?.on !== false };
  if ('shippingFee' in b) patch.shippingFee = int(b.shippingFee, { min: 0, max: 100000, name: 'Delivery fee' });
  if ('freeShippingOver' in b) patch.freeShippingOver = int(b.freeShippingOver, { min: 0, max: 10000000, name: 'Free delivery threshold' });
  // Delivery fee per district (Admin → Delivery). Empty = that district pays the standard fee.
  if ('districtFees' in b) {
    if (!b.districtFees || typeof b.districtFees !== 'object' || Array.isArray(b.districtFees)) throw bad('District fees are missing.');
    const fees = {};
    for (const [d, v] of Object.entries(b.districtFees)) {
      if (!DISTRICTS.includes(d)) throw bad(`Unknown district: ${String(d).slice(0, 40)}`);
      if (v === '' || v === null || v === undefined) continue;
      fees[d] = int(v, { min: 0, max: 100000, name: `Delivery fee for ${d}` });
    }
    patch.districtFees = fees;
  }
  if ('exchangeDays' in b) patch.exchangeDays = int(b.exchangeDays, { min: 0, max: 60, name: 'Exchange days' });
  saveSettings(patch);
  res.json(getSettings());
});

/* Shop policies: plain text in a small safe format (see lib/policies.js); rendered with every character escaped. */
const policyKey = (k) => { if (!Object.hasOwn(POLICIES, k)) throw new HttpError(404, 'Not found.'); return k; };
const policyText = (v) => {
  if (typeof v !== 'string') throw bad('Policy text is missing.');
  const t = str(v, { max: MAX_POLICY_CHARS, name: 'Policy text' });
  if (!t) throw bad('Policy text can’t be empty. Use “Reset to default” to bring back the original.');
  return t;
};
router.get('/policies', (req, res) => {
  const s = getSettings();
  res.json({
    policies: Object.keys(POLICIES).map((k) => getPolicy(k, s)),
    placeholders: Object.entries(PLACEHOLDERS).map(([k, [label]]) => ({ key: k, label })),
    maxChars: MAX_POLICY_CHARS,
  });
});
router.post('/policies/preview', (req, res) => res.json({ html: renderPolicy(policyText(req.body?.text)) }));
router.put('/policies/:key', (req, res) => {
  const key = policyKey(req.params.key);
  savePolicy(key, policyText(req.body?.text));
  console.log(`[admin] ${req.admin.username} updated policy "${key}"`);
  res.json(getPolicy(key));
});
router.delete('/policies/:key', (req, res) => {
  const key = policyKey(req.params.key);
  resetPolicy(key);
  console.log(`[admin] ${req.admin.username} reset policy "${key}" to default`);
  res.json(getPolicy(key));
});

/* ---------- Homepage hero: built-in video, or the owner's own image / video slides ---------- */
const heroState = () => { const s = getSettings(); return { mode: s.heroMode === 'images' ? 'slides' : 'video', slides: heroSlides(s), maxSlides: MAX_SLIDES, maxVideoMB: MAX_VIDEO_BYTES / 1048576 }; };
const heroFields = [{ name: 'media', maxCount: 1 }, { name: 'mobileMedia', maxCount: 1 }, { name: 'poster', maxCount: 1 }, { name: 'mobilePoster', maxCount: 1 }];
const dim = (v) => { const n = Number.parseInt(v, 10); return Number.isInteger(n) && n > 0 && n <= 10000 ? n : 0; };

router.get('/hero', (req, res) => res.json(heroState()));

router.put('/hero/mode', (req, res) => {
  const mode = req.body?.mode;
  if (mode !== 'video' && mode !== 'slides') throw bad('Choose what to show.');
  if (mode === 'slides' && !heroSlides(getSettings()).length) throw bad('Add at least one slide first.');
  saveSettings({ heroMode: mode === 'slides' ? 'images' : 'video' });
  console.log(`[admin] ${req.admin.username} set the homepage hero to ${mode}`);
  res.json(heroState());
});

// Add (no :id) or edit a slide. Files left out are kept; a new type needs a new main file.
router.post(['/hero/slides', '/hero/slides/:id'], heroUpload.fields(heroFields), async (req, res) => {
  const slides = heroSlides(getSettings());
  const idx = req.params.id ? slides.findIndex((x) => x.id === req.params.id) : -1;
  if (req.params.id && idx === -1) throw new HttpError(404, 'That slide no longer exists.');
  if (!req.params.id && slides.length >= MAX_SLIDES) throw bad(`Up to ${MAX_SLIDES} slides.`);
  const old = idx >= 0 ? slides[idx] : null;
  const type = req.body.type === 'video' ? 'video' : req.body.type === 'image' ? 'image' : null;
  if (!type) throw bad('Choose image or video.');
  const f = (k) => req.files?.[k]?.[0];
  const sameType = old?.type === type;
  if (!f('media') && !sameType) throw bad(type === 'video' ? 'Choose the video.' : 'Choose the image.');
  const link = str(req.body.link, { max: 200 });
  if (link && !sitePath(link)) throw bad('Link must be a site path like /shop');
  const slide = {
    id: old?.id && !old.id.startsWith('old') ? old.id : randomToken(6), type,
    desktop: sameType ? old.desktop : null, mobile: sameType ? old.mobile : null,
    title: str(req.body.title, { max: 80, name: 'Title' }), subtitle: str(req.body.subtitle, { max: 140, name: 'Subtitle' }),
    link, alt: str(req.body.alt, { max: 160, name: 'Description' }),
  };
  const made = [];
  try {
    const save = async (fileKey, posterKey, phone) => {
      const file = f(fileKey);
      if (!file) return null;
      if (type === 'image') { const im = await saveHeroImage(file.buffer, phone); made.push(im.src); return im; }
      const src = saveHeroVideo(file.buffer); made.push(src);
      const pf = f(posterKey);
      const poster = pf ? await saveHeroPoster(pf.buffer) : ''; if (poster) made.push(poster);
      return { src, poster, width: dim(req.body[`${fileKey}Width`]), height: dim(req.body[`${fileKey}Height`]) };
    };
    const d = await save('media', 'poster', false);
    const m = await save('mobileMedia', 'mobilePoster', true);
    if (d) slide.desktop = d;
    if (m) slide.mobile = m;
    else if (req.body.removeMobile === 'true') slide.mobile = null;
  } catch (e) { deleteHeroFiles(made); throw e; }
  // Uploads take a while: place the slide in the list as it is now, not as it was when the request started.
  const next = heroSlides(getSettings());
  const at = old ? next.findIndex((x) => x.id === old.id) : -1;
  if ((old && at === -1) || (!old && next.length >= MAX_SLIDES)) { deleteHeroFiles(made); throw bad('The slides changed meanwhile. Reload the page and try again.'); }
  if (old) next[at] = slide; else next.push(slide);
  saveSettings({ hero: next.map(({ legacy, ...x }) => x) });
  if (old) { const keep = new Set(heroFiles(slide)); deleteHeroFiles(heroFiles(old).filter((p) => !keep.has(p))); }
  console.log(`[admin] ${req.admin.username} ${old ? 'updated' : 'added'} a homepage ${type} slide`);
  res.json(heroState());
});

router.delete('/hero/slides/:id', (req, res) => {
  const slides = heroSlides(getSettings());
  const old = slides.find((x) => x.id === req.params.id);
  if (!old) throw new HttpError(404, 'That slide no longer exists.');
  const next = slides.filter((x) => x !== old);
  const patch = { hero: next.map(({ legacy, ...x }) => x) };
  if (!next.length) patch.heroMode = 'video'; // nothing left to show: back to the built-in video
  saveSettings(patch);
  deleteHeroFiles(heroFiles(old));
  console.log(`[admin] ${req.admin.username} removed a homepage slide`);
  res.json(heroState());
});

router.put('/hero/order', (req, res) => {
  const slides = heroSlides(getSettings());
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || ids.length !== slides.length || new Set(ids).size !== ids.length) throw bad('Reload the page and try again.');
  const byId = new Map(slides.map((x) => [x.id, x]));
  if (!ids.every((id) => byId.has(id))) throw bad('Reload the page and try again.');
  saveSettings({ hero: ids.map((id) => byId.get(id)).map(({ legacy, ...x }) => x) });
  res.json(heroState());
});

// Full-width homepage banner. Send `image` (desktop) and/or `mobileImage`; omitted files are kept.
router.post('/settings/banner', upload.fields([{ name: 'image', maxCount: 1 }, { name: 'mobileImage', maxCount: 1 }]), async (req, res) => {
  const old = getSettings().banner || null;
  const desktopFile = req.files?.image?.[0], mobileFile = req.files?.mobileImage?.[0];
  if (!desktopFile && !old?.src) throw bad('Choose the banner image.');
  const link = str(req.body.link, { max: 200 });
  if (link && !sitePath(link)) throw bad('Banner link must be a site path like /shop');
  const removeMobile = req.body.removeMobile === 'true';
  const next = { ...(old || {}), link, alt: str(req.body.alt, { max: 160, name: 'Image description' }) };
  const dropped = [];
  if (desktopFile) {
    const d = await saveBannerImage(desktopFile.buffer, { maxWidth: 2400, minWidth: 1200 });
    if (old?.src) dropped.push({ src: old.src });
    Object.assign(next, { src: d.src, width: d.width, height: d.height });
  }
  if (mobileFile) {
    const m = await saveBannerImage(mobileFile.buffer, { maxWidth: 1200, minWidth: 600 });
    if (old?.mobileSrc) dropped.push({ src: old.mobileSrc });
    Object.assign(next, { mobileSrc: m.src, mobileWidth: m.width, mobileHeight: m.height });
  } else if (removeMobile && old?.mobileSrc) {
    dropped.push({ src: old.mobileSrc });
    delete next.mobileSrc; delete next.mobileWidth; delete next.mobileHeight;
  }
  saveSettings({ banner: next });
  deleteImageFiles(dropped);
  res.json(getSettings());
});

// Women menu pictures: 3 slots. Picture, label and link each fall back to the built-in one when left out.
const menuSlot = (v) => int(v, { min: 0, max: 2, name: 'Picture' });
const menuTiles = () => { const t = getSettings().menuTiles; return [0, 1, 2].map((i) => (Array.isArray(t) && t[i]) || null); };
router.post('/settings/menu-tiles/:slot', upload.single('image'), async (req, res) => {
  const i = menuSlot(req.params.slot);
  const link = str(req.body.link, { max: 200 });
  if (link && !sitePath(link)) throw bad('Link must be a site path like /shop');
  const label = str(req.body.label, { max: 40, name: 'Label' });
  const tiles = menuTiles();
  const old = tiles[i];
  const src = req.file ? await saveMenuImage(req.file.buffer) : old?.src || '';
  tiles[i] = src || label || link ? { src, label, link } : null;
  saveSettings({ menuTiles: tiles });
  if (req.file && old?.src) deleteImageFiles([{ src: old.src }]);
  console.log(`[admin] ${req.admin.username} updated menu picture ${i + 1}`);
  res.json(getSettings());
});
router.delete('/settings/menu-tiles/:slot', (req, res) => {
  const i = menuSlot(req.params.slot);
  const tiles = menuTiles();
  if (tiles[i]?.src) deleteImageFiles([{ src: tiles[i].src }]);
  tiles[i] = null;
  saveSettings({ menuTiles: tiles });
  console.log(`[admin] ${req.admin.username} reset menu picture ${i + 1}`);
  res.json(getSettings());
});

router.delete('/settings/banner', (req, res) => {
  const b = getSettings().banner;
  if (b) deleteImageFiles([{ src: b.src }, { src: b.mobileSrc }]);
  saveSettings({ banner: null });
  res.json(getSettings());
});

// Sale lookbook looks. POST with `index` updates that look; without it adds a new one.
const MAX_LOOKS = 8, MAX_LOOK_ITEMS = 4;
router.post('/settings/looks', upload.single('image'), async (req, res) => {
  const looks = Array.isArray(getSettings().looks) ? [...getSettings().looks] : [];
  const has = req.body.index !== undefined && req.body.index !== '';
  const index = has ? int(req.body.index, { min: 0, max: MAX_LOOKS - 1, name: 'Look' }) : looks.length;
  if (has && !looks[index]) throw bad('That look no longer exists.');
  if (!has && looks.length >= MAX_LOOKS) throw bad(`Up to ${MAX_LOOKS} looks.`);
  let ids;
  try { ids = JSON.parse(req.body.productIds || '[]'); } catch { throw bad('Choose the pieces in this look.'); }
  if (!Array.isArray(ids)) throw bad('Choose the pieces in this look.');
  ids = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) throw bad('Choose at least one sale item for this look.');
  if (ids.length > MAX_LOOK_ITEMS) throw bad(`Up to ${MAX_LOOK_ITEMS} items in a look.`);
  for (const id of ids) {
    const p = getProductById(id);
    if (!p) throw bad('One of the chosen products no longer exists.');
    if (!(p.compare_price > p.price)) throw bad(`${p.name} is not on sale. Set a "Compare at" price above the price first.`);
  }
  const old = looks[index] || {};
  const next = { title: str(req.body.title, { max: 80, name: 'Look title' }), image: old.image || null, productIds: ids };
  if (req.file) {
    const im = await saveBannerImage(req.file.buffer, { maxWidth: 1200, minWidth: 300 });
    if (old.image?.src) deleteImageFiles([{ src: old.image.src }]);
    next.image = im;
  } else if (req.body.removeImage === 'true' && old.image?.src) {
    deleteImageFiles([{ src: old.image.src }]); next.image = null;
  }
  looks[index] = next;
  saveSettings({ looks });
  res.json(getSettings());
});

// 3D try-on cut-outs (garment only, made in the admin browser) for a product's front / back try-on photo.
router.post('/products/:id/tryon-cut/:side', upload.single('image'), async (req, res) => {
  const id = int(req.params.id, { min: 1, name: 'Product' });
  const col = { front: 'try_on_cut', back: 'try_on_back_cut' }[req.params.side];
  if (!col) throw bad('Unknown side.');
  const p = getProductById(id);
  if (!p) throw new HttpError(404, 'Product not found.');
  if (!req.file) throw bad('Choose the cut-out image.');
  const im = await saveBannerImage(req.file.buffer, { maxWidth: 1200, minWidth: 150 });
  const old = json(p[col], null);
  if (old?.src) deleteImageFiles([{ src: old.src }]);
  db.prepare(`UPDATE products SET ${col} = ?, updated_at = datetime('now') WHERE id = ?`).run(JSON.stringify(im), id);
  res.json(adminProduct(getProductById(id)));
});

// Fabrics for one product: cloth the shop has for this design (made to order in it). Name + photo each.
const fabricProduct = (req) => {
  const p = getProductById(int(req.params.id, { min: 1, name: 'Product' }));
  if (!p) throw new HttpError(404, 'Product not found.');
  return p;
};
const saveFabrics = (p, list) => {
  db.prepare(`UPDATE products SET fabrics = ?, updated_at = datetime('now') WHERE id = ?`).run(JSON.stringify(list), p.id);
  return adminProduct(getProductById(p.id));
};
router.post('/products/:id/fabrics', upload.single('image'), async (req, res) => {
  const p = fabricProduct(req);
  const name = str(req.body?.name, { max: 60, required: true, name: 'Fabric name' });
  const list = productFabrics(p);
  if (list.length >= MAX_FABRICS) throw bad(`Up to ${MAX_FABRICS} fabrics per product.`);
  if (list.some((f) => f.name.toLowerCase() === name.toLowerCase())) throw bad('A fabric with this name is already added.');
  if (!req.file) throw bad('Choose a photo of the fabric.');
  const im = await saveFabricImage(req.file.buffer);
  try { res.json(saveFabrics(p, [...list, { id: randomToken(6), name, ...im }])); }
  catch (e) { deleteImageFiles([im]); throw e; }
});
router.put('/products/:id/fabrics/:fid', (req, res) => {
  const p = fabricProduct(req);
  const list = productFabrics(p);
  const i = list.findIndex((f) => f.id === req.params.fid);
  if (i < 0) throw new HttpError(404, 'Fabric not found.');
  const b = req.body || {};
  if ('name' in b) {
    const name = str(b.name, { max: 60, required: true, name: 'Fabric name' });
    if (list.some((f, j) => j !== i && f.name.toLowerCase() === name.toLowerCase())) throw bad('A fabric with this name is already added.');
    list[i] = { ...list[i], name };
  }
  if (b.move === -1 || b.move === 1) {
    const j = i + b.move;
    if (list[j]) [list[i], list[j]] = [list[j], list[i]];
  }
  res.json(saveFabrics(p, list));
});
router.delete('/products/:id/fabrics/:fid', (req, res) => {
  const p = fabricProduct(req);
  const list = productFabrics(p);
  const f = list.find((x) => x.id === req.params.fid);
  if (!f) throw new HttpError(404, 'Fabric not found.');
  const out = saveFabrics(p, list.filter((x) => x !== f));
  deleteImageFiles([f]);
  res.json(out);
});

// Size guide image for one product (a measurement chart photo), shown in the product page's Size guide.
router.post('/products/:id/size-guide', upload.single('image'), async (req, res) => {
  const p = getProductById(int(req.params.id, { min: 1, name: 'Product' }));
  if (!p) throw new HttpError(404, 'Product not found.');
  if (!req.file) throw bad('Choose the size guide image.');
  const im = await saveBannerImage(req.file.buffer, { maxWidth: 1600, minWidth: 300 });
  const old = json(p.size_guide, null);
  if (old?.src) deleteImageFiles([{ src: old.src }]);
  db.prepare(`UPDATE products SET size_guide = ?, updated_at = datetime('now') WHERE id = ?`).run(JSON.stringify(im), p.id);
  res.json(adminProduct(getProductById(p.id)));
});

router.delete('/products/:id/size-guide', (req, res) => {
  const p = getProductById(int(req.params.id, { min: 1, name: 'Product' }));
  if (!p) throw new HttpError(404, 'Product not found.');
  const old = json(p.size_guide, null);
  if (old?.src) deleteImageFiles([{ src: old.src }]);
  db.prepare(`UPDATE products SET size_guide = NULL, updated_at = datetime('now') WHERE id = ?`).run(p.id);
  res.json(adminProduct(getProductById(p.id)));
});

// Garment cut-out (transparent PNG/WebP of just the clothes) for one product.
router.post('/settings/cutouts/:id', upload.single('image'), async (req, res) => {
  const id = int(req.params.id, { min: 1, name: 'Product' });
  if (!getProductById(id)) throw bad('Product not found.');
  if (!req.file) throw bad('Choose the cut-out image.');
  const cutouts = { ...(getSettings().cutouts || {}) };
  const im = await saveBannerImage(req.file.buffer, { maxWidth: 900, minWidth: 150 });
  if (cutouts[id]?.src) deleteImageFiles([{ src: cutouts[id].src }]);
  cutouts[id] = im;
  saveSettings({ cutouts });
  res.json(getSettings());
});

// Clothes-only picture of one colour of a design (made automatically in the admin from that colour's first photo).
router.post('/products/:id/color-cut', upload.single('image'), async (req, res) => {
  const id = int(req.params.id, { min: 1, name: 'Product' });
  const p = getProductById(id);
  if (!p) throw new HttpError(404, 'Product not found.');
  if (!req.file) throw bad('Choose the cut-out image.');
  const images = json(p.images, []);
  const color = str(req.body?.color, { max: 40, required: true, name: 'Colour' });
  if (!productColors(images).some((c) => c.name === color)) throw bad('That colour is not on this product.');
  const im = await saveBannerImage(req.file.buffer, { maxWidth: 900, minWidth: 150 });
  const all = { ...(getSettings().colorCutouts || {}) }, cuts = { ...(all[id] || {}) };
  if (cuts[color]?.src) deleteImageFiles([{ src: cuts[color].src }]);
  cuts[color] = { ...im, from: images.find((x) => x.color === color).src };
  all[id] = cuts;
  saveSettings({ colorCutouts: all });
  res.json(adminProduct(getProductById(id)));
});

// AI model files for the in-browser automatic cut-out (admin only; large, so cached privately).
router.get('/cutout-models/:name', async (req, res) => {
  const file = await modelPath(String(req.params.name));
  res.set('Cache-Control', 'private, max-age=2592000, immutable');
  res.sendFile(file, { headers: { 'Content-Type': 'application/octet-stream' } });
});

router.delete('/settings/cutouts/:id', (req, res) => {
  const id = int(req.params.id, { min: 1, name: 'Product' });
  const cutouts = { ...(getSettings().cutouts || {}) };
  if (cutouts[id]?.src) deleteImageFiles([{ src: cutouts[id].src }]);
  delete cutouts[id];
  saveSettings({ cutouts });
  res.json(getSettings());
});

router.post('/settings/looks/:index/move', (req, res) => {
  const looks = [...(getSettings().looks || [])];
  const i = int(req.params.index, { min: 0, max: MAX_LOOKS - 1 }), j = i + (req.body?.dir === 'up' ? -1 : 1);
  if (looks[i] && looks[j]) { [looks[i], looks[j]] = [looks[j], looks[i]]; saveSettings({ looks }); }
  res.json(getSettings());
});

router.delete('/settings/looks/:index', (req, res) => {
  const looks = [...(getSettings().looks || [])];
  const [removed] = looks.splice(int(req.params.index, { min: 0, max: MAX_LOOKS - 1 }), 1);
  if (removed?.image?.src) deleteImageFiles([{ src: removed.image.src }]);
  saveSettings({ looks });
  res.json(getSettings());
});


/* ---------- Gift packs ----------
   A pack = some of the shop's clothes (customers choose each one's size) + extras with their own photo
   (a card, chocolates…), one cover photo and one price. Saved as multipart: the text fields, `items` as
   JSON, `cover` and one file per new extra photo (field `x<n>`, matched by the extra's `file` key). */
const giftUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: MAX_PACK_ITEMS + 1, fields: 20, fieldSize: 32 * 1024 } });
const giftFiles = (req, res, next) => giftUpload.any()(req, res, (err) => {
  if (err) return next(err);
  if ((req.files || []).some((f) => f.fieldname !== 'cover' && !/^x\d{1,2}$/.test(f.fieldname))) return next(bad('Unexpected file.'));
  next();
});

function uniquePackSlug(base, exceptId = 0) {
  let slug = slugify(base), n = 1;
  while (db.prepare('SELECT 1 FROM gift_packs WHERE slug = ? AND id != ?').get(slug, exceptId)) slug = `${slugify(base)}-${++n}`;
  return slug;
}

// Wording on the gift pack pages. raw = what the owner typed (with {exchangeDays}); defaults to reset to.
const giftPageRaw = () => {
  const saved = getSettings().giftPage;
  return { ...GIFT_PAGE_DEFAULT, ...(saved && typeof saved === 'object' ? saved : {}) };
};
router.get('/gift-packs/page', (req, res) => res.json({ text: giftPageRaw(), defaults: GIFT_PAGE_DEFAULT }));
router.put('/gift-packs/page', (req, res) => {
  const b = req.body || {};
  if (b.reset === true) { saveSettings({ giftPage: null }); return res.json({ text: giftPageRaw(), preview: giftPageText() }); }
  const L = GIFT_PAGE_LIMITS;
  const text = {
    eyebrow: str(b.eyebrow, { max: L.eyebrow, name: 'Small heading' }),
    title: str(b.title, { max: L.title, required: true, name: 'Page heading' }),
    intro: str(b.intro, { max: L.intro, name: 'Intro text' }),
    onePrice: str(b.onePrice, { max: L.onePrice, name: 'Line under the price' }),
  };
  if (!Array.isArray(b.points)) throw bad('Points must be a list.');
  const points = b.points.map((x) => str(x, { max: L.point, name: 'Point' })).filter(Boolean);
  if (points.length > L.points) throw bad(`Up to ${L.points} points.`);
  saveSettings({ giftPage: { ...text, points } });
  res.json({ text: giftPageRaw(), preview: giftPageText() });
});

router.get('/gift-packs', (req, res) => {
  res.json({ packs: db.prepare('SELECT * FROM gift_packs ORDER BY sort, id DESC').all().map(adminPack), maxItems: MAX_PACK_ITEMS });
});
// Clothes that can go into a pack (picker in the pack editor).
router.get('/gift-packs/products', (req, res) => {
  const rows = db.prepare('SELECT id, name, sku, images, sizes, stock, active FROM products ORDER BY active DESC, created_at DESC, id DESC LIMIT 2000').all();
  res.json({ products: rows.map((p) => ({ id: p.id, name: p.name, sku: p.sku || '', thumb: json(p.images, [])[0]?.thumb || null, sizes: json(p.sizes, []), stock: p.stock, active: !!p.active })) });
});
router.get('/gift-packs/:id', (req, res) => {
  const row = getPackById(int(req.params.id, { min: 1 }));
  if (!row) throw new HttpError(404, 'Gift pack not found.');
  res.json(adminPack(row));
});

async function savePack(req, res, id) {
  const old = id ? getPackById(id) : null;
  if (id && !old) throw new HttpError(404, 'Gift pack not found.');
  const b = req.body || {};
  const name = str(b.name, { max: 120, required: true, name: 'Pack name' });
  const description = str(b.description, { max: 3000, name: 'Description' });
  const price = rupeesToCents(b.price, { name: 'Pack price' });
  if (price < 100) throw bad('Pack price must be at least Rs. 1.');
  const comparePrice = b.comparePrice ? rupeesToCents(b.comparePrice, { name: 'Worth price' }) : null;
  const active = b.active === '0' ? 0 : 1;
  const files = new Map((req.files || []).map((f) => [f.fieldname, f]));
  let raw;
  try { raw = JSON.parse(b.items || '[]'); } catch { throw bad('Invalid pack items.'); }
  if (!Array.isArray(raw) || !raw.length) throw bad('Add at least one item of clothing to the pack.');
  if (raw.length > MAX_PACK_ITEMS) throw bad(`A pack can have up to ${MAX_PACK_ITEMS} items.`);
  const oldExtras = new Map(packItems(old).filter((i) => i.type === 'extra' && i.image?.src).map((i) => [i.image.src, i.image]));
  const items = [], made = [];
  try {
    for (const it of raw) {
      if (it?.type === 'product') {
        const pid = int(it.productId, { min: 1, name: 'Product' });
        if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(pid)) throw bad('A chosen item of clothing no longer exists.');
        items.push({ type: 'product', productId: pid });
      } else if (it?.type === 'extra') {
        const ename = str(it.name, { max: 60, required: true, name: 'Extra item name' });
        let image = null;
        const f = typeof it.file === 'string' ? files.get(it.file) : null;
        if (f) { image = await saveGiftImage(f.buffer); made.push(image); }
        else if (typeof it.keep === 'string' && oldExtras.has(it.keep)) image = oldExtras.get(it.keep);  // only this pack's own photos
        if (!image) throw bad(`Add a photo for “${ename}”.`);
        items.push({ type: 'extra', name: ename, image: { src: image.src, thumb: image.thumb } });
      } else throw bad('Invalid pack item.');
    }
    if (!items.some((i) => i.type === 'product')) throw bad('Add at least one item of clothing to the pack.');
    let cover = json(old?.cover, null);
    if (files.get('cover')) { cover = await saveGiftImage(files.get('cover').buffer); made.push(cover); }
    if (!cover) throw bad('Add the pack’s display photo.');
    const slug = !old || old.name !== name ? uniquePackSlug(name, id || 0) : old.slug;
    if (old) {
      db.prepare(`UPDATE gift_packs SET slug=?, name=?, description=?, price=?, compare_price=?, cover=?, items=?, active=?, updated_at=datetime('now') WHERE id=?`)
        .run(slug, name, description, price, comparePrice, JSON.stringify(cover), JSON.stringify(items), active, id);
    } else {
      id = Number(db.prepare('INSERT INTO gift_packs (slug, name, description, price, compare_price, cover, items, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(slug, name, description, price, comparePrice, JSON.stringify(cover), JSON.stringify(items), active).lastInsertRowid);
    }
  } catch (e) { deleteImageFiles(made); throw e; }
  // Photos the pack no longer uses.
  if (old) {
    const now = getPackById(id), keep = new Set([json(now.cover, null)?.src, ...packItems(now).map((i) => i.image?.src)].filter(Boolean));
    deleteImageFiles([json(old.cover, null), ...packItems(old).map((i) => i.image)].filter((im) => im?.src && !keep.has(im.src)));
  }
  console.log(`[admin] ${req.admin.username} ${old ? 'updated' : 'created'} gift pack ${id}`);
  res.status(old ? 200 : 201).json(adminPack(getPackById(id)));
}
router.post('/gift-packs', giftFiles, (req, res) => savePack(req, res, 0));
router.post('/gift-packs/:id', giftFiles, (req, res) => savePack(req, res, int(req.params.id, { min: 1 })));

router.delete('/gift-packs/:id', (req, res) => {
  const row = getPackById(int(req.params.id, { min: 1 }));
  if (!row) throw new HttpError(404, 'Gift pack not found.');
  db.prepare('DELETE FROM gift_packs WHERE id = ?').run(row.id);
  deleteImageFiles([json(row.cover, null), ...packItems(row).map((i) => i.image)].filter((im) => im?.src));
  console.log(`[admin] ${req.admin.username} deleted gift pack ${row.id}`);
  res.json({ ok: true });
});
