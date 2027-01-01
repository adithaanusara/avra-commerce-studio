import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { config } from './config.js';
import { bad, randomToken } from './util.js';

sharp.cache(false);

/** Detects real image type from magic bytes (ignores client-supplied MIME). */
export function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/**
 * Re-encodes an uploaded image (strips EXIF/GPS metadata, normalizes orientation)
 * into a large WebP and a 600×900 (2:3) thumbnail. Returns {src, thumb} public paths.
 */
export async function saveProductImage(buf) {
  if (!sniff(buf)) throw bad('Images must be JPG, PNG or WebP.');
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const id = randomToken(12);
  const img = sharp(buf, { limitInputPixels: 120_000_000 }).rotate();
  const meta = await img.metadata();
  if (!meta.width || meta.width < 300 || meta.height < 300) throw bad('Images must be at least 300×300 pixels.');
  await img.clone().resize({ width: 1600, height: 2000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toFile(path.join(config.uploadDir, `${id}.webp`));
  await img.clone().resize({ width: 600, height: 900, fit: 'cover', position: 'attention' }).webp({ quality: 80 }).toFile(path.join(config.uploadDir, `${id}-t.webp`));
  // JPEG copy for the 3D try-on (the studio accepts JPG/PNG/WebP; JPEG keeps decoding universal).
  await img.clone().resize({ width: 1400, height: 1800, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toFile(path.join(config.uploadDir, `${id}.jpg`));
  return { src: `/uploads/${id}.webp`, thumb: `/uploads/${id}-t.webp`, tryon: `/uploads/${id}.jpg` };
}

/** Wide banner: no cropping (the whole design stays visible), resized to maxWidth and re-encoded as WebP. */
export async function saveBannerImage(buf, { maxWidth = 2400, minWidth = 1000 } = {}) {
  if (!sniff(buf)) throw bad('Images must be JPG, PNG or WebP.');
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const img = sharp(buf, { limitInputPixels: 120_000_000 }).rotate();
  const meta = await img.metadata();
  if (!meta.width || meta.width < minWidth) throw bad(`Banner image must be at least ${minWidth}px wide.`);
  const id = randomToken(12);
  const info = await img.resize({ width: maxWidth, withoutEnlargement: true }).webp({ quality: 95, smartSubsample: true, effort: 6 })
    .toFile(path.join(config.uploadDir, `${id}.webp`));
  return { src: `/uploads/${id}.webp`, width: info.width, height: info.height };
}

/** Women-menu picture: cropped to 4:5 around the most interesting part (the model), WebP. */
export async function saveMenuImage(buf) {
  if (!sniff(buf)) throw bad('Images must be JPG, PNG or WebP.');
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const img = sharp(buf, { limitInputPixels: 120_000_000 }).rotate();
  const meta = await img.metadata();
  if (!meta.width || meta.width < 400 || meta.height < 400) throw bad('Menu pictures must be at least 400×500 pixels.');
  const id = randomToken(12);
  await img.resize({ width: 900, height: 1125, fit: 'cover', position: 'attention' }).webp({ quality: 85 }).toFile(path.join(config.uploadDir, `${id}.webp`));
  return `/uploads/${id}.webp`;
}

/**
 * Fabric photo: kept large and sharp (it can later be used as the cloth texture on a 2D/3D model)
 * plus a square swatch thumbnail.
 */
export async function saveFabricImage(buf) {
  if (!sniff(buf)) throw bad('Images must be JPG, PNG or WebP.');
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const img = sharp(buf, { limitInputPixels: 120_000_000 }).rotate();
  const meta = await img.metadata();
  if (!meta.width || meta.width < 200 || meta.height < 200) throw bad('Fabric photos must be at least 200×200 pixels.');
  const id = randomToken(12);
  const info = await img.clone().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 92, smartSubsample: true }).toFile(path.join(config.uploadDir, `${id}.webp`));
  await img.clone().resize({ width: 320, height: 320, fit: 'cover' }).webp({ quality: 84 }).toFile(path.join(config.uploadDir, `${id}-t.webp`));
  return { src: `/uploads/${id}.webp`, thumb: `/uploads/${id}-t.webp`, width: info.width, height: info.height };
}

/** Gift pack photo (the pack's cover, or an extra such as a card): whole picture kept, plus a 4:5 thumbnail. */
export async function saveGiftImage(buf) {
  if (!sniff(buf)) throw bad('Images must be JPG, PNG or WebP.');
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const img = sharp(buf, { limitInputPixels: 120_000_000 }).rotate();
  const meta = await img.metadata();
  if (!meta.width || meta.width < 300 || meta.height < 300) throw bad('Gift pack pictures must be at least 300×300 pixels.');
  const id = randomToken(12);
  const info = await img.clone().resize({ width: 1600, height: 2000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toFile(path.join(config.uploadDir, `${id}.webp`));
  await img.clone().resize({ width: 600, height: 750, fit: 'cover', position: 'attention' }).webp({ quality: 82 }).toFile(path.join(config.uploadDir, `${id}-t.webp`));
  return { src: `/uploads/${id}.webp`, thumb: `/uploads/${id}-t.webp`, width: info.width, height: info.height };
}

export function deleteImageFiles(images) {
  for (const im of images || []) {
    for (const p of [im.src, im.thumb, im.tryon]) {
      if (typeof p !== 'string' || !/^\/uploads\/[A-Za-z0-9_-]+(-t)?\.(webp|jpg)$/.test(p)) continue;
      fs.rm(path.join(config.uploadDir, path.basename(p)), { force: true }, () => {});
    }
  }
}
