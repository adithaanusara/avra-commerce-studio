// Homepage hero slides (Admin → Homepage hero): images and/or videos, each with an optional phone version.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { bad, randomToken } from './util.js';
import { saveBannerImage } from './images.js';

export const MAX_SLIDES = 8;
export const MAX_VIDEO_BYTES = 40 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

const VIDEO_CODECS = new Set(['avc1', 'avc3', 'av01', 'vp09']);
const HEVC = new Set(['hvc1', 'hev1']);

/**
 * Real video type from the file's own bytes (the browser-sent MIME type is ignored).
 * Returns 'mp4' | 'webm'; throws a friendly 400 for anything else, including HEVC (H.265),
 * which iPhones record by default but many Android phones and Windows PCs can't play.
 */
export function checkVideo(buf) {
  if (buf.length > 16 && buf.toString('latin1', 4, 8) === 'ftyp') {
    // Codec of each track: the 4 characters after the first sample-description entry ("stsd" box).
    const codecs = new Set();
    for (let i = buf.indexOf('stsd'); i !== -1 && i + 20 <= buf.length; i = buf.indexOf('stsd', i + 4)) codecs.add(buf.toString('latin1', i + 16, i + 20));
    if ([...codecs].some((c) => HEVC.has(c))) throw bad('This video is HEVC / H.265 (the iPhone default), which many Android phones and Windows PCs can’t play. Export it as MP4 with H.264 (e.g. in CapCut, or iPhone Settings → Camera → Formats → Most Compatible) and upload again.');
    if (![...codecs].some((c) => VIDEO_CODECS.has(c))) throw bad('Couldn’t read this video. Upload an MP4 (H.264) or WebM file.');
    return 'mp4';
  }
  if (buf.length > 4 && buf.readUInt32BE(0) === 0x1a45dfa3) {
    if (!buf.subarray(0, 64).includes('webm')) throw bad('MKV videos aren’t supported. Upload an MP4 (H.264) or WebM file.');
    return 'webm';
  }
  throw bad('Videos must be MP4 (H.264) or WebM.');
}

export function saveHeroVideo(buf) {
  if (buf.length > MAX_VIDEO_BYTES) throw bad('Video is too large (max 40 MB).');
  const ext = checkVideo(buf);
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const name = `${randomToken(12)}.${ext}`;
  fs.writeFileSync(path.join(config.uploadDir, name), buf, { flag: 'wx' });
  return `/uploads/${name}`;
}

export async function saveHeroImage(buf, phone) {
  if (buf.length > MAX_IMAGE_BYTES) throw bad('Image is too large (max 25 MB).');
  const im = await saveBannerImage(buf, phone ? { maxWidth: 1200, minWidth: 600 } : { maxWidth: 2400, minWidth: 1200 });
  return { src: im.src, width: im.width, height: im.height };
}

/** Still shown before a video starts (made from its first frame in the admin browser). */
export async function saveHeroPoster(buf) {
  if (buf.length > MAX_IMAGE_BYTES) throw bad('Cover image is too large (max 25 MB).');
  return (await saveBannerImage(buf, { maxWidth: 1920, minWidth: 320 })).src;
}

const UPLOAD = /^\/uploads\/[A-Za-z0-9_-]+(-t)?\.(webp|jpg|mp4|webm)$/;
// Optional smaller/sharper encodings of a slide video (AV1 / VP9 WebM). The browser plays the first one it can,
// else `src` (the H.264 MP4 every browser plays). A new upload for that side drops them (and their files).
const ALT_TYPES = new Set(['video/webm; codecs="av01.0.08M.08, opus"', 'video/webm; codecs="vp9, opus"', 'video/mp4; codecs="avc1.640028, mp4a.40.2"']);
const alts = (m) => (Array.isArray(m?.alts) ? m.alts : []).filter((a) => a && ALT_TYPES.has(a.type) && typeof a.src === 'string' && UPLOAD.test(a.src)).slice(0, 3);
export function heroFiles(slide) {
  return [slide?.desktop, slide?.mobile].flatMap((m) => [m?.src, m?.poster, ...alts(m).map((a) => a.src)]).concat(slide?.legacy || []).filter((p) => typeof p === 'string' && UPLOAD.test(p));
}
export function deleteHeroFiles(paths) {
  for (const p of paths) if (UPLOAD.test(p)) fs.rm(path.join(config.uploadDir, path.basename(p)), { force: true }, () => {});
}

/** Slides as stored; older image-only slides ({src, thumb, title, …}) are read as image slides. */
export function heroSlides(settings) {
  return (Array.isArray(settings.hero) ? settings.hero : []).map((s, i) => {
    if (s?.desktop) return s;
    return { id: `old${i}`, type: 'image', desktop: { src: s?.src }, mobile: null, title: s?.title || '', subtitle: s?.subtitle || '', link: s?.link || '', alt: '', legacy: [s?.thumb, s?.tryon].filter(Boolean) };
  }).filter((s) => s.desktop?.src);
}

/** What the storefront needs (no internal fields). */
export function publicHero(settings) {
  const media = (m) => m && { src: m.src, poster: m.poster || '', width: m.width || 0, height: m.height || 0, ...(alts(m).length ? { alts: alts(m).map(({ src, type }) => ({ src, type })) } : {}) };
  return heroSlides(settings).map((s) => ({ type: s.type, desktop: media(s.desktop), mobile: media(s.mobile), title: s.title, subtitle: s.subtitle, link: s.link, alt: s.alt }));
}
