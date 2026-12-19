// Shows a design in another fabric, in 2D: the clothes area of the photo (a mask made in the admin by the
// cut-out AI) is filled with the fabric, tiled at a believable scale, then the photo's own light and shade
// (folds, seams, the printed design) is laid back over it. Everything outside the clothes stays as photographed.
// Runs in the browser on same-origin images; the result is a blob: URL, cached per photo + fabric.

const cache = new Map();

const load = (src) => new Promise((resolve, reject) => {
  const im = new Image();
  im.decoding = 'async';
  im.onload = () => resolve(im);
  im.onerror = () => reject(new Error('Image failed to load'));
  im.src = src;
});

export function fabricPreview(photoSrc, maskSrc, fabricSrc) {
  const key = `${photoSrc}|${maskSrc}|${fabricSrc}`;
  if (!cache.has(key)) {
    const job = draw(photoSrc, maskSrc, fabricSrc);
    job.catch(() => cache.delete(key));
    cache.set(key, job);
  }
  return cache.get(key);
}

async function draw(photoSrc, maskSrc, fabricSrc) {
  const [photo, mask, fabric] = await Promise.all([load(photoSrc), load(maskSrc), load(fabricSrc)]);
  const W = photo.naturalWidth, H = photo.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d', { willReadFrequently: true });

  g.drawImage(mask, 0, 0, W, H);
  const A = g.getImageData(0, 0, W, H).data;
  g.clearRect(0, 0, W, H);
  g.drawImage(photo, 0, 0, W, H);
  const img = g.getImageData(0, 0, W, H);
  const P = img.data;

  // Brightness of the clothes: the median is the cloth's own tone (a print or a shadow doesn't move it).
  const hist = new Uint32Array(256);
  let count = 0, y0 = H, y1 = 0;
  for (let i = 0, px = 0; i < P.length; i += 4, px++) {
    if (A[i + 3] < 128) continue;
    hist[(P[i] * 0.299 + P[i + 1] * 0.587 + P[i + 2] * 0.114) | 0]++;
    count++;
    const y = (px / W) | 0;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (!count) throw new Error('No clothes in the mask');
  let median = 0;
  for (let acc = 0; median < 255; median++) { acc += hist[median]; if (acc >= count / 2) break; }

  // The fabric, tiled: about three repeats down the length of the garment.
  const tileH = Math.max(140, (y1 - y0) / 3);
  const tileW = tileH * (fabric.naturalWidth / fabric.naturalHeight);
  const tile = document.createElement('canvas');
  tile.width = Math.max(1, Math.round(tileW)); tile.height = Math.max(1, Math.round(tileH));
  const tg = tile.getContext('2d');
  tg.imageSmoothingQuality = 'high';
  tg.drawImage(fabric, 0, 0, tile.width, tile.height);
  g.clearRect(0, 0, W, H);
  g.fillStyle = g.createPattern(tile, 'repeat');
  g.fillRect(0, 0, W, H);
  const F = g.getImageData(0, 0, W, H).data;

  // Light and shade from the photo, relative to the cloth's tone: below 1 darkens the fabric (folds, a dark
  // print), above 1 lifts it towards white (highlights, a light print).
  const k = 28, base = median + k;
  for (let i = 0; i < P.length; i += 4) {
    const a = A[i + 3] / 255;
    if (a <= 0.01) continue;
    const L = P[i] * 0.299 + P[i + 1] * 0.587 + P[i + 2] * 0.114;
    const s = Math.min(1.7, Math.max(0.22, (L + k) / base));
    for (let c = 0; c < 3; c++) {
      const f = F[i + c];
      const shaded = s <= 1 ? f * Math.pow(s, 0.95) : f + (255 - f) * Math.min(1, (s - 1) * 0.75);
      P[i + c] = P[i + c] * (1 - a) + shaded * a;
    }
  }
  g.putImageData(img, 0, 0);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.92));
  if (!blob) throw new Error('Could not draw the preview');
  return URL.createObjectURL(blob);
}
