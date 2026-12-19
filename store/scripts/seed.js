// Seeds categories, homepage banners and DEMO products with sample photos
// (seed-data/images, Unsplash License — see seed-data/CREDITS.md) so the store
// looks complete before the client's real product photos are uploaded.
//   npm run seed                  -> add categories, banners and the Tuutoo products (skips existing SKUs)
//   npm run seed -- --demo        -> also add the 26 DEMO products (stock photos; never use on the live shop)
//   npm run seed -- --remove-demo -> delete all products whose SKU starts with DEMO-
import fs from 'node:fs';
import path from 'node:path';
import { db, getSettings, saveSettings } from '../lib/db.js';
import '../lib/products.js'; // runs the product-table migrations (3D columns)
import { ROOT } from '../lib/config.js';
import { saveProductImage, saveBannerImage, saveFabricImage, saveGiftImage, deleteImageFiles } from '../lib/images.js';
import '../lib/giftpacks.js'; // creates the gift_packs table
import { slugify, json, randomToken } from '../lib/util.js';

const IMG = path.join(ROOT, 'seed-data', 'images');
const read = (f) => fs.readFileSync(path.join(IMG, f));

if (process.argv.includes('--remove-demo')) {
  const rows = db.prepare(`SELECT id, images FROM products WHERE sku LIKE 'DEMO-%'`).all();
  for (const r of rows) { deleteImageFiles(json(r.images, [])); db.prepare('DELETE FROM products WHERE id = ?').run(r.id); }
  console.log(`Removed ${rows.length} demo products.`);
  process.exit(0);
}

const categories = ['Dresses', 'Maxi Dresses', 'Party Dresses', 'Tops & Blouses', 'T-Shirts', 'Pants', 'Co-ord Sets'];
categories.forEach((name, i) => db.prepare('INSERT OR IGNORE INTO categories (name, slug, sort) VALUES (?, ?, ?)').run(name, slugify(name), i));
const cat = (name) => db.prepare('SELECT id FROM categories WHERE slug = ?').get(slugify(name)).id;

// [name, category, price, comparePrice, images, garmentType, length, sleeve, description]
const demo = [
  ['Scarlet Flowing Maxi Dress', 'Maxi Dresses', 8950, null, ['p06'], 'dress', 140, 0, 'A sweeping sleeveless maxi in vivid scarlet with a fitted bodice and full, flowing skirt.'],
  ['Midnight Sequin V-Neck Dress', 'Party Dresses', 11950, 13500, ['p04'], 'dress', 95, 58, 'All-over sequins, a flattering V-neck and long sleeves — made for evenings out.'],
  ['Red Ditsy Floral Mini Dress', 'Dresses', 4850, null, ['p03'], 'dress', 88, 0, 'Light and breezy mini dress in a red ditsy floral print with a V-neckline.'],
  ['Emerald Chiffon Wrap Maxi', 'Maxi Dresses', 7950, null, ['p07'], 'dress', 140, 58, 'Soft chiffon wrap maxi with long sleeves and a tie waist that moves beautifully.'],
  ['Golden Satin Wrap Dress', 'Party Dresses', 8450, null, ['p11'], 'dress', 110, 58, 'Luminous satin wrap dress with a front slit and self-tie belt.'],
  ['Ruby Draped Gown', 'Party Dresses', 14500, 16900, ['p10'], 'dress', 150, 58, 'Statement draped gown with a structured shoulder and dramatic train.'],
  ['Blush Button-Front Midi', 'Dresses', 5950, null, ['p02'], 'dress', 115, 20, 'Easy button-front midi with short sleeves in a soft blush tone.'],
  ['Ivory Oversized Shirt Dress', 'Dresses', 5450, null, ['p13'], 'dress', 90, 58, 'Relaxed shirt dress in crisp ivory — wear it belted or loose.'],
  ['Tropical Print Belted Maxi', 'Maxi Dresses', 6950, 8500, ['p19'], 'dress', 140, 58, 'Bold tropical print maxi with long sleeves and a self-tie belt.'],
  ['Sunshine Floral Sundress', 'Dresses', 4250, 5250, ['p20'], 'dress', 105, 0, 'Strappy sundress in a cheerful yellow and blue floral print.'],
  ['Palm Print Off-Shoulder Maxi', 'Maxi Dresses', 6750, null, ['p22'], 'dress', 135, 0, 'Off-shoulder maxi in a vibrant palm print — perfect for holidays.'],
  ['Meadow Green Tiered Maxi', 'Maxi Dresses', 7450, null, ['p23'], 'dress', 140, 45, 'Tiered maxi in fresh green with three-quarter puff sleeves.'],
  ['Navy Satin Belted Dress', 'Dresses', 7250, null, ['p24'], 'dress', 130, 58, 'Elegant navy satin with long sleeves and a defined, belted waist.'],
  ['Seafoam Floral Slip Dress', 'Party Dresses', 7850, null, ['p26'], 'dress', 140, 0, 'Romantic slip dress in seafoam with delicate floral embroidery.'],
  ['Ivory Crochet Beach Dress', 'Dresses', 6450, null, ['p27'], 'dress', 140, 58, 'Hand-finished crochet maxi in ivory — layer it over swimwear or a slip.'],
  ['Wine Halter Midi Dress', 'Party Dresses', 6950, null, ['p29'], 'dress', 110, 0, 'Halter-neck midi in deep wine with a plunging neckline and flared skirt.'],
  ['White Off-Shoulder Frill Mini', 'Dresses', 4650, 5650, ['p01'], 'dress', 80, 15, 'Off-shoulder mini with frill layers — fresh, white and summery.'],
  ['White Ruffle Off-Shoulder Blouse', 'Tops & Blouses', 3850, null, ['p08'], 'shirt', 55, 58, 'Tiered ruffle blouse with an off-shoulder neckline and voluminous sleeves.'],
  ['Linen Button Blouse', 'Tops & Blouses', 3250, null, ['p09'], 'shirt', 62, 58, 'Breathable linen-blend blouse with wooden-look buttons.'],
  ['Red Ditsy Tie-Front Blouse', 'Tops & Blouses', 3450, 4250, ['p31'], 'shirt', 55, 25, 'Ditsy floral blouse with a V-neck and tie front.'],
  ['Sheer White Linen Shirt', 'Tops & Blouses', 3650, null, ['p21'], 'shirt', 68, 58, 'Lightweight, semi-sheer linen shirt — a summer essential.'],
  ['White Sleeveless Shirt', 'Tops & Blouses', 2950, null, ['p28'], 'shirt', 62, 0, 'Clean sleeveless shirt with a collar and button front.'],
  ['Black Satin Cami Top', 'Tops & Blouses', 2750, null, ['p16'], 'shirt', 55, 0, 'Satin cami with fine straps — dress it up or down.'],
  ['Emerald Blazer Co-ord Set', 'Co-ord Sets', 10950, null, ['p14', 'p15'], 'other', null, null, 'Tailored blazer and trousers in rich emerald. Sold as a set.'],
  ['Ivory Tailored Blazer Set', 'Co-ord Sets', 11500, 12900, ['p17'], 'other', null, null, 'Sharp ivory blazer with matching wide-leg trousers.'],
  ['Coral Wide Leg Trousers', 'Pants', 4950, null, ['p18'], 'other', null, null, 'High-waisted wide-leg trousers in a bright coral.'],
];

// Demo products only on request: PayHere rejects shops that show mock products.
let created = 0;
for (const [i, [name, category, price, compare, imgs, type, length, sleeve, desc]] of (process.argv.includes('--demo') ? demo : []).entries()) {
  const sku = `DEMO-${String(i + 1).padStart(3, '0')}`;
  if (db.prepare('SELECT 1 FROM products WHERE sku = ?').get(sku)) continue;
  const images = [];
  for (const f of imgs) images.push(await saveProductImage(read(`${f}.webp`)));
  const sizes = type === 'other' ? ['S', 'M', 'L', 'XL'] : ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
  db.prepare(`INSERT INTO products (sku, slug, name, description, category_id, price, compare_price, sizes, stock, images, try_on_image, garment_type, garment_length, sleeve_length, customizable, featured, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now', ?))`).run(
    sku, slugify(name), name,
    `${desc}\n\nModel is 5'6" and wears size S.\nGentle hand wash or dry clean.\n\nDEMO PRODUCT — replace with the real product from the admin panel.`,
    cat(category), price * 100, compare ? compare * 100 : null, JSON.stringify(sizes), i % 9 === 4 ? 0 : 6 + (i % 5) * 3,
    JSON.stringify(images), images[0].tryon, type, length, sleeve, type === 'other' && category === 'Pants' ? 0 : 1, i < 8 ? 1 : 0, `-${i + 1} hours`);
  created++;
}

// Real Tuutoo pieces — the brand's own studio photos (seed-data/images/tt-*.webp, front + back).
// SKU TT-xxx so `--remove-demo` keeps them. Prices are starting values — confirm them in Admin.
// [sku, name, category, price, images, garmentType, length, sleeve, description]
const tuutoo = [
  ['TT-001', 'Red Butterfly V-Back Tee Dress', 'Dresses', 3950, ['tt-red-1', 'tt-red-2'], 'dress', 95, 22, 'Relaxed knee-length tee dress in deep red with a holographic TUUTOO chest logo, a deep V-back and a large butterfly print across the back. Side pockets.'],
  ['TT-002', 'Black Gold-Leaf Shirt Dress', 'Dresses', 5450, ['tt-leaf-1', 'tt-leaf-2'], 'dress', 110, 58, 'Button-front black shirt dress with a gold leaf print on the pocket and a large leaf motif across the back. Curved hem and side pockets.'],
  ['TT-003', 'Lilac Butterfly Tiered Cami Dress', 'Dresses', 4950, ['tt-lilac-1', 'tt-lilac-2'], 'dress', 110, 0, 'Five-tier cami dress in lilac, yellow, pink, sky blue and mint with braided straps and a butterfly print on the bodice.'],
  ['TT-004', 'Navy Cat Print Tee Dress', 'Dresses', 4250, ['tt-cats-1', 'tt-cats-2'], 'dress', 120, 22, 'Long, easy navy tee dress with a playful nine-cat front print, a holographic TUUTOO logo on the back and side pockets.'],
  ['TT-005', 'Navy Lotus Line-Art Shirt Dress', 'Dresses', 5450, ['tt-lotus-1', 'tt-lotus-2'], 'dress', 105, 45, 'Navy shirt dress with wooden buttons, a lotus line-art pocket and a framed lotus print across the back.'],
  ['TT-006', 'Two-Tone Folk Embroidered Tie Shirt', 'Tops & Blouses', 3950, ['tt-folk-1', 'tt-folk-2'], 'shirt', 55, 45, 'Cropped two-tone blue shirt with a tie front, rolled cuffs and white folk-art embroidery across the back yoke.'],
  ['TT-007', 'Black Tribal Portrait Kurta', 'Dresses', 5950, ['tt-kurta-1', 'tt-kurta-2'], 'dress', 125, 45, 'Long black cotton kurta with white piping, a framed tribal portrait panel on the front and a smaller matching panel on the back. Side slits and pockets.'],
  ['TT-008', 'Black Daisy Appliqué Shift Dress', 'Dresses', 4950, ['tt-daisy-1', 'tt-daisy-2'], 'dress', 95, 8, 'Black cotton shift dress with flutter sleeves, oversized white daisy appliqués on a lime vine across the front, a keyhole button back and side pockets.'],
];
// Launch sale: the "was" price for each piece (shows the -18% badge and The Sale Edit on the homepage).
const ttWas = { 'TT-001': 4800, 'TT-002': 6650, 'TT-003': 6050, 'TT-004': 5200, 'TT-005': 6650, 'TT-006': 4800, 'TT-007': 7250, 'TT-008': 6050 };
let createdTT = 0;
// Newest first in list order, all newer than the demo products.
const ttBase = db.prepare("SELECT datetime('now') AS t").get().t;
for (const [i, [sku, name, category, price, imgs, type, length, sleeve, desc]] of tuutoo.entries()) {
  if (db.prepare('SELECT 1 FROM products WHERE sku = ?').get(sku)) continue;
  const images = [];
  for (const f of imgs) images.push(await saveProductImage(read(`${f}.webp`)));
  db.prepare(`INSERT INTO products (sku, slug, name, description, category_id, price, compare_price, sizes, stock, images, try_on_image, garment_type, garment_length, sleeve_length, customizable, featured, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, datetime(?, ?))`).run(
    sku, slugify(name), name, `${desc}\n\nAvailable in standard sizes or tailored to your measurements.\nGentle hand wash.`,
    cat(category), price * 100, ttWas[sku] ? ttWas[sku] * 100 : null, JSON.stringify(['XS', 'S', 'M', 'L', 'XL', 'XXL']), 12,
    JSON.stringify(images), images[0].tryon, type, length, sleeve, ttBase, `-${i} minutes`);
  createdTT++;
}

// Tribal portrait kurta comes in two colours: the black studio photos are "Black", the white set is "White".
// Runs once (skipped when the photos already carry colours, e.g. after edits in the admin).
{
  const row = db.prepare('SELECT id, images FROM products WHERE sku = ?').get('TT-007');
  const imgs = row ? json(row.images, []) : [];
  if (row && imgs.length && !imgs.some((im) => im.color) && fs.existsSync(path.join(IMG, 'tt-kurta-white-1.webp'))) {
    const white = [];
    for (let k = 1; fs.existsSync(path.join(IMG, `tt-kurta-white-${k}.webp`)); k++) white.push({ ...(await saveProductImage(read(`tt-kurta-white-${k}.webp`))), color: 'White' });
    db.prepare('UPDATE products SET name = ?, description = ?, images = ? WHERE id = ?').run(
      'Tribal Portrait Kurta',
      'Long cotton kurta with a framed tribal portrait panel on the front and a smaller matching panel on the back. In black with white piping, or all white. Side slits and pockets.\n\nAvailable in standard sizes or tailored to your measurements.\nGentle hand wash.',
      JSON.stringify([...imgs.map((im) => ({ ...im, color: 'Black' })), ...white]), row.id);
  }
}
// Clothes-only picture of the white kurta, so "Add to bag" drops the white one when White is chosen.
{
  const row = db.prepare('SELECT id, images FROM products WHERE sku = ?').get('TT-007');
  const first = row && json(row.images, []).find((im) => im.color === 'White');
  const file = path.join(ROOT, 'seed-data', 'cutouts', 'tt-kurta-white-garment.webp');
  const all = { ...(getSettings().colorCutouts || {}) };
  if (first && !all[row.id]?.White && fs.existsSync(file)) {
    all[row.id] = { ...(all[row.id] || {}), White: { ...(await saveBannerImage(fs.readFileSync(file), { maxWidth: 900, minWidth: 150 })), from: first.src } };
    saveSettings({ colorCutouts: all });
  }
}

const s = getSettings();
if (!s.hero?.length) {
  const slides = [
    ['hero-1.webp', 'Summer in bloom', 'Breezy dresses made for Sri Lankan sunshine.', '/shop.html?category=dresses'],
    ['hero-2.webp', 'Evening edit', 'Party dresses and gowns, tailored to your size.', '/shop.html?category=party-dresses'],
    ['hero-3.webp', 'Made to measure', 'Create your 3D avatar and order your exact fit.', '/fitting-room.html'],
  ];
  const hero = [];
  for (const [f, title, subtitle, link] of slides) { const im = await saveProductImage(read(f)); hero.push({ src: im.src, thumb: im.thumb, tryon: im.tryon, title, subtitle, link }); }
  saveSettings({ hero });
}
// Garment cut-outs for the Tuutoo pieces (used by "Shop the look" once they are on sale).
{
  const cutouts = { ...(getSettings().cutouts || {}) };
  const files = { 'TT-001': 'red', 'TT-002': 'leaf', 'TT-003': 'lilac', 'TT-004': 'cats', 'TT-005': 'lotus', 'TT-006': 'folk', 'TT-007': 'kurta', 'TT-008': 'daisy' };
  let added = 0;
  for (const [sku, f] of Object.entries(files)) {
    const row = db.prepare('SELECT id FROM products WHERE sku = ?').get(sku);
    const file = path.join(ROOT, 'seed-data', 'cutouts', `tt-${f}-garment.webp`);
    if (!row || cutouts[row.id] || !fs.existsSync(file)) continue;
    cutouts[row.id] = await saveBannerImage(fs.readFileSync(file), { maxWidth: 900, minWidth: 150 });
    added++;
  }
  if (added) saveSettings({ cutouts });
}

// 3D fitting room: shape, back photo and garment-only cut-outs made in Admin for the pieces that have them.
{
  const tryon = { 'TT-006': { style: 'polo', back: 1, front: 'tt-folk-front.webp', backCut: 'tt-folk-back.webp' } };
  for (const [sku, t] of Object.entries(tryon)) {
    const row = db.prepare('SELECT id, images, try_on_cut FROM products WHERE sku = ?').get(sku);
    if (!row || row.try_on_cut) continue;
    const imgs = json(row.images, []);
    const cut = async (f) => { const file = path.join(ROOT, 'seed-data', 'tryon', f); return fs.existsSync(file) ? JSON.stringify(await saveBannerImage(fs.readFileSync(file), { maxWidth: 1200, minWidth: 150 })) : null; };
    db.prepare('UPDATE products SET garment_style = ?, try_on_back = ?, try_on_cut = ?, try_on_back_cut = ? WHERE id = ?')
      .run(t.style, imgs[t.back]?.tryon || null, await cut(t.front), await cut(t.backCut), row.id);
  }
}

// Sample fabrics (seed-data/fabrics) on each Tuutoo piece, so "made to order in this fabric" shows on the
// preview. Only added when a product has no fabrics yet — Admin → Products → Fabrics can change them.
{
  const samples = [['Navy polka cotton', 'navy-polka'], ['Cream cherry linen', 'cream-cherry'], ['Sage gingham', 'sage-gingham'],
    ['Blush stripe cotton', 'blush-stripe'], ['Mustard linen', 'mustard-linen'], ['Black floral rayon', 'black-floral']];
  const dir = path.join(ROOT, 'seed-data', 'fabrics');
  for (const [sku] of tuutoo) {
    const row = db.prepare('SELECT id, fabrics FROM products WHERE sku = ?').get(sku);
    if (!row || (json(row.fabrics, []) || []).length) continue;
    const list = [];
    for (const [name, f] of samples) {
      const file = path.join(dir, `${f}.webp`);
      if (fs.existsSync(file)) list.push({ id: randomToken(6), name, ...(await saveFabricImage(fs.readFileSync(file))) });
    }
    if (list.length) db.prepare('UPDATE products SET fabrics = ? WHERE id = ?').run(JSON.stringify(list), row.id);
  }
}

// Fabric preview masks (where the clothes are in each colour's first photo), made by the admin cut-out AI and
// saved in seed-data/fabric-masks as <sku>[-<colour>].webp, so a chosen fabric shows on the design straight away.
{
  const dir = path.join(ROOT, 'seed-data', 'fabric-masks');
  const all = { ...(getSettings().fabricMasks || {}) };
  let changed = false;
  for (const [sku] of tuutoo) {
    const row = db.prepare('SELECT id, images, fabrics FROM products WHERE sku = ?').get(sku);
    if (!row || !(json(row.fabrics, []) || []).length) continue;
    const imgs = json(row.images, []);
    const names = [...new Set(imgs.map((im) => im.color).filter(Boolean))];
    for (const key of names.length ? names : ['_']) {
      const file = path.join(dir, `${sku.toLowerCase()}${key === '_' ? '' : `-${key.toLowerCase()}`}.webp`);
      const photo = key === '_' ? imgs[0] : imgs.find((im) => im.color === key);
      if (!photo || all[row.id]?.[key] || !fs.existsSync(file)) continue;
      const im = await saveBannerImage(fs.readFileSync(file), { maxWidth: 1000, minWidth: 100 });
      all[row.id] = { ...(all[row.id] || {}), [key]: { src: im.src, from: photo.src } };
      changed = true;
    }
  }
  if (changed) saveSettings({ fabricMasks: all });
}

// A sample gift pack (seed-data/giftpacks) so the Gift Packs page isn't empty on the preview.
// Only added when the shop has no gift packs yet — Admin → Gift packs can change or delete it.
if (!db.prepare('SELECT 1 FROM gift_packs LIMIT 1').get()) {
  const dir = path.join(ROOT, 'seed-data', 'giftpacks');
  const id = (sku) => db.prepare('SELECT id FROM products WHERE sku = ?').get(sku)?.id;
  const ids = ['TT-003', 'TT-002'].map(id).filter(Boolean);
  const cover = path.join(dir, 'birthday-pack-cover.webp'), card = path.join(dir, 'birthday-card.webp');
  if (ids.length === 2 && fs.existsSync(cover) && fs.existsSync(card)) {
    const c = await saveGiftImage(fs.readFileSync(cover));
    const k = await saveGiftImage(fs.readFileSync(card));
    const items = [...ids.map((productId) => ({ type: 'product', productId })), { type: 'extra', name: 'Birthday card', image: { src: k.src, thumb: k.thumb } }];
    db.prepare('INSERT INTO gift_packs (slug, name, description, price, compare_price, cover, items, active, sort) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0)').run(
      'birthday-surprise-pack', 'Birthday Surprise Pack', 'Two of our favourite dresses with a birthday card — wrapped together, ready to give.',
      950000, 1140000, JSON.stringify(c), JSON.stringify(items));
  }
}

// "The Sale Edit" looks on the homepage (Admin → Sale lookbook can change them).
if (!getSettings().looks?.length) {
  const id = (sku) => db.prepare('SELECT id FROM products WHERE sku = ?').get(sku)?.id;
  const looks = [];
  for (const [i, [title, skus]] of [
    ['Red weekend', ['TT-001', 'TT-008', 'TT-006']],
    ['Pastel tiers', ['TT-003', 'TT-004', 'TT-001']],
    ['Black heritage', ['TT-007', 'TT-002', 'TT-008']],
    ['Navy line-art', ['TT-005', 'TT-006', 'TT-004']],
    ['Folk & denim', ['TT-006', 'TT-002', 'TT-003']],
  ].entries()) {
    const file = path.join(ROOT, 'seed-data', 'looks', `look-${i + 1}.webp`);
    const productIds = skus.map(id).filter(Boolean);
    if (!fs.existsSync(file) || !productIds.length) continue;
    looks.push({ title, image: await saveBannerImage(fs.readFileSync(file), { maxWidth: 1200, minWidth: 300 }), productIds });
  }
  if (looks.length) saveSettings({ looks });
}
if (!s.banner) {
  // Full-width homepage banner (Admin → Settings can replace or remove it).
  const b = await saveBannerImage(read('banner-1.webp'), { maxWidth: 2400, minWidth: 1200 });
  saveSettings({ banner: { ...b, link: '/shop.html?category=dresses', alt: 'Tuutoo Clothing — new dresses' } });
}
console.log(`Categories and banners ready. Created ${createdTT} Tuutoo products (SKU TT-xxx) and ${created} demo products (SKU DEMO-xxx). Remove them later with: npm run seed -- --remove-demo`);
