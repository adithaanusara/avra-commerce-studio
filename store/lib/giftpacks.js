import { db, getSettings } from './db.js';
import { json } from './util.js';
import { publicProduct, getProductById, productColors } from './products.js';

// Gift packs: a set of the shop's clothes (the customer picks each one's size) plus extras such as a
// greeting card or chocolates, sold together at one price. Items have no separate prices.
db.exec(`
CREATE TABLE IF NOT EXISTS gift_packs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL,              -- LKR cents, for the whole pack
  compare_price INTEGER,               -- LKR cents, optional "worth" price
  cover TEXT,                          -- JSON {src, thumb, width, height}
  items TEXT NOT NULL DEFAULT '[]',    -- JSON [{type:'product', productId} | {type:'extra', name, image:{src,thumb}}]
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

export const MAX_PACK_ITEMS = 12;

// Wording on the gift pack pages, editable in the admin (Gift packs → Page text).
// In the points, {exchangeDays} becomes the exchange days from Settings.
export const GIFT_PAGE_DEFAULT = Object.freeze({
  eyebrow: 'Ready to give',
  title: 'Gift Packs',
  intro: 'Clothes that go together, with a card and little extras. Pick her sizes — we pack it all together for one price.',
  onePrice: 'One price for the whole pack — everything below is included.',
  points: ['Packed together and delivered islandwide', '{exchangeDays}-day easy exchange on the clothes'],
});
export const GIFT_PAGE_LIMITS = { eyebrow: 60, title: 80, intro: 400, onePrice: 200, point: 160, points: 6 };

export function giftPageText(settings = getSettings()) {
  const saved = settings.giftPage && typeof settings.giftPage === 'object' ? settings.giftPage : {};
  const out = { ...GIFT_PAGE_DEFAULT };
  for (const k of ['eyebrow', 'title', 'intro', 'onePrice']) if (typeof saved[k] === 'string') out[k] = saved[k];
  if (Array.isArray(saved.points)) out.points = saved.points.filter((x) => typeof x === 'string');
  const days = String(settings.exchangeDays ?? 7);
  out.points = out.points.map((x) => x.replaceAll('{exchangeDays}', days)).filter(Boolean);
  return out;
}

export const packItems = (row) => {
  const a = json(row?.items, []);
  return Array.isArray(a) ? a : [];
};
export const productIdsOf = (row) => packItems(row).filter((i) => i.type === 'product').map((i) => i.productId);

const BASE = `SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON c.id = p.category_id`;

/**
 * Pack as the shop shows it, or null when it can't be sold right now (hidden, or one of its clothes is
 * hidden, deleted or sold out): a customer must never be able to start a pack that can't be made.
 */
export function publicPack(row, { full = false } = {}) {
  if (!row || !row.active) return null;
  const items = packItems(row);
  const ids = items.filter((i) => i.type === 'product').map((i) => i.productId);
  const rows = ids.length ? db.prepare(`${BASE} WHERE p.id IN (${ids.map(() => '?').join(',')}) AND p.active = 1`).all(...ids) : [];
  const byId = new Map(rows.map((p) => [p.id, p]));
  if (!ids.length || ids.some((id) => !byId.get(id) || byId.get(id).stock <= 0)) return null;
  const out = {
    id: row.id, slug: row.slug, name: row.name, description: row.description,
    price: row.price, comparePrice: row.compare_price && row.compare_price > row.price ? row.compare_price : null,
    cover: json(row.cover, null),
    count: items.length,
  };
  if (!full) return out;
  out.items = items.map((i) => {
    if (i.type === 'extra') return { type: 'extra', name: i.name, image: i.image || null };
    const p = publicProduct(byId.get(i.productId));
    return { type: 'product', product: { id: p.id, slug: p.slug, name: p.name, description: p.description, sizes: p.sizes, images: p.images, colors: p.colors } };
  });
  return out;
}

export const listPacks = () => db.prepare('SELECT * FROM gift_packs WHERE active = 1 ORDER BY sort, id DESC').all()
  .map((r) => publicPack(r)).filter(Boolean);
export const getPackBySlug = (slug) => db.prepare('SELECT * FROM gift_packs WHERE slug = ?').get(String(slug || ''));
export const getPackById = (id) => db.prepare('SELECT * FROM gift_packs WHERE id = ?').get(Number(id));

/** Admin view: everything, plus warnings when a pack can't be sold. */
export function adminPack(row) {
  const items = packItems(row).map((i) => {
    if (i.type === 'extra') return i;
    const p = getProductById(i.productId);
    return { type: 'product', productId: i.productId, product: p ? { id: p.id, name: p.name, active: !!p.active, stock: p.stock, thumb: json(p.images, [])[0]?.thumb || null } : null };
  });
  const problems = items.filter((i) => i.type === 'product').map((i) => (!i.product ? 'An item was deleted' : !i.product.active ? `${i.product.name} is hidden` : i.product.stock <= 0 ? `${i.product.name} is sold out` : null)).filter(Boolean);
  return {
    id: row.id, slug: row.slug, name: row.name, description: row.description, price: row.price, comparePrice: row.compare_price,
    cover: json(row.cover, null), items, active: !!row.active, sort: row.sort, problems, createdAt: row.created_at,
  };
}

/**
 * Checks a pack in the bag against the database (never trusts the browser): every piece of clothing in the
 * pack must be chosen exactly once, with a size (and colour) that product really has.
 * Returns the order line; the price is the pack's own price.
 */
export function packOrderLine(raw, { str, int, bad }) {
  const row = getPackById(int(raw.packId, { min: 1, name: 'Gift pack' }));
  if (!row || !publicPack(row)) throw bad('A gift pack in your bag is no longer available. Please review your bag.');
  const qty = int(raw.qty, { min: 1, max: 10, name: 'Quantity' });
  const picks = Array.isArray(raw.picks) ? raw.picks : [];
  const ids = productIdsOf(row);
  if (picks.length !== ids.length) throw bad(`Choose a size for every item in ${row.name}.`);
  const contents = [];
  for (const [n, id] of ids.entries()) {
    const pick = picks[n] || {};
    if (Number(pick.productId) !== id) throw bad(`Choose a size for every item in ${row.name}.`);
    const p = getProductById(id);
    const sizes = json(p.sizes, []);
    const size = sizes.length ? str(pick.size, { max: 20, name: 'Size' }) : 'One size';
    if (sizes.length && !sizes.includes(size)) throw bad(`Choose a size for ${p.name} in ${row.name}.`);
    const photos = json(p.images, []);
    const colors = productColors(photos).map((c) => c.name);
    let color = null;
    if (colors.length) {
      color = str(pick.color, { max: 40, name: 'Colour' }) || (colors.length === 1 ? colors[0] : null);
      if (!color || !colors.includes(color)) throw bad(`Choose a colour for ${p.name} in ${row.name}.`);
    }
    contents.push({ productId: p.id, sku: p.sku, name: p.name, size, ...(color ? { color } : {}) });
  }
  const extras = packItems(row).filter((i) => i.type === 'extra').map((i) => i.name);
  const cover = json(row.cover, null);
  return { packId: row.id, name: row.name, price: row.price, qty, size: 'Gift pack', custom: null, image: cover?.thumb || cover?.src || null, pack: { items: contents, extras } };
}
