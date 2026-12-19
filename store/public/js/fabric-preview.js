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

  // Light and shade from the photo. Two parts: the fine detail (folds, seams, a printed design) against the
  // cloth's local tone, and the broad tone against the cloth's median, softened — so a design sewn from several
  // coloured panels (tiers, a two-tone yoke) doesn't come out as light and dark bands of the new fabric.
  const k = 28, N = W * H;
  const lum = new Float32Array(N), wt = new Float32Array(N);
  for (let i = 0, px = 0; px < N; i += 4, px++) {
    const a = A[i + 3] / 255;
    lum[px] = P[i] * 0.299 + P[i + 1] * 0.587 + P[i + 2] * 0.114;
    wt[px] = a > 0.5 ? 1 : 0;
  }
  const local = boxMean(lum, wt, W, H, Math.max(8, Math.round(W / 22)));
  const base = median + k;
  for (let i = 0, px = 0; px < N; i += 4, px++) {
    const a = A[i + 3] / 255;
    if (a <= 0.01) continue;
    const Lb = local[px] >= 0 ? local[px] : median;
    const s = Math.min(1.7, Math.max(0.22, ((lum[px] + k) / (Lb + k)) * Math.pow((Lb + k) / base, 0.3)));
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

// Mean of v over the clothes only (weights w) in a (2r+1)² box, via summed-area tables; -1 where there are none.
function boxMean(v, w, W, H, r) {
  const sv = new Float64Array((W + 1) * (H + 1)), sw = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let rv = 0, rw = 0;
    for (let x = 0; x < W; x++) {
      const i = y * W + x; rv += v[i] * w[i]; rw += w[i];
      const o = (y + 1) * (W + 1) + x + 1;
      sv[o] = sv[o - W - 1] + rv; sw[o] = sw[o - W - 1] + rw;
    }
  }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
      const a = y1 * (W + 1) + x1, b = y0 * (W + 1) + x1, c = y1 * (W + 1) + x0, d = y0 * (W + 1) + x0;
      const n = sw[a] - sw[b] - sw[c] + sw[d];
      out[y * W + x] = n > 0 ? (sv[a] - sv[b] - sv[c] + sv[d]) / n : -1;
    }
  }
  return out;
}
