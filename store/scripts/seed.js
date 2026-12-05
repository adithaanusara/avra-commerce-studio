// Seeds categories and a handful of clearly-marked DEMO products with generated
// placeholder artwork so the storefront can be previewed before real photos are added.
//   npm run seed                 -> add categories + demo products (skips existing SKUs)
//   npm run seed -- --remove-demo -> delete all products whose SKU starts with DEMO-
import sharp from 'sharp';
import { db } from '../lib/db.js';
import { saveProductImage, deleteImageFiles } from '../lib/images.js';
import { slugify, json } from '../lib/util.js';

if (process.argv.includes('--remove-demo')) {
  const rows = db.prepare(`SELECT id, images FROM products WHERE sku LIKE 'DEMO-%'`).all();
  for (const r of rows) { deleteImageFiles(json(r.images, [])); db.prepare('DELETE FROM products WHERE id = ?').run(r.id); }
  console.log(`Removed ${rows.length} demo products.`);
  process.exit(0);
}

const categories = ['Dresses', 'Maxi Dresses', 'Party Dresses', 'Tops & Blouses', 'Skirts', 'Pants', 'Co-ord Sets', 'Sale'];
categories.forEach((name, i) => {
  db.prepare('INSERT OR IGNORE INTO categories (name, slug, sort) VALUES (?, ?, ?)').run(name, slugify(name), i);
});
const cat = (name) => db.prepare('SELECT id FROM categories WHERE slug = ?').get(slugify(name)).id;

const palette = [['#c9a28f', '#f3e6dc'], ['#7d8f7a', '#e5ebe0'], ['#2f3a4f', '#d9dde6'], ['#b5544a', '#f2dcd6'], ['#d8b26e', '#f6eedb'], ['#5e4b6b', '#e6dfeb'], ['#1f1f1f', '#e8e4df'], ['#8aa6c1', '#e4edf5']];

function dressSvg([fg, bg], kind, label) {
  const shapes = {
    dress: 'M250 150 Q300 135 350 150 L362 245 Q362 262 352 275 L455 760 Q300 800 145 760 L248 275 Q238 262 238 245 Z',
    maxi: 'M252 150 Q300 136 348 150 L360 250 Q358 268 348 280 L430 860 Q300 890 170 860 L252 280 Q242 268 240 250 Z',
    top: 'M230 170 Q300 150 370 170 L455 230 L420 300 L380 280 L385 520 Q300 540 215 520 L220 280 L180 300 L145 230 Z',
    skirt: 'M220 300 L380 300 L440 760 Q300 790 160 760 Z',
    pants: 'M225 250 L375 250 L395 860 L320 860 L300 420 L280 860 L205 860 Z',
  };
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1440" viewBox="0 0 600 960">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="#ffffff"/></linearGradient>
  <linearGradient id="d" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${fg}"/><stop offset="1" stop-color="${fg}" stop-opacity=".78"/></linearGradient></defs>
  <rect width="600" height="960" fill="url(#g)"/>
  <ellipse cx="300" cy="905" rx="170" ry="16" fill="#000" opacity=".06"/>
  <path d="${shapes[kind]}" fill="url(#d)"/>
  <text x="300" y="935" text-anchor="middle" font-family="Georgia, serif" font-size="20" letter-spacing="6" fill="#00000055">${label}</text>
</svg>`);
}

const demo = [
  ['Rosé Wrap Midi Dress', 'Dresses', 5750, 6900, 'dress', 110, 20],
  ['Sage Linen Shirt Dress', 'Dresses', 6250, null, 'dress', 105, 25],
  ['Midnight Satin Slip Dress', 'Party Dresses', 7450, null, 'dress', 115, 0],
  ['Terracotta Tiered Maxi', 'Maxi Dresses', 6950, 8200, 'maxi', 140, 0],
  ['Golden Hour Halter Maxi', 'Maxi Dresses', 7250, null, 'maxi', 140, 0],
  ['Lilac Puff Sleeve Blouse', 'Tops & Blouses', 3450, null, 'top', 60, 25],
  ['Classic Black Square Neck Top', 'Tops & Blouses', 2950, null, 'top', 55, 0],
  ['Sky Pleated Midi Skirt', 'Skirts', 3950, 4650, 'skirt', null, null],
  ['Ivory Wide Leg Trousers', 'Pants', 4450, null, 'pants', null, null],
  ['Blush A-Line Party Dress', 'Party Dresses', 8450, null, 'dress', 100, 20],
  ['Olive Utility Shirt Dress', 'Dresses', 5950, null, 'dress', 100, 45],
  ['Navy Polka Wrap Dress', 'Sale', 3850, 5450, 'dress', 105, 20],
];

let created = 0;
for (const [i, [name, category, price, compare, kind, length, sleeve]] of demo.entries()) {
  const sku = `DEMO-${String(i + 1).padStart(3, '0')}`;
  if (db.prepare('SELECT 1 FROM products WHERE sku = ?').get(sku)) continue;
  const images = [];
  for (const [j, p] of [palette[i % palette.length], palette[(i + 3) % palette.length]].entries()) {
    const png = await sharp(dressSvg(j ? [palette[i % palette.length][0], p[1]] : p, kind, 'TUUTOO · DEMO')).png().toBuffer();
    images.push(await saveProductImage(png));
  }
  const sizes = kind === 'pants' || kind === 'skirt' ? ['S', 'M', 'L', 'XL'] : ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
  db.prepare(`INSERT INTO products (sku, slug, name, description, category_id, price, compare_price, sizes, stock, images, try_on_image, garment_type, garment_length, sleeve_length, customizable, featured, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`).run(
    sku, slugify(name), name,
    `DEMO PRODUCT — replace with real photos and details from the admin panel.\n\nFlowy, breathable fabric made in Sri Lanka. Model is 5'5" and wears size S.\nGentle hand wash or dry clean.`,
    cat(category), price * 100, compare ? compare * 100 : null, JSON.stringify(sizes), 8 + (i % 5) * 3,
    JSON.stringify(images), images[0].tryon, ['dress', 'maxi'].includes(kind) ? 'dress' : kind === 'top' ? 'shirt' : 'other',
    length, sleeve, kind === 'pants' ? 0 : 1, i < 8 ? 1 : 0);
  created++;
}
console.log(`Categories ready. Created ${created} demo products (SKU DEMO-xxx). Remove them later with: npm run seed -- --remove-demo`);
