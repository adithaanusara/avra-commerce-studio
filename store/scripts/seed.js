// Seeds categories, homepage banners and DEMO products with sample photos
// (seed-data/images, Unsplash License — see seed-data/CREDITS.md) so the store
// looks complete before the client's real product photos are uploaded.
//   npm run seed                  -> add categories, banners and demo products (skips existing SKUs)
//   npm run seed -- --remove-demo -> delete all products whose SKU starts with DEMO-
import fs from 'node:fs';
import path from 'node:path';
import { db, getSettings, saveSettings } from '../lib/db.js';
import { ROOT } from '../lib/config.js';
import { saveProductImage, deleteImageFiles } from '../lib/images.js';
import { slugify, json } from '../lib/util.js';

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

let created = 0;
for (const [i, [name, category, price, compare, imgs, type, length, sleeve, desc]] of demo.entries()) {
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

// Real Tuutoo pieces — photos from the brand's own video and studio shoot (seed-data/images/tt-*.webp).
// SKU TT-xxx so `--remove-demo` keeps them. Prices are starting values — confirm them in Admin.
// [name, category, price, images, garmentType, length, sleeve, description]
const tuutoo = [
  ['Red Butterfly V-Back Tee Dress', 'Dresses', 3950, ['tt-red-1', 'tt-red-2', 'tt-bfly-red-1', 'tt-bfly-red-2'], 'dress', 95, 22, 'Relaxed knee-length tee dress in deep red with a holographic TUUTOO chest logo, a deep V-back and a large butterfly print across the back. Side pockets.'],
  ['Black Butterfly V-Back Tee', 'T-Shirts', 2950, ['tt-bfly-black-1', 'tt-bfly-black-2'], 'shirt', 70, 22, 'Our signature V-back tee in black, finished with a bold multicolour butterfly print on the back.'],
  ['Black "Cool" Graphic Tee', 'T-Shirts', 2750, ['tt-cool-1', 'tt-cool-2'], 'shirt', 72, 22, 'Easy oversized black tee with a playful front graphic and side pockets.'],
  ['Black Cameo Back-Print Tee', 'T-Shirts', 2850, ['tt-cameo-1', 'tt-cameo-2'], 'shirt', 70, 22, 'Minimal black tee with a framed cameo print on the back — simple from the front, a detail from behind.'],
  ['Pastel Butterfly Tiered Cami Dress', 'Dresses', 4950, ['tt-pastel-1', 'tt-pastel-2'], 'dress', 100, 0, 'Strappy tiered dress in pink, yellow, lilac, mint and blue with a butterfly print on the bodice.'],
  ['Rainbow Colour-Block Tee Dress', 'Dresses', 4650, ['tt-rainbow-1', 'tt-rainbow-2'], 'dress', 95, 22, 'Comfy tee dress in rainbow colour blocks with a "Let your colors shine" print and side pockets.'],
  ['White Heart Patch Shift Dress', 'Dresses', 4450, ['tt-heart-1'], 'dress', 98, 0, 'Sleeveless white shift dress with black and blue-check heart patches.'],
  ['Mustard Koi Shirt Dress', 'Dresses', 4850, ['tt-mustard-1'], 'dress', 105, 22, 'Button-front shirt dress in mustard with an embroidered koi fish on the chest.'],
  ['Black Koi Shirt Dress', 'Dresses', 4850, ['tt-blackshirt-1'], 'dress', 105, 22, 'Button-front shirt dress in black with a colourful embroidered koi fish on the chest.'],
  // Studio shoot (front + back photos supplied by the brand).
  ['Black Gold-Leaf Shirt Dress', 'Dresses', 5450, ['tt-leaf-1', 'tt-leaf-2'], 'dress', 110, 58, 'Button-front black shirt dress with a gold leaf print on the pocket and a large leaf motif across the back. Curved hem and side pockets.'],
  ['Lilac Butterfly Tiered Cami Dress', 'Dresses', 4950, ['tt-lilac-1', 'tt-lilac-2'], 'dress', 110, 0, 'Five-tier cami dress in lilac, yellow, pink, sky blue and mint with braided straps and a butterfly print on the bodice.'],
  ['Navy Cat Print Tee Dress', 'Dresses', 4250, ['tt-cats-1', 'tt-cats-2'], 'dress', 120, 22, 'Long, easy navy tee dress with a playful nine-cat front print, a holographic TUUTOO logo on the back and side pockets.'],
  ['Navy Lotus Line-Art Shirt Dress', 'Dresses', 5450, ['tt-lotus-1', 'tt-lotus-2'], 'dress', 105, 45, 'Navy shirt dress with wooden buttons, a lotus line-art pocket and a framed lotus print across the back.'],
  ['Two-Tone Folk Embroidered Tie Shirt', 'Tops & Blouses', 3950, ['tt-folk-1', 'tt-folk-2'], 'shirt', 55, 45, 'Cropped two-tone blue shirt with a tie front, rolled cuffs and white folk-art embroidery across the back yoke.'],
  ['Black Tribal Portrait Kurta', 'Dresses', 5950, ['tt-kurta-1', 'tt-kurta-2'], 'dress', 125, 45, 'Long black cotton kurta with white piping, a framed tribal portrait panel on the front and a smaller matching panel on the back. Side slits and pockets.'],
];
let createdTT = 0;
const ttBase = db.prepare("SELECT datetime('now') AS t").get().t;
const ttOrder = ['Red Butterfly V-Back Tee Dress', 'Black Gold-Leaf Shirt Dress', 'Lilac Butterfly Tiered Cami Dress', 'Navy Cat Print Tee Dress',
  'Navy Lotus Line-Art Shirt Dress', 'Two-Tone Folk Embroidered Tie Shirt', 'Black Tribal Portrait Kurta', 'Pastel Butterfly Tiered Cami Dress',
  'Black "Cool" Graphic Tee', 'Rainbow Colour-Block Tee Dress', 'Black Butterfly V-Back Tee', 'White Heart Patch Shift Dress',
  'Black Cameo Back-Print Tee', 'Mustard Koi Shirt Dress', 'Black Koi Shirt Dress'];
for (const [i, [name, category, price, imgs, type, length, sleeve, desc]] of tuutoo.entries()) {
  const sku = `TT-${String(i + 1).padStart(3, '0')}`;
  if (db.prepare('SELECT 1 FROM products WHERE sku = ?').get(sku)) continue;
  const images = [];
  for (const f of imgs) images.push(await saveProductImage(read(`${f}.webp`)));
  db.prepare(`INSERT INTO products (sku, slug, name, description, category_id, price, compare_price, sizes, stock, images, try_on_image, garment_type, garment_length, sleeve_length, customizable, featured, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, datetime(?, ?))`).run(
    sku, slugify(name), name, `${desc}\n\nAvailable in standard sizes or tailored to your measurements.\nGentle hand wash.`,
    cat(category), price * 100, JSON.stringify(['XS', 'S', 'M', 'L', 'XL', 'XXL']), 12,
    JSON.stringify(images), images[0].tryon, type, length, sleeve, ttBase, `-${Math.max(0, ttOrder.indexOf(name))} minutes`);
  createdTT++;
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
console.log(`Categories and banners ready. Created ${createdTT} Tuutoo products (SKU TT-xxx) and ${created} demo products (SKU DEMO-xxx). Remove them later with: npm run seed -- --remove-demo`);
