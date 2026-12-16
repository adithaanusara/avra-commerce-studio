import { db } from './db.js';
import { json } from './util.js';

// 3D fitting-room extras: back photo, template style, and garment-only cut-outs made in the admin.
{
  const have = new Set(db.prepare('PRAGMA table_info(products)').all().map((c) => c.name));
  for (const [col, type] of [['try_on_back', 'TEXT'], ['garment_style', 'TEXT'], ['try_on_cut', 'TEXT'], ['try_on_back_cut', 'TEXT'], ['size_guide', 'TEXT']]) {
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
    tryOnImage: p.try_on_image || null,
    tryOnBack: p.try_on_back || null,
    tryOnCut: cutInfo(p.try_on_cut), tryOnBackCut: cutInfo(p.try_on_back_cut),
    garmentStyle: p.garment_style || null,
    sizeGuide: cutInfo(p.size_guide),
    garmentType: p.garment_type, garmentLength: p.garment_length, sleeveLength: p.sleeve_length,
    customizable: !!p.customizable, featured: !!p.featured, createdAt: p.created_at,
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

const BASE = `SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON c.id = p.category_id`;

export function listProducts({ category, q, sort, page = 1, limit = 24, featured, sale, admin = false, ids } = {}) {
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
  const order = {
    'price-asc': 'p.price ASC', 'price-desc': 'p.price DESC', newest: 'p.created_at DESC, p.id DESC',
    name: 'p.name COLLATE NOCASE ASC', stock: 'p.stock ASC',
  }[sort] || 'p.featured DESC, p.created_at DESC, p.id DESC';
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM products p LEFT JOIN categories c ON c.id = p.category_id ${w}`).get(...args).n;
  const rows = db.prepare(`${BASE} ${w} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, limit, (page - 1) * limit);
  return { total, page, pages: Math.max(1, Math.ceil(total / limit)), rows };
}

export const getProductBySlug = (slug, admin = false) =>
  db.prepare(`${BASE} WHERE p.slug = ? ${admin ? '' : 'AND p.active = 1'}`).get(String(slug));
export const getProductById = (id) => db.prepare(`${BASE} WHERE p.id = ?`).get(Number(id));
