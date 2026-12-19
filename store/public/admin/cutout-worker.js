// Automatic garment cut-out, run off the main thread in the admin's browser.
// In: { id, bitmap: ImageBitmap }   Out: { id, blob } (transparent WebP of just the clothes) or { id, error }.
// Steps: clothing segmentation (u2net_cloth_seg) gives the garment area, a person matte (silueta) gives soft
// natural edges, then the mask is cleaned (close gaps, fill holes, keep the main piece) and the photo is trimmed.
import * as ort from '/vendor/ort/ort.webgpu.min.mjs';

ort.env.wasm.wasmPaths = '/vendor/ort/';
ort.env.wasm.numThreads = 1;
ort.env.logLevel = 'error';

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
const WORK = 1600, OUT_H = 1100;
const sessions = {};
const say = (id, stage, pct) => postMessage({ id, progress: { stage, pct } });

async function fetchModel(name, onPct) {
  const res = await fetch(`/api/admin/cutout-models/${name}`, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(res.status === 401 ? 'Please sign in again.' : 'Could not load the cut-out model.');
  const total = +res.headers.get('content-length') || 0;
  const reader = res.body.getReader();
  const parts = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    if (total) onPct(got / total);
  }
  const buf = new Uint8Array(got); let o = 0;
  for (const p of parts) { buf.set(p, o); o += p.length; }
  return buf;
}

const modelBytes = {}, usedEp = {};
/** Run a model. Some graphs load on WebGPU but then fail at run time (e.g. MaxPool with ceil);
    in that case switch that model to the plain WASM engine once and run again. */
async function runModel(name, feeds) {
  const s = await sessions[name];
  try { return await s.run(feeds); } catch (e) {
    if (usedEp[name] !== 'webgpu') throw e;
    const w = await ort.InferenceSession.create(modelBytes[name], { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    usedEp[name] = 'wasm'; sessions[name] = Promise.resolve(w);
    return w.run(feeds);
  }
}

async function session(name, id, label, from, to) {
  if (!sessions[name]) {
    sessions[name] = (async () => {
      const bytes = await fetchModel(name, (f) => say(id, label, from + (to - from) * f));
      modelBytes[name] = bytes;
      for (const ep of ['webgpu', 'wasm']) {
        try { const s = await ort.InferenceSession.create(bytes, { executionProviders: [ep], graphOptimizationLevel: 'all' }); usedEp[name] = ep; return s; } catch { /* try next */ }
      }
      throw new Error('This browser cannot run the cut-out model. Use a recent Chrome or Edge.');
    })().catch((e) => { delete sessions[name]; throw e; });
  }
  return sessions[name];
}

/** RGBA pixels → normalised CHW float tensor, the same way rembg feeds U²-Net models. */
function tensorFrom(bitmapCanvas, size) {
  const c = new OffscreenCanvas(size, size), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmapCanvas, 0, 0, size, size);
  const px = g.getImageData(0, 0, size, size).data, n = size * size;
  let max = 1;
  for (let i = 0; i < px.length; i += 4) max = Math.max(max, px[i], px[i + 1], px[i + 2]);
  const t = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let ch = 0; ch < 3; ch++) t[ch * n + i] = (px[i * 4 + ch] / max - MEAN[ch]) / STD[ch];
  return new ort.Tensor('float32', t, [1, 3, size, size]);
}

/** Grey mask (size×size, 0–255) scaled smoothly to W×H. */
function upscale(mask, size, W, H) {
  const src = new OffscreenCanvas(size, size), g = src.getContext('2d');
  const im = g.createImageData(size, size);
  for (let i = 0; i < mask.length; i++) { const v = mask[i]; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0);
  const dst = new OffscreenCanvas(W, H), d = dst.getContext('2d');
  d.imageSmoothingQuality = 'high';
  d.drawImage(src, 0, 0, W, H);
  const px = d.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4];
  return out;
}

/* ---------- Binary mask helpers (Uint8Array of 0/1, W×H) ---------- */
function boxCount(m, W, H, r) {
  // Integral image; returns a function giving the count of 1s in the (2r+1)² window around (x, y).
  const I = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) { row += m[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; }
  }
  return (x, y) => {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r + 1), y1 = Math.min(H, y + r + 1);
    return [I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0], (x1 - x0) * (y1 - y0)];
  };
}
function dilate(m, W, H, r) { const c = boxCount(m, W, H, r), o = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) o[y * W + x] = c(x, y)[0] > 0 ? 1 : 0; return o; }
function erode(m, W, H, r) { const c = boxCount(m, W, H, r), o = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [s, a] = c(x, y); o[y * W + x] = s === a ? 1 : 0; } return o; }
function fillHoles(m, W, H) {
  // Flood the background in from the border; anything not reached and not mask is a hole.
  const seen = new Uint8Array(W * H), stack = [];
  const push = (i) => { if (!m[i] && !seen[i]) { seen[i] = 1; stack.push(i); } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  while (stack.length) {
    const i = stack.pop(), x = i % W;
    if (x > 0) push(i - 1); if (x < W - 1) push(i + 1); if (i >= W) push(i - W); if (i < W * (H - 1)) push(i + W);
  }
  const o = new Uint8Array(W * H);
  for (let i = 0; i < o.length; i++) o[i] = m[i] || !seen[i] ? 1 : 0;
  return o;
}
function keepMain(m, W, H) {
  // Keep the biggest piece plus any part at least 15% of its size (e.g. a separate skirt).
  const lab = new Int32Array(W * H), sizes = [0], stack = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || lab[s]) continue;
    const id = sizes.length; let n = 0;
    lab[s] = id; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % W; n++;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < m.length && m[j] && !lab[j]) { lab[j] = id; stack.push(j); }
    }
    sizes.push(n);
  }
  const big = Math.max(0, ...sizes);
  const o = new Uint8Array(W * H);
  for (let i = 0; i < o.length; i++) o[i] = lab[i] && sizes[lab[i]] >= 0.15 * big ? 1 : 0;
  return o;
}
function blur(f, W, H, r) {
  // Separable box blur, three passes ≈ Gaussian.
  let a = f, b = new Float32Array(W * H);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < H; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * W + Math.min(W - 1, Math.max(0, x))]; for (let x = 0; x < W; x++) { b[y * W + x] = s / (2 * r + 1); s += a[y * W + Math.min(W - 1, x + r + 1)] - a[y * W + Math.max(0, x - r)]; } }
    for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y <= r; y++) s += b[Math.min(H - 1, Math.max(0, y)) * W + x]; for (let y = 0; y < H; y++) { a[y * W + x] = s / (2 * r + 1); s += b[Math.min(H - 1, y + r + 1) * W + x] - b[Math.max(0, y - r) * W + x]; } }
  }
  return a;
}

// Skin tones (YCbCr box): hands resting on a dress keep their own colour in the fabric preview.
function isSkin(rgba, i) {
  const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b, cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return r > g && g > b && r - b > 25 && cb > 77 && cb < 127 && cr > 135 && cr < 175;
}

// Tops: the cloth model sometimes misses a panel (e.g. a dark embroidered yoke). Within each row, between the
// leftmost and rightmost garment pixel, add person pixels whose colour is common in the garment already found.
// Skin and hair are not in the garment's palette, and a head beside a raised sleeve is not between two garment edges.
// whole: for the fabric preview mask — scan down to the hem, and in the lower part of the garment reach out to the
// person's own edges (the model can miss a whole side panel of a skirt); skin, hair and background still stay out.
function fillGaps(m, rgba, person, W, H, whole = false) {
  const bins = new Uint32Array(4096); let total = 0;
  const bin = (i) => ((rgba[i * 4] >> 4) << 8) | ((rgba[i * 4 + 1] >> 4) << 4) | (rgba[i * 4 + 2] >> 4);
  for (let i = 0; i < m.length; i++) if (m[i]) { bins[bin(i)]++; total++; }
  if (!total) return;
  const common = (b) => bins[b] > total * 0.002;
  const skin = (i) => isSkin(rgba, i);
  let top = -1, bottom = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) { if (top < 0) top = y; bottom = y; break; }
  const last = whole ? bottom : top + Math.round((bottom - top) * 0.7); // yokes and panels sit high; skirts peek in at the hem
  const wide = whole ? top + Math.round((bottom - top) * 0.4) : H;
  const add = [];
  for (let y = Math.max(0, top); y <= last; y++) {
    let a = -1, z = -1;
    for (let x = 0; x < W; x++) if (m[y * W + x]) { if (a < 0) a = x; z = x; }
    if (a < 0) continue;
    if (y >= wide) { while (a > 0 && person[y * W + a - 1] > 140) a--; while (z < W - 1 && person[y * W + z + 1] > 140) z++; a--; z++; }
    if (z - a < 4) continue;
    for (let x = a + 1; x < z; x++) { const i = y * W + x; if (!m[i] && person[i] > 140 && common(bin(i)) && !(whole && skin(i))) add.push(i); }
  }
  for (const i of add) m[i] = 1;
}

// part: 'all' (default, whole outfit), 'upper' (tops only, for shirts) or 'garment' (one-piece: dress, or top+bottom when no dress class).
// frame: return a mask of the whole photo (white where the clothes are, clear elsewhere), not a trimmed cut-out —
// the shop lays a chosen fabric into that area of the same photo.
async function cut(id, bitmap, part = 'all', frame = false) {
  const k = Math.min(1, WORK / Math.max(bitmap.width, bitmap.height));
  const W = Math.round(bitmap.width * k), H = Math.round(bitmap.height * k);
  const base = new OffscreenCanvas(W, H), bg = base.getContext('2d');
  bg.imageSmoothingQuality = 'high';
  bg.drawImage(bitmap, 0, 0, W, H);
  bitmap.close();

  const cloth = await session('u2net_cloth_seg.onnx', id, 'Downloading AI model (first time only)', 0, 0.55);
  const person = await session('silueta.onnx', id, 'Downloading AI model (first time only)', 0.55, 0.7);

  say(id, 'Finding the clothes', 0.72);
  const C = 768, co = (await runModel('u2net_cloth_seg.onnx', { [cloth.inputNames[0]]: tensorFrom(base, C) }))[cloth.outputNames[0]];
  const cls = co.data, n = C * C, cm = new Uint8Array(n), lab = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let best = 0, bv = cls[i];
    for (let c = 1; c < 4; c++) if (cls[c * n + i] > bv) { bv = cls[c * n + i]; best = c; }
    lab[i] = best; // classes: 1 upper body, 2 lower body, 3 full-body garment
    cm[i] = best ? 255 : 0;
  }
  if (part === 'upper') {
    // Tops: only "upper body" pixels, then keep the main band of rows (drops stray skirt pieces below a gap).
    const r1 = new Uint32Array(C);
    for (let i = 0; i < n; i++) { const keep = lab[i] === 1; cm[i] = keep ? 255 : 0; if (keep) r1[(i / C) | 0]++; }
    const widest = Math.max(...r1);
    if (!widest) throw new Error('No top found in this photo. Choose a photo where the top is clearly visible.');
    let best = [0, 0], run = -1;
    for (let y = 0; y <= C; y++) {
      const on = y < C && r1[y] > widest * 0.08;
      if (on && run < 0) run = y;
      if (!on && run >= 0) { if (y - run > best[1] - best[0]) best = [run, y]; run = -1; }
    }
    const pad = Math.round(C * 0.01);
    for (let y = 0; y < C; y++) if (y < best[0] - pad * 6 || y > best[1] + pad) cm.fill(0, y * C, y * C + C);
  }

  say(id, 'Tracing soft edges', 0.82);
  const P = 320, po = (await runModel('silueta.onnx', { [person.inputNames[0]]: tensorFrom(base, P) }))[person.outputNames[0]];
  const pd = po.data; let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < P * P; i++) { lo = Math.min(lo, pd[i]); hi = Math.max(hi, pd[i]); }
  const pm = new Uint8Array(P * P);
  for (let i = 0; i < pm.length; i++) pm[i] = Math.round(((pd[i] - lo) / (hi - lo || 1)) * 255);

  say(id, 'Cleaning up', 0.9);
  const clothBig = upscale(cm, C, W, H), personBig = upscale(pm, P, W, H);
  let m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = clothBig[i] > 110 ? 1 : 0;
  if (part === 'upper' || frame) fillGaps(m, bg.getImageData(0, 0, W, H).data, personBig, W, H, frame && part !== 'upper');
  const r = Math.max(1, Math.round(Math.max(3, W / 160) / 2));
  for (let it = 0; it < 2; it++) m = dilate(m, W, H, r);
  for (let it = 0; it < 2; it++) m = erode(m, W, H, r);
  m = fillHoles(m, W, H);
  m = dilate(erode(m, W, H, 1), W, H, 1);
  m = keepMain(m, W, H);
  m = erode(m, W, H, 1); // pull the edge in a touch so no background fringe is left
  const soft = blur(Float32Array.from(m), W, H, 1);

  const px = bg.getImageData(0, 0, W, H);
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < m.length; i++) {
    const a = Math.round(Math.min(soft[i], personBig[i] / 255) * 255);
    px.data[i * 4 + 3] = a;
    if (a > 12) { const x = i % W, y = (i - x) / W; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) throw new Error('No clothes found in this photo. Try a photo where the outfit is clearly visible.');
  if (frame) {
    const mk = new OffscreenCanvas(W, H), mg = mk.getContext('2d');
    const md = mg.createImageData(W, H);
    // Hands and arms over the clothes stay as photographed — unless the cloth itself is skin-toned (blush, beige).
    const src = bg.getImageData(0, 0, W, H).data;
    let inMask = 0, skinny = 0;
    for (let i = 0; i < m.length; i++) if (px.data[i * 4 + 3] > 128) { inMask++; if (isSkin(src, i)) skinny++; }
    if (skinny < inMask * 0.3) for (let i = 0; i < m.length; i++) if (isSkin(src, i)) px.data[i * 4 + 3] = 0;
    for (let i = 0; i < m.length; i++) { md.data[i * 4] = md.data[i * 4 + 1] = md.data[i * 4 + 2] = 255; md.data[i * 4 + 3] = px.data[i * 4 + 3]; }
    mg.putImageData(md, 0, 0);
    const fs = Math.min(1, 1000 / H), out = new OffscreenCanvas(Math.round(W * fs), Math.round(H * fs)), og = out.getContext('2d');
    og.imageSmoothingQuality = 'high';
    og.drawImage(mk, 0, 0, out.width, out.height);
    say(id, 'Done', 1);
    return out.convertToBlob({ type: 'image/webp', quality: 0.9 });
  }
  bg.putImageData(px, 0, 0);
  const pad = 8;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, s = Math.min(1, OUT_H / ch);
  const out = new OffscreenCanvas(Math.round(cw * s), Math.round(ch * s)), og = out.getContext('2d');
  og.imageSmoothingQuality = 'high';
  og.drawImage(base, x0, y0, cw, ch, 0, 0, out.width, out.height);
  say(id, 'Done', 1);
  return out.convertToBlob({ type: 'image/webp', quality: 0.92 });
}

onmessage = async ({ data: { id, bitmap, part, frame } }) => {
  try { postMessage({ id, blob: await cut(id, bitmap, part, frame) }); }
  catch (e) { postMessage({ id, error: e?.message || 'Cut-out failed.' }); }
};
