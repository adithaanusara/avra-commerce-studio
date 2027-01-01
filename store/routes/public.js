import { Router } from 'express';
import { publicHero } from '../lib/hero.js';
import { rateLimit } from 'express-rate-limit';
import { db, getSettings } from '../lib/db.js';
import { config } from '../lib/config.js';
import { listProducts, shopFacets, getProductBySlug, publicProduct, railCutout, homeRow, colorCutouts } from '../lib/products.js';
import { listPacks, getPackBySlug, getPackById, publicPack, giftPageText } from '../lib/giftpacks.js';
import { createOrder, getOrder, publicOrder, DISTRICTS, MEASUREMENT_RANGES } from '../lib/orders.js';
import { HttpError, safeEqual, str, json } from '../lib/util.js';
import * as customers from '../lib/customers.js';
import * as payhere from '../lib/payhere.js';
import * as koko from '../lib/koko.js';
import * as chat from '../lib/chat.js';

export const router = Router();

export function enabledMethods() {
  const m = [];
  if (config.payhere.enabled) m.push('payhere');
  if (config.koko.enabled) m.push('koko');
  return m;
}

function paymentPayload(order) {
  if (order.payment_method === 'payhere') return payhere.buildCheckout(order);
  if (order.payment_method === 'koko') return koko.buildCheckout(order);
  throw new HttpError(400, 'Unknown payment method.');
}

router.get('/config', (req, res) => {
  const s = getSettings();
  res.set('Cache-Control', 'public, max-age=60');
  res.json({
    storeName: s.storeName, tagline: s.tagline, announcement: s.announcement, announcementColor: s.announcementColor || 'black', announcementBg: s.announcementBg || '#0b0b0b', announcementText: s.announcementText || '#ffffff',
    shippingFee: s.shippingFee, freeShippingOver: s.freeShippingOver, districtFees: s.districtFees || {}, exchangeDays: s.exchangeDays,
    contactPhone: s.contactPhone, contactEmail: s.contactEmail, address: s.address, legalName: s.legalName || '', businessReg: s.businessReg || '',
    whatsapp: s.ownerWhatsapp ? String(s.ownerWhatsapp).replace(/\D/g, '') : '',
    facebook: s.facebook, instagram: s.instagram, tiktok: s.tiktok, hero: publicHero(s),
    saleEndsAt: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s.saleEndsAt || '') ? `${s.saleEndsAt}:00+05:30` : '',
    snow: s.snow?.on ? { on: true, from: s.snow.from, to: s.snow.to, yearly: !!s.snow.yearly, amount: s.snow.amount === 'medium' ? 'medium' : 'light', hat: s.snow.hat !== false } : { on: false },
    chat: chat.chatEnabled(),
    newYear: s.newYear?.on ? { on: true, from: s.newYear.from, to: s.newYear.to, yearly: !!s.newYear.yearly } : { on: false },
    menuTiles: Array.isArray(s.menuTiles) ? s.menuTiles.slice(0, 3) : [], heroMode: s.heroMode, heroLink: s.heroLink, banner: s.banner || null,
    catImages: Object.fromEntries(Object.entries(s.catImages || {}).filter(([, v]) => v?.src).map(([k, v]) => [k, v.src])),
    paymentMethods: enabledMethods(), payhereSandbox: config.payhere.sandbox,
    districts: DISTRICTS, measurementRanges: MEASUREMENT_RANGES,
  });
});

// Lookbook ("The Sale Edit"). Looks set in admin show their active, in-stock items whether or not they
// are reduced; only reduced items get a sale price (comparePrice), and `sale` says whether any shown item
// is reduced, so the page can drop the sale wording when nothing is. Without looks set in admin, the
// newest sale items are grouped three to a look.
router.get('/looks', (req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  const sale = listProducts({ sale: true, sort: 'newest', limit: 48 }).rows.map(publicProduct).filter((p) => p.comparePrice && p.inStock);
  const set = Array.isArray(getSettings().looks) ? getSettings().looks : [];
  const ids = [...new Set(set.flatMap((l) => (Array.isArray(l.productIds) ? l.productIds : [])).map(Number).filter(Number.isInteger))].slice(0, 200);
  const picked = ids.length ? listProducts({ ids, limit: ids.length }).rows.map(publicProduct).filter((p) => p.inStock) : [];
  const byId = new Map(picked.map((p) => [p.id, p]));
  // The first item is the dress the model is wearing (it hangs on the rail under her). If that one is
  // sold out or hidden, the whole look is hidden — never hang a different dress under her.
  let looks = set.filter((l) => byId.has((l.productIds || [])[0]))
    .map((l) => ({ title: l.title || '', image: l.image?.src ? l.image : null, products: (l.productIds || []).map((id) => byId.get(id)).filter(Boolean) }));
  if (!set.length) {
    looks = [];
    for (let i = 0; i < Math.min(sale.length, 12); i += 3) looks.push({ title: '', image: null, products: sale.slice(i, i + 3) });
  }
  // Model cut-outs come from admin; otherwise the first item's photo is shown in a frame.
  for (const l of looks) {
    if (l.image) { l.image = { src: l.image.src, width: l.image.width, height: l.image.height, cutout: true }; continue; }
    const p = l.products[0]; const im = p.images.find((x) => !x.color || x.color === p.colors[0]?.name) || p.images[0];
    l.image = im ? { src: im.src, cutout: false } : null;
  }
  const cut = getSettings().cutouts || {};
  for (const l of looks) l.products = l.products.map((p) => { const c = railCutout(p, cut); return c ? { ...p, cutout: c } : p; });
  res.json({ looks, sale: looks.some((l) => l.products.some((p) => p.comparePrice)) });
});

// Gift packs: list (cover, name, price) and one pack with its clothes (photos, sizes) and extras.
// ?ids=1,2 returns current prices for packs in a bag.
router.get('/gift-packs', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  if (typeof req.query.ids === 'string') {
    const ids = req.query.ids.split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 30);
    return res.json({ packs: ids.map((id) => publicPack(getPackById(id))).filter(Boolean) });
  }
  res.json({ packs: listPacks(), page: giftPageText() });
});
router.get('/gift-packs/:slug', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  const pack = publicPack(getPackBySlug(req.params.slug), { full: true });
  if (!pack) throw new HttpError(404, 'This gift pack is not available right now.');
  res.json({ pack, page: giftPageText() });
});

router.get('/categories', (req, res) => {
  const rows = db.prepare(`SELECT c.name, c.slug, COUNT(p.id) AS count FROM categories c
    LEFT JOIN products p ON p.category_id = c.id AND p.active = 1 GROUP BY c.id ORDER BY c.sort, c.name`).all();
  res.set('Cache-Control', 'public, max-age=60');
  res.json(rows);
});

// Homepage rows: /api/home/new and /api/home/best (what is ticked in the admin, else automatic).
router.get('/home/:kind', (req, res) => {
  const kind = req.params.kind === 'best' ? 'best' : 'new';
  res.json({ products: homeRow(kind, 8).map(publicProduct) });
});

// Shop filters from the query string: ?size=S,M&stock=in|out&min=2000&max=8000 (rupees).
function shopFilters(q) {
  const rupees = (v) => {
    const n = Number.parseInt(String(v ?? ''), 10);
    return Number.isInteger(n) && n >= 0 && n <= 10_000_000 ? n * 100 : undefined;
  };
  return {
    category: str(q.category, { max: 80 }) || undefined,
    q: str(q.q, { max: 80 }) || undefined,
    sale: q.sale === '1',
    sizes: typeof q.size === 'string' ? [...new Set(q.size.split(',').map((s) => s.trim()).filter((s) => s && s.length <= 20))].slice(0, 12) : undefined,
    stock: q.stock === 'in' || q.stock === 'out' ? q.stock : undefined,
    minPrice: rupees(q.min),
    maxPrice: rupees(q.max),
  };
}

router.get('/products', (req, res) => {
  const page = Math.max(1, Math.min(1000, parseInt(req.query.page, 10) || 1));
  const limit = Math.max(1, Math.min(48, parseInt(req.query.limit, 10) || 24));
  const ids = typeof req.query.ids === 'string' ? req.query.ids.split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 50) : undefined;
  const r = listProducts({
    ...shopFilters(req.query),
    sort: str(req.query.sort, { max: 20 }),
    featured: req.query.featured === '1', page, limit, ids,
  });
  res.json({ total: r.total, page: r.page, pages: r.pages, products: r.rows.map(publicProduct) });
});

// Counts and price range for the shop filter panel.
router.get('/products/facets', (req, res) => res.json(shopFacets(shopFilters(req.query))));

router.get('/products/:slug', (req, res) => {
  const p = getProductBySlug(req.params.slug);
  if (!p) throw new HttpError(404, 'Product not found.');
  const related = db.prepare(`SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p
    LEFT JOIN categories c ON c.id = p.category_id WHERE p.active = 1 AND p.id != ? AND p.category_id IS ?
    ORDER BY RANDOM() LIMIT 4`).all(p.id, p.category_id);
  const product = publicProduct(p);
  // Garment cut-out (when the shop has one) so "Add to bag" can drop just the clothes into the bag.
  const c = railCutout(product, getSettings().cutouts);
  if (c) product.cutout = c;
  const cc = colorCutouts(p.id, json(p.images, []));
  if (Object.keys(cc).length) product.colorCutouts = cc;
  res.json({ product, related: related.map(publicProduct) });
});

// Shopping assistant. Nothing typed here is stored or logged; see lib/chat.js for the safety rules.
const chatLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'You’re sending messages quickly. Please wait a few minutes, or message us on WhatsApp.' } });
router.post('/chat', chatLimiter, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await chat.answer(req.body?.messages));
});

const orderLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 15, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many orders from this network. Please wait a few minutes.' } });

router.post('/orders', orderLimiter, (req, res) => {
  const order = createOrder(req.body || {}, enabledMethods());
  const me = customers.currentCustomer(req);
  if (me) db.prepare('UPDATE orders SET customer_id = ? WHERE id = ?').run(me.id, order.id);
  res.status(201).json({
    orderNo: order.order_no, token: order.access_token,
    payment: paymentPayload(order),
  });
});

function authorizedOrder(req) {
  const o = getOrder(req.params.no);
  if (!o || !safeEqual(String(req.query.t || req.body?.t || ''), o.access_token)) throw new HttpError(404, 'Order not found.');
  return o;
}

router.get('/orders/:no', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(publicOrder(authorizedOrder(req)));
});

// "Track my order": order number + the email used at checkout returns the private link token.
const lookupLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many attempts. Please try again later.' } });
router.post('/orders/lookup', lookupLimiter, (req, res) => {
  const o = getOrder(str(req.body?.orderNo, { max: 30 }).toUpperCase());
  const email = str(req.body?.email, { max: 120 }).toLowerCase();
  if (!o || !email || !safeEqual(String(o.customer.email || '').toLowerCase(), email)) throw new HttpError(404, 'We couldn’t find an order with that number and email.');
  res.json({ orderNo: o.order_no, token: o.access_token });
});

// Retry payment for an unpaid order (e.g. customer cancelled at the gateway).
router.post('/orders/:no/pay', orderLimiter, (req, res) => {
  const o = authorizedOrder(req);
  if (o.payment_status === 'paid') throw new HttpError(409, 'This order is already paid.');
  if (!enabledMethods().includes(o.payment_method)) throw new HttpError(400, 'Payment method unavailable.');
  res.json({ payment: paymentPayload(o) });
});

/* ---------- Customer accounts ---------- */
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many attempts. Please try again in a few minutes.' } });
const noStore = (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); };

router.get('/account/me', noStore, (req, res) => {
  const c = customers.currentCustomer(req);
  res.json(c ? { customer: { email: c.email, name: c.name }, csrf: c.csrf } : { customer: null });
});
router.post('/account/register', authLimiter, noStore, (req, res) => {
  const csrf = customers.register(req.body || {}, res);
  res.status(201).json({ ok: true, csrf });
});
router.post('/account/login', authLimiter, noStore, (req, res) => {
  const csrf = customers.login(req.body || {}, res);
  res.json({ ok: true, csrf });
});
router.post('/account/reset', authLimiter, noStore, (req, res) => {
  const csrf = customers.resetPassword(req.body?.token, req.body?.password, res);
  res.json({ ok: true, csrf });
});
router.post('/account/logout', customers.requireCustomer, (req, res) => {
  customers.logout(req, res);
  res.json({ ok: true });
});
router.post('/account/password', authLimiter, customers.requireCustomer, (req, res) => {
  customers.changePassword(req.customer.id, req.body?.current, req.body?.password);
  res.json({ ok: true });
});
router.get('/account/orders', noStore, customers.requireCustomer, (req, res) => {
  const rows = db.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 100').all(req.customer.id);
  res.json({
    orders: rows.map((r) => {
      const items = JSON.parse(r.items || '[]');
      return {
        orderNo: r.order_no, token: r.access_token, status: r.status, paymentStatus: r.payment_status, total: r.total, createdAt: r.created_at,
        count: items.reduce((a, i) => a + i.qty, 0), image: items.find((i) => i.image)?.image || null, names: items.map((i) => i.name).slice(0, 3),
      };
    }),
  });
});
// Add an order placed as a guest: the order number + checkout email prove it is theirs (same check as Track my order).
router.post('/account/orders/claim', lookupLimiter, customers.requireCustomer, (req, res) => {
  const o = getOrder(str(req.body?.orderNo, { max: 30 }).toUpperCase());
  const email = str(req.body?.email, { max: 120 }).toLowerCase();
  if (!o || !email || !safeEqual(String(o.customer.email || '').toLowerCase(), email)) throw new HttpError(404, 'We couldn’t find an order with that number and email.');
  const row = db.prepare('SELECT customer_id FROM orders WHERE id = ?').get(o.id);
  if (row.customer_id && row.customer_id !== req.customer.id) throw new HttpError(409, 'This order is already linked to another account.');
  db.prepare('UPDATE orders SET customer_id = ? WHERE id = ?').run(req.customer.id, o.id);
  res.json({ ok: true });
});
