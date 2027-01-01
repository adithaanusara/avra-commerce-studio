import { db, getSettings } from './db.js';
import { json } from './util.js';

// 3D fitting-room extras: back photo, template style, and garment-only cut-outs made in the admin.
{
  const have = new Set(db.prepare('PRAGMA table_info(products)').all().map((c) => c.name));
  for (const [col, type] of [['try_on_back', 'TEXT'], ['garment_style', 'TEXT'], ['try_on_cut', 'TEXT'], ['try_on_back_cut', 'TEXT'], ['size_guide', 'TEXT'], ['show_new', 'INTEGER NOT NULL DEFAULT 0'], ['show_best', 'INTEGER NOT NULL DEFAULT 0'], ['fabrics', 'TEXT']]) {
    if (!have.has(col)) db.exec(`ALTER TABLE products ADD COLUMN ${col} ${type}`);
  }
}

/** Template styles the 3D studio offers for each garment type. */
export const GARMENT_STYLES = {
  dress: ['shift', 'tee-short', 'tee-three-quarter', 'tee-long', 'sleeved-short', 'sleeved-three-quarter', 'sleeved-long'],
  shirt: ['crew', 'polo', 'long'],
};

export const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'Free size'];

/** Colour groups, in the order their first photo appears. Photos without a colour are shared by all colours. */
export function productColors(images) {
  const out = [];
  for (const im of images) if (im.color && !out.some((c) => c.name === im.color)) out.push({ name: im.color, thumb: im.thumb });
  return out;
}

/** Fabrics this design can be made in (the shop has the cloth, not sewn yet): [{id, name, src, thumb, width, height}]. */
export const MAX_FABRICS = 24;
export const productFabrics = (p) => (json(p?.fabrics, []) || []).filter((f) => f && f.id && f.src);

const cutInfo = (v) => { const c = json(v, null); return c?.src ? { src: c.src, width: c.width, height: c.height } : null; };

export function publicProduct(p) {
  if (!p) return null;
  const images = json(p.images, []);
  return {
    id: p.id, sku: p.sku, slug: p.slug, name: p.name, description: p.description,
    category: p.category_name ? { name: p.category_name, slug: p.category_slug } : null,
    price: p.price, comparePrice: p.compare_price && p.compare_price > p.price ? p.compare_price : null,
    sizes: json(p.sizes, []), inStock: p.stock > 0, stock: Math.min(p.stock, 99),
    images: images.map(({ src, thumb, color }) => (color ? { src, thumb, color } : { src, thumb })),
    colors: productColors(images),
    fabrics: productFabrics(p).map(({ id, name, src, thumb, width, height }) => ({ id, name, src, thumb, width, height })),
    tryOnImage: p.try_on_image || null,
    tryOnBack: p.try_on_back || null,
    tryOnCut: cutInfo(p.try_on_cut), tryOnBackCut: cutInfo(p.try_on_back_cut),
    garmentStyle: p.garment_style || null,
    sizeGuide: cutInfo(p.size_guide),
    garmentType: p.garment_type, garmentLength: p.garment_length, sleeveLength: p.sleeve_length,
    customizable: !!p.customizable, featured: !!p.featured, createdAt: p.created_at,
    showNew: !!p.show_new, showBest: !!p.show_best,
  };
}

/**
 * Clothes-only picture for the sale rail and the "drop into bag" animation:
 * the cut-out made in Settings → Looks if there is one, else the automatic 3D cut-out made when the product was saved.
 */
export function railCutout(p, cutouts) {
  const c = cutouts?.[p.id]?.src ? cutouts[p.id] : p.tryOnCut;
  return c?.src ? { src: c.src, width: c.width, height: c.height } : null;
}

/** Cut-outs of a product's colours that still match each colour's first photo: {colourName: {src,width,height}}. */
export function colorCutouts(id, images, all = getSettings().colorCutouts) {
  const cuts = all?.[id] || {}, out = {};
  for (const [name, c] of Object.entries(cuts)) {
    const first = images.find((im) => im.color === name);
    if (c?.src && first && c.from === first.src) out[name] = { src: c.src, width: c.width, height: c.height };
  }
  return out;
}

const BASE = `SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON c.id = p.category_id`;

// Shared WHERE for the shop list and its filter counts. `skip` leaves one filter out (for its own counts).
function shopWhere({ category, q, featured, sale, admin = false, ids, sizes, stock, minPrice, maxPrice } = {}, skip = '') {
  const where = [], args = [];
  if (!admin) where.push('p.active = 1');
  if (category) { where.push('c.slug = ?'); args.push(category); }
  if (featured) where.push('p.featured = 1');
  if (sale) where.push('p.compare_price > p.price');
  if (Array.isArray(ids) && ids.length) { where.push(`p.id IN (${ids.map(() => '?').join(',')})`); args.push(...ids); }
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
    where.push(`(p.name LIKE ? ESCAPE '\\' OR p.sku LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\')`);
    args.push(like, like, like);
  }
  if (skip !== 'size' && Array.isArray(sizes) && sizes.length) {
    where.push(`EXISTS (SELECT 1 FROM json_each(p.sizes) s WHERE s.value IN (${sizes.map(() => '?').join(',')}))`);
    args.push(...sizes);
  }
  if (skip !== 'stock' && stock === 'in') where.push('p.stock > 0');
  if (skip !== 'stock' && stock === 'out') where.push('p.stock <= 0');
  if (skip !== 'price' && Number.isInteger(minPrice)) { where.push('p.price >= ?'); args.push(minPrice); }
  if (skip !== 'price' && Number.isInteger(maxPrice)) { where.push('p.price <= ?'); args.push(maxPrice); }
  return { w: where.length ? `WHERE ${where.join(' AND ')}` : '', args };
}

/**
 * Counts for the shop filter panel. Each group is counted with the other filters applied
 * (not its own), so ticking a size doesn't zero the other sizes.
 */
export function shopFacets(opts = {}) {
  const from = 'FROM products p LEFT JOIN categories c ON c.id = p.category_id';
  const sz = shopWhere(opts, 'size');
  const sizeRows = db.prepare(`SELECT s.value AS size, COUNT(DISTINCT p.id) AS n ${from}, json_each(p.sizes) s ${sz.w} GROUP BY s.value`).all(...sz.args);
  const sizes = sizeRows.filter((r) => typeof r.size === 'string' && r.size)
    .sort((a, b) => ((SIZE_ORDER.indexOf(a.size) + 1 || 99) - (SIZE_ORDER.indexOf(b.size) + 1 || 99)) || a.size.localeCompare(b.size))
    .map((r) => ({ size: r.size, count: r.n }));
  const st = shopWhere(opts, 'stock');
  const stock = db.prepare(`SELECT SUM(p.stock > 0) AS inStock, SUM(p.stock <= 0) AS outStock ${from} ${st.w}`).get(...st.args);
  const pr = shopWhere(opts, 'price');
  const price = db.prepare(`SELECT MIN(p.price) AS lo, MAX(p.price) AS hi ${from} ${pr.w}`).get(...pr.args);
  // The slider's full range ignores every filter but the category/search/sale view, so it doesn't jump around.
  const all = shopWhere({ category: opts.category, q: opts.q, sale: opts.sale });
  const range = db.prepare(`SELECT MIN(p.price) AS lo, MAX(p.price) AS hi ${from} ${all.w}`).get(...all.args);
  return {
    sizes,
    stock: { in: stock.inStock || 0, out: stock.outStock || 0 },
    price: { min: range.lo ?? 0, max: range.hi ?? 0, matchMin: price.lo ?? 0, matchMax: price.hi ?? 0 },
  };
}

export function listProducts({ category, q, sort, page = 1, limit = 24, featured, sale, admin = false, ids, sizes, stock, minPrice, maxPrice } = {}) {
  const { w, args } = shopWhere({ category, q, featured, sale, admin, ids, sizes, stock, minPrice, maxPrice });
  const order = {
    'price-asc': 'p.price ASC', 'price-desc': 'p.price DESC', newest: 'p.created_at DESC, p.id DESC',
    name: 'p.name COLLATE NOCASE ASC', stock: 'p.stock ASC',
    // Best selling: units sold in paid, not-cancelled orders over 90 days, then ticked "Best sellers", featured, newest.
    best: `(SELECT COALESCE(SUM(json_extract(j.value, '$.qty')), 0) FROM orders o, json_each(o.items) j
      WHERE o.payment_status = 'paid' AND o.status != 'cancelled' AND o.created_at >= datetime('now', '-90 days')
        AND json_extract(j.value, '$.productId') = p.id) DESC, p.show_best DESC, p.featured DESC, p.created_at DESC, p.id DESC`,
  }[sort] || 'p.featured DESC, p.created_at DESC, p.id DESC';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM products p LEFT JOIN categories c ON c.id = p.category_id ${w}`).get(...args).n;
  const rows = db.prepare(`${BASE} ${w} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, limit, (page - 1) * limit);
  return { total, page, pages: Math.max(1, Math.ceil(total / limit)), rows };
}

export const getProductBySlug = (slug, admin = false) =>
  db.prepare(`${BASE} WHERE p.slug = ? ${admin ? '' : 'AND p.active = 1'}`).get(String(slug));
export const getProductById = (id) => db.prepare(`${BASE} WHERE p.id = ?`).get(Number(id));

/** Product ids by units sold in paid, not-cancelled orders over the last `days` days, best first. */
export function topSellerIds(days = 90) {
  const rows = db.prepare(`SELECT items FROM orders WHERE payment_status = 'paid' AND status != 'cancelled' AND created_at >= datetime('now', ?)`).all(`-${days} days`);
  const sold = new Map();
  for (const r of rows) for (const it of json(r.items, [])) if (it.productId) sold.set(it.productId, (sold.get(it.productId) || 0) + (Number(it.qty) || 0));
  return [...sold.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/**
 * Homepage rows. Products ticked for the row in the admin are shown; if none are ticked, the shop
 * fills it automatically: "new" = newest products, "best" = most sold (then featured, then newest).
 */
export function homeRow(kind, limit = 8) {
  const col = kind === 'best' ? 'show_best' : 'show_new';
  const picked = db.prepare(`${BASE} WHERE p.active = 1 AND p.${col} = 1 ORDER BY p.created_at DESC, p.id DESC`).all();
  const rank = kind === 'best' ? topSellerIds() : [];
  const byRank = (list) => (rank.length ? [...list].sort((a, b) => ((rank.indexOf(a.id) + 1 || 1e9) - (rank.indexOf(b.id) + 1 || 1e9))) : list);
  // Ticked products come first; the rest of the row still fills by itself, so ticking one product
  // never empties the row of the others.
  const out = [];
  const add = (p) => { if (p && p.active && out.length < limit && !out.some((x) => x.id === p.id)) out.push(p); };
  for (const p of byRank(picked)) add(p);
  if (kind !== 'best') {
    for (const p of listProducts({ sort: 'newest', limit: limit * 2 }).rows) add(p);
    return out;
  }
  for (const id of rank) add(getProductById(id));
  for (const p of listProducts({ featured: true, sort: 'newest', limit }).rows) add(p);
  for (const p of listProducts({ sort: 'newest', limit: limit * 2 }).rows) add(p);
  return out;
}
