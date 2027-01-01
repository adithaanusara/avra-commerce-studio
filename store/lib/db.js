import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });

export const db = new DatabaseSync(config.dbPath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  price INTEGER NOT NULL,              -- LKR cents
  compare_price INTEGER,               -- LKR cents, original price when on sale
  sizes TEXT NOT NULL DEFAULT '[]',    -- JSON array of size labels
  stock INTEGER NOT NULL DEFAULT 0,
  images TEXT NOT NULL DEFAULT '[]',   -- JSON array of {src, thumb}
  try_on_image TEXT,                   -- image src used for 3D try-on
  garment_type TEXT NOT NULL DEFAULT 'dress',  -- dress | shirt | other
  garment_length INTEGER,              -- cm, shoulder to hem
  sleeve_length INTEGER,               -- cm
  customizable INTEGER NOT NULL DEFAULT 1,
  featured INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id, active);
CREATE INDEX IF NOT EXISTS idx_products_created ON products(created_at);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE,
  access_token TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending',
  payment_ref TEXT,
  customer TEXT NOT NULL,              -- JSON
  items TEXT NOT NULL,                 -- JSON
  subtotal INTEGER NOT NULL,
  shipping INTEGER NOT NULL,
  total INTEGER NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  stock_applied INTEGER NOT NULL DEFAULT 0,
  whatsapp_status TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);

CREATE TABLE IF NOT EXISTS payment_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT,
  provider TEXT NOT NULL,
  verified INTEGER NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

export const DEFAULT_SETTINGS = {
  storeName: 'Tuutoo Clothing',
  tagline: 'Women’s fashion · Sri Lanka',
  // Separate multiple scrolling messages with |
  announcement: 'FREE SHIPPING OVER 10000LKR | CUSTOM SIZES WITH OUR 3D FITTING ROOM | ISLANDWIDE DELIVERY | 7-DAY EASY EXCHANGE',
  announcementColor: 'black', // black | red | yellow | white | custom
  announcementBg: '#0b0b0b',   // custom colours (used when announcementColor is 'custom')
  announcementText: '#ffffff',
  shippingFee: 400,          // LKR
  freeShippingOver: 10000,   // LKR, 0 disables
  // Admin → Delivery: {District: LKR}. A district left out pays shippingFee (the standard fee).
  districtFees: {},
  ownerWhatsapp: '94716555950', // business WhatsApp: the chat buttons open it
  orderEmail: '',            // gets an email with the PDF for every paid order ('' = ADMIN_EMAIL)
  // Customer emails (thank-you on payment, "handed to courier"): {confirmation|shipped: {on, subject, body}}.
  // Empty subject/body = built-in wording (lib/customer-mail.js).
  customerMails: {},
  contactPhone: '+94 71 655 5950',
  contactEmail: '',
  address: '',   // full postal address of the business (PayHere asks for it)
  legalName: '',             // registered business name, as on the BR certificate
  businessReg: '',           // business registration (BR) number
  facebook: 'https://www.facebook.com/share/1CJmJdsQD2/',
  instagram: '',
  tiktok: '',
  exchangeDays: 7,
  // Shopping assistant chat (needs GROQ_API_KEY in the server secrets). Admin can switch it off.
  chatbot: { on: true },
  hero: [],                  // [{src, title, subtitle, link}]
  saleEndsAt: '2026-12-31T23:59', // Sale Edit countdown end, Sri Lanka time ('' = no countdown)
  heroMode: 'video',         // 'video' (public/media/hero-*) or 'images' (hero slides above)
  heroLink: '/shop',    // where the video banner's button goes
  // Full-width image banner under New arrivals: {src, width, height, mobileSrc?, mobileWidth?, mobileHeight?, link, alt}
  banner: null,
  // Sale lookbook ("Shop the look"): [{title, image: {src,width,height}|null, productIds: [id]}]. Empty = built from sale items.
  looks: [],
  // Garment cut-outs (transparent) used by the lookbook rail and bag animation: {productId: {src,width,height}}
  cutouts: {},
  // Clothes-only pictures for a design's other colours (bag animation): {productId: {colourName: {src,width,height,from}}}.
  // "from" is the colour's first photo; a new first photo makes the admin cut it out again.
  colorCutouts: {},
  // Homepage "Shop by category" photos uploaded in admin: {categorySlug: {src,width,height}}. Missing = built-in photo.
  catImages: {},
  // Admin-edited shop policies: {terms|privacy|refund|shipping-returns: {text, updatedAt}}. Missing = built-in text (lib/policies.js).
  policies: {},
  // Women menu picture tiles (3 slots). null = built-in picture; {src?, label, link} = owner's changes.
  menuTiles: [null, null, null],
  // Gift packs page wording (lib/giftpacks.js giftPageText). null = built-in text.
  giftPage: null,
  // Falling snow on the shop: on/off, first and last day (YYYY-MM-DD, Sri Lanka), repeat each year, light | medium;
  // hat = a Santa hat on the header logo on the same days.
  snow: { on: true, from: '2026-12-01', to: '2026-12-31', yearly: true, amount: 'light', hat: true },
  // Happy New Year fireworks welcome (once per visit) on these days (YYYY-MM-DD, Sri Lanka).
  newYear: { on: true, from: '2027-01-01', to: '2027-01-05', yearly: true },
};

export function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    try { out[r.key] = JSON.parse(r.value); } catch { /* ignore corrupt row */ }
  }
  return out;
}

export function saveSettings(patch) {
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(patch)) {
    if (k in DEFAULT_SETTINGS) stmt.run(k, JSON.stringify(v));
  }
}

export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
