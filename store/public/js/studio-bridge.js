// Connects the existing Avra 3D studio (served at /studio/) to the shop, with Tuutoo's own simple flow on top:
//   1. Add two photos + height (or "Create without photos" and type a few sizes)
//   2. The avatar is made (feminine base, skin tone and face from the photos) and dressed in the product
//   3. Check the numbers, then "Use my measurements" sends them to the product page
// The studio's own controls stay in the page (hidden) and are driven from here. Photos never leave the browser;
// only the measurement numbers the customer confirms are kept.

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (c) => 'Rs. ' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const slug = new URLSearchParams(location.search).get('product');
const fire = (el, ...types) => types.forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));

async function until(fn, timeout = 15000, step = 200) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const v = fn(); if (v) return v; await wait(step); }
  return null;
}

// Body measurements as the studio names them (cm), with the ranges it accepts.
const FIELDS = [
  { id: 'height', label: 'Height', hint: 'Without shoes', min: 120, max: 230 },
  { id: 'chest', label: 'Bust', hint: 'Around the fullest part', min: 60, max: 155 },
  { id: 'waist', label: 'Waist', hint: 'Around the narrowest part', min: 45, max: 150 },
  { id: 'hips', label: 'Hips', hint: 'Around the widest part', min: 65, max: 160 },
  { id: 'shoulders', label: 'Shoulder width', hint: 'Shoulder tip to shoulder tip · optional', min: 28, max: 62, optional: true },
];
const ALL_IDS = ['height', 'shoulders', 'chest', 'waist', 'hips', 'arm', 'inseam'];

function readBody() {
  const out = {};
  for (const k of ALL_IDS) {
    const el = document.getElementById(`number-${k}`);
    const row = el?.closest('.measurement-row');
    const v = el && el.value !== '' && !row?.classList.contains('needs-value') ? Number(el.value) : NaN;
    if (Number.isFinite(v)) out[k] = v;
  }
  return out;
}
const missing = () => ALL_IDS.filter((k) => document.getElementById(`number-${k}`)?.closest('.measurement-row')?.classList.contains('needs-value'));
function setBody(id, value) {
  const el = document.getElementById(`number-${id}`);
  if (!el) return;
  el.value = String(value);
  fire(el, 'change');
}

// Typical proportions for a woman of a given height (cm), used when a size can't be read from the photos
// or isn't typed: the avatar is still made and dressed, and those boxes are marked "please check".
const RATIO = { chest: 0.56, waist: 0.45, hips: 0.6, shoulders: 0.235, arm: 0.335, inseam: 0.45 };
const guessed = new Set();
function fillGaps() {
  const h = readBody().height;
  const gaps = missing().filter((k) => RATIO[k]);
  if (!(h >= 120) || !gaps.length) return [];
  for (const k of gaps) { setBody(k, Math.round(h * RATIO[k])); guessed.add(k); }
  return gaps;
}

function clampInto(input, v) {
  const lo = Number(input.min), hi = Number(input.max);
  let n = Math.round(v);
  if (Number.isFinite(lo)) n = Math.max(lo, n);
  if (Number.isFinite(hi)) n = Math.min(hi, n);
  return n;
}

/* ---------- Product photo → studio try-on ---------- */
// The admin's garment cut-out (no model, no background) gives the studio the garment alone,
// which keeps its real colours and print. Flatten it onto white, as the studio expects a flat photo.
// The studio wraps the picture flat onto its 3D template, which is wide at the hem and narrower at the bust.
// A skirt photographed spread out (much wider than the bodice) would leave the bodice and upper tiers as a
// thin strip in the middle, so for strongly flared dresses each row is widened to roughly the template's shape.
async function garmentOnWhite(src, flare = false) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight;
  const pad = Math.round(Math.max(W, H) * 0.06);
  const rows = flare ? garmentRows(img) : null;
  // The studio fades the top-centre of the picture (so a photographed neckline isn't painted on the chest).
  // A flared dress gets a short strip of its own top colour above it, so a bodice print stays below that fade.
  const ext = rows ? Math.round((rows.bottom - rows.top) * 0.1) : 0;
  const c = document.createElement('canvas');
  c.width = W + pad * 2; c.height = H + pad * 2 + ext;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  if (rows) {
    const { L, R, top, bottom, maxW } = rows, cx = W / 2;
    const row = (sy, dy, v) => {
      if (!(R[sy] > L[sy])) return;
      const dw = Math.min(1, Math.max((R[sy] - L[sy]) / maxW, 0.8 + 0.2 * v)) * maxW;
      g.drawImage(img, L[sy] + 1, sy, Math.max(1, R[sy] - L[sy] - 2), 1, pad + cx - dw / 2, pad + dy, dw, 1);
    };
    const src = Math.min(bottom, top + Math.round((bottom - top) * 0.02));
    for (let d = 0; d < ext; d++) row(src, top + d, 0);
    for (let y = top; y <= bottom; y++) row(y, y + ext, (y - top) / Math.max(1, bottom - top));
  } else g.drawImage(img, pad, pad);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('cut-out'))), 'image/jpeg', 0.92));
}

// Left/right edge of the garment on each row (smoothed), or null when the garment isn't strongly flared.
function garmentRows(img) {
  const W = img.naturalWidth, H = img.naturalHeight;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const a = g.getImageData(0, 0, W, H).data;
  const L = new Float32Array(H).fill(NaN), R = new Float32Array(H).fill(NaN);
  let top = -1, bottom = -1;
  for (let y = 0; y < H; y++) {
    let l = -1, r = -1;
    for (let x = 0; x < W; x++) if (a[(y * W + x) * 4 + 3] > 128) { if (l < 0) l = x; r = x; }
    if (l >= 0 && r - l > W * 0.02) { L[y] = l; R[y] = r + 1; if (top < 0) top = y; bottom = y; }
  }
  if (top < 0 || bottom - top < H * 0.3) return null;
  // Smooth the edges over ~3% of the height so hands, ties or loose threads don't make jagged rows.
  const k = Math.max(2, Math.round((bottom - top) * 0.03)), sL = new Float32Array(H).fill(NaN), sR = new Float32Array(H).fill(NaN);
  for (let y = top; y <= bottom; y++) {
    let n = 0, sl = 0, sr = 0;
    for (let j = Math.max(top, y - k); j <= Math.min(bottom, y + k); j++) if (R[j] > L[j]) { sl += L[j]; sr += R[j]; n++; }
    if (n) { sL[y] = sl / n; sR[y] = sr / n; }
  }
  const width = (from, to) => { let m = 0; for (let y = Math.round(top + (bottom - top) * from); y <= top + (bottom - top) * to; y++) if (sR[y] > sL[y]) m = Math.max(m, sR[y] - sL[y]); return m; };
  const bodice = width(0.15, 0.35), skirt = width(0.6, 1), maxW = width(0, 1);
  // Straight or slightly A-line garments already match the template: leave them alone.
  if (!bodice || skirt < bodice * 1.6) return null;
  return { L: sL, R: sR, top, bottom, maxW };
}

// Best garment picture for each side: the admin's garment-only 3D cut-out, else (dresses only) the
// Shop-the-look cut-out, else the plain photo. Shirts never use the look cut-out: it can include a skirt.
async function garmentBlob(product, side) {
  const cut = side === 'front' ? product.tryOnCut || (product.garmentType !== 'shirt' ? product.cutout : null) : product.tryOnBackCut;
  if (cut?.src) { const b = await garmentOnWhite(cut.src, product.garmentType !== 'shirt').catch(() => null); if (b) return { blob: b, cut: true }; }
  const src = side === 'front' ? product.tryOnImage : product.tryOnBack;
  if (!src) return null;
  const blob = await fetch(src).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
  return blob ? { blob, cut: false } : null;
}

async function putPhoto(product, side) {
  const input = $(`#garment-${side}-file`), frame = () => $(`#garment-${side}-frame`);
  const got = input && await garmentBlob(product, side);
  if (!got) return null;
  const source = $(`#garment-${side}-source`);
  if (source) { source.value = got.cut ? 'flat' : 'model'; fire(source, 'input', 'change'); }
  const file = new File([got.blob], `${product.slug}-${side}.jpg`, { type: got.blob.type || 'image/jpeg' });
  for (let attempt = 0; attempt < 6; attempt++) {
    // The studio disables the clothing inputs while it processes the previous photo.
    await until(() => !input.disabled, 30000, 300);
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    fire(input, 'change');
    // The studio ignores uploads while it is busy loading; retry until it accepts.
    if (await until(() => frame() && !frame().hidden, 6000)) return got;
    await wait(1500);
  }
  return null;
}

let usingCut = false;
async function loadProductPhoto(product) {
  if (!product.tryOnImage || product.garmentType === 'other') return false;
  const category = $('#garment-category');
  if (!category) return false;
  category.value = product.garmentType === 'shirt' ? 'shirt' : 'dress';
  fire(category, 'input', 'change');
  const front = await putPhoto(product, 'front');
  if (!front) return false;
  usingCut = front.cut;
  if (product.tryOnBack || product.tryOnBackCut) await putPhoto(product, 'back');
  return true;
}

function setSelect(sel, value) {
  const el = $(sel);
  if (el && value && el.value !== value && [...el.options].some((o) => o.value === value)) { el.value = value; fire(el, 'input', 'change'); }
}

function fillGarment(product) {
  const b = readBody();
  if (!b.chest || !b.waist || !b.hips) return 'missing';
  // Template shape chosen in the admin (collar, sleeves). A garment-only cut-out is used as the whole fabric
  // (all colours, prints and tiers).
  setSelect('#garment-style', product.garmentStyle);
  if (usingCut) setSelect('#garment-texture-mode', 'photo');
  const ease = { chest: b.chest + 8, waist: b.waist + 8, hips: b.hips + 8, hem: b.hips + 30, shoulders: b.shoulders || 38, length: product.garmentLength || 100, sleeve: product.sleeveLength ?? 20 };
  for (const [k, v] of Object.entries(ease)) {
    const input = document.getElementById(`garment-${k}`);
    const label = input?.closest('[data-garment-field]');
    if (!input || (label && label.hidden)) continue;
    input.value = clampInto(input, v);
    fire(input, 'input', 'change');
  }
  return null;
}

/* ---------- Tuutoo flow ---------- */
const ICON_FRONT = '<svg viewBox="0 0 120 148" aria-hidden="true"><circle cx="60" cy="22" r="12"/><path d="M47 42Q60 37 73 42L83 80Q84 85 79 86Q75 88 73 82L67 61L70 93L68 132Q67 139 62 138L60 101L58 138Q53 139 52 132L50 93L53 61L47 82Q45 88 41 86Q36 85 37 80Z"/></svg>';
const ICON_SIDE = '<svg viewBox="0 0 120 148" aria-hidden="true"><path d="M59 10Q74 9 73 24L77 27L72 31L70 36L60 36L60 42Q69 45 69 59L67 82L69 95L65 135Q64 140 58 138L57 96L53 79L53 58Q50 45 56 42L57 35Q49 31 49 22Q49 12 59 10Z"/></svg>';

let product = null;
function stage(name) {
  document.body.dataset.ttStage = name;
  if (name === 'avatar') { syncSide(); dispatchEvent(new Event('resize')); }
  scrollTo({ top: 0, behavior: 'smooth' });
}
const msg = (el, text, warn = true) => { el.textContent = text; el.classList.toggle('warn', !!text && warn); };

function buildFlow() {
  const main = $('main');
  const name = product ? esc(product.name) : '';
  const flow = document.createElement('section');
  flow.className = 'tt-flow';
  flow.innerHTML = `
  <div class="tt-stage" data-stage="start">
    <h1>Create your 3D avatar</h1>
    <p class="tt-lead">${product ? `See how the <b>${name}</b> looks on you — made to your measurements.` : 'Made from your real measurements.'}</p>
    <div class="tt-card">
      <div class="tt-step"><span class="tt-num">1</span><div><h2>Add 2 photos of yourself</h2><p>Head to toe · fitted clothes · plain wall</p></div><span class="tt-badge">Most accurate</span></div>
      <div class="tt-shots">
        ${[['front', 'Front', ICON_FRONT], ['side', 'Side', ICON_SIDE]].map(([v, label, svg]) => `
        <label class="tt-shot" data-view="${v}">
          <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="${label} photo">
          <span class="tt-shot-ph">${svg}<em>+ Add photo</em></span>
          <img alt="" hidden>
          <b>${label}</b>
        </label>`).join('')}
      </div>
      <div class="tt-step"><span class="tt-num">2</span><div><h2>Your height</h2></div></div>
      <label class="tt-height"><input type="number" id="tt-h" inputmode="decimal" min="120" max="230" step="0.5" placeholder="e.g. 158" aria-label="Your height in cm"><span>cm</span></label>
      <button type="button" class="tt-primary" id="tt-create">Create my avatar</button>
      <p class="tt-msg" id="tt-start-msg" role="status"></p>
      <p class="tt-private"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>Your photos stay on your device. They are never uploaded.</p>
    </div>
    <div class="tt-or"><span>or</span></div>
    <button type="button" class="tt-alt" id="tt-go-manual"><b>Create without photos</b><span>Type your measurements instead</span></button>
  </div>

  <div class="tt-stage" data-stage="manual">
    <button type="button" class="tt-back-link" data-go="start">← Use photos instead</button>
    <h1>Your measurements</h1>
    <p class="tt-lead">Measure over light clothing with a soft tape, in centimetres.</p>
    <div class="tt-card">
      <div class="tt-fields">${FIELDS.map((f) => `
        <label class="tt-field"><span><b>${f.label}</b><small>${f.hint}</small></span>
          <span class="tt-in"><input type="number" data-m="${f.id}" inputmode="decimal" min="${f.min}" max="${f.max}" step="0.5" ${f.optional ? '' : 'required'}><i>cm</i></span></label>`).join('')}
      </div>
      <button type="button" class="tt-primary" id="tt-create-manual">Create my avatar</button>
      <p class="tt-msg" id="tt-manual-msg" role="status"></p>
    </div>
  </div>

  <div class="tt-stage tt-busy" data-stage="busy" aria-live="polite">
    <div class="tt-spin" aria-hidden="true"></div>
    <h2>Creating your avatar…</h2>
    <p id="tt-busy-msg">This takes a few seconds.</p>
  </div>`;
  main.prepend(flow);

  // Side panel next to the 3D view once the avatar exists.
  const side = document.createElement('aside');
  side.className = 'tt-side';
  side.innerHTML = `
    <h2>Your avatar is ready</h2>
    ${product ? `<div class="tt-fit">${product.images[0]?.thumb ? `<img src="${esc(product.images[0].thumb)}" alt="">` : ''}<div><strong>${name}</strong><p id="tt-fit-status" role="status">Putting it on your avatar…</p></div></div>` : ''}
    <h3>Your measurements</h3>
    <p class="tt-small" id="tt-side-msg">Change any number — your avatar and the dress update.</p>
    <div class="tt-fields tt-compact">${FIELDS.map((f) => `
      <label class="tt-field"><span><b>${f.label}</b></span>
        <span class="tt-in"><input type="number" data-s="${f.id}" inputmode="decimal" min="${f.min}" max="${f.max}" step="0.5"><i>cm</i></span></label>`).join('')}
    </div>
    ${product ? '<button type="button" class="tt-primary" id="tt-use">Use my measurements</button><p class="tt-small tt-center">You’ll go back to the product to order.</p>' : ''}
    <p class="tt-msg" id="tt-use-msg" role="status"></p>
    <button type="button" class="tt-back-link" id="tt-restart">Start again</button>`;
  $('.studio-grid')?.append(side);

  wirePhotos(flow);
  wireManual(flow);
  wireSide(side);
  flow.addEventListener('click', (e) => { const g = e.target.closest('[data-go]'); if (g) stage(g.dataset.go); });
  $('#tt-go-manual').addEventListener('click', () => {
    const h = $('#tt-h').value;
    if (h && !$('[data-m="height"]').value) $('[data-m="height"]').value = h;
    stage('manual');
  });
  $('#tt-restart').addEventListener('click', () => stage('start'));
}

// Our photo tiles hand the file to the studio's own inputs (it ignores files while busy, so retry).
function wirePhotos(flow) {
  for (const tile of $$('.tt-shot', flow)) {
    const view = tile.dataset.view;
    const ours = $('input', tile), img = $('img', tile);
    ours.addEventListener('change', async () => {
      const file = ours.files[0];
      if (!file) return;
      img.src = URL.createObjectURL(file); img.hidden = false; tile.classList.add('has');
      const theirs = $(`#${view}-file`), preview = $(`#${view}-preview`);
      for (let i = 0; i < 8; i++) {
        const before = preview?.src;
        const dt = new DataTransfer(); dt.items.add(file); theirs.files = dt.files; fire(theirs, 'change');
        if (await until(() => preview && !preview.hidden && preview.src !== before, 4000)) { msg($('#tt-start-msg'), ''); faceWanted = view === 'front' || faceWanted; return; }
        const err = $('#upload-status');
        if (err?.classList.contains('error')) { msg($('#tt-start-msg'), err.textContent); tile.classList.remove('has'); img.hidden = true; return; }
        await wait(1200);
      }
    });
  }
  $('#tt-create').addEventListener('click', async () => {
    const m = $('#tt-start-msg');
    const have = (v) => { const p = $(`#${v}-preview`); return p && !p.hidden; };
    if (!have('front') || !have('side')) return msg(m, 'Add both photos — one from the front and one from the side.');
    const h = +$('#tt-h').value;
    if (!(h >= 120 && h <= 230)) { $('#tt-h').focus(); return msg(m, 'Enter your height in cm (between 120 and 230).'); }
    msg(m, '');
    const ref = $('#reference-height');
    ref.value = h; fire(ref, 'input', 'change');
    await ensureBase();
    stage('busy');
    const go = $('#analyze');
    await until(() => !go.disabled, 60000, 300);
    go.click();
    // Mirror the studio's progress text; finished when the button reads "Analyze my photos" again.
    const status = $('#upload-status');
    await wait(400);
    const done = await until(() => {
      if (status) $('#tt-busy-msg').textContent = status.textContent.replace(/Analyze/g, 'Create');
      return !go.disabled && !/Analyzing/.test($('#analyze span')?.textContent || '');
    }, 180000, 400);
    if (!done || status?.classList.contains('error')) { stage('start'); return msg(m, status?.textContent || 'Something went wrong. Try clearer photos.'); }
    guessed.clear();
    const gaps = fillGaps().filter((k) => FIELDS.some((f) => f.id === k));
    stage('avatar');
    if (gaps.length) msg($('#tt-side-msg'), 'Some sizes were hard to read from your photos, so we estimated them. Please check the marked ones.');
    else msg($('#tt-side-msg'), 'Change any number — your avatar and the dress update.', false);
  });
}

function wireManual(flow) {
  $('#tt-create-manual').addEventListener('click', async () => {
    const m = $('#tt-manual-msg');
    const v = {};
    for (const f of FIELDS) {
      const el = $(`[data-m="${f.id}"]`, flow), n = +el.value;
      if (el.value === '' && f.optional) continue;
      if (!(n >= f.min && n <= f.max)) { el.focus(); return msg(m, `${f.label}: enter a number between ${f.min} and ${f.max} cm.`); }
      v[f.id] = n;
    }
    msg(m, '');
    await ensureBase();
    const ref = $('#reference-height');
    ref.value = v.height; fire(ref, 'input', 'change');
    await until(() => !$('#manual-button')?.disabled, 30000, 300);
    $('#manual-button').click();
    await wait(100);
    // Sizes not asked for are estimated from height (typical proportions); the customer can change them later.
    const est = { shoulders: v.shoulders || Math.round(v.height * RATIO.shoulders), arm: Math.round(v.height * RATIO.arm), inseam: Math.round(v.height * RATIO.inseam) };
    guessed.clear();
    if (!v.shoulders) guessed.add('shoulders');
    for (const [k, n] of Object.entries({ ...v, ...est })) setBody(k, n);
    msg($('#tt-side-msg'), 'Change any number — your avatar and the dress update.', false);
    await wait(300);
    if ($('#confirm') && !$('#confirm').disabled) $('#confirm').click();
    stage('avatar');
  });
}

function syncSide() {
  const b = readBody(), need = new Set(missing());
  for (const f of FIELDS) {
    const el = $(`[data-s="${f.id}"]`);
    if (!el || el === document.activeElement) continue;
    el.value = b[f.id] != null ? Math.round(b[f.id] * 2) / 2 : '';
    el.closest('.tt-field').classList.toggle('need', need.has(f.id));
    el.closest('.tt-field').classList.toggle('guess', guessed.has(f.id) && !need.has(f.id));
  }
}

function wireSide(side) {
  for (const el of $$('[data-s]', side)) {
    el.addEventListener('change', () => {
      const f = FIELDS.find((x) => x.id === el.dataset.s), n = +el.value;
      if (!(n >= f.min && n <= f.max)) { msg($('#tt-side-msg'), `${f.label}: enter a number between ${f.min} and ${f.max} cm.`); syncSide(); return; }
      setBody(f.id, n);
      guessed.delete(f.id);
      el.closest('.tt-field').classList.remove('need', 'guess');
      if (!$$('.tt-side .tt-field.guess, .tt-side .tt-field.need').length) msg($('#tt-side-msg'), 'Change any number — your avatar and the dress update.', false);
    });
  }
  setInterval(() => { if (document.body.dataset.ttStage === 'avatar') syncSide(); }, 1500);
  $('#tt-use')?.addEventListener('click', useMeasurements);
}

function useMeasurements() {
  const m = $('#tt-use-msg');
  const need = missing().filter((k) => FIELDS.some((f) => f.id === k && !f.optional));
  if (need.length) return msg(m, 'Please fill the marked measurements first.');
  const b = readBody();
  if (!b.chest || !b.waist || !b.hips) return msg(m, 'Please fill your bust, waist and hips first.');
  // Pressing this confirms the numbers in the studio too.
  if ($('#confirm') && !$('#confirm').disabled) $('#confirm').click();
  const measurements = {};
  for (const [k, v] of Object.entries({ height: b.height, shoulder: b.shoulders, bust: b.chest, waist: b.waist, hips: b.hips, arm: b.arm, inseam: b.inseam })) {
    if (Number.isFinite(v)) measurements[k] = Math.round(v * 2) / 2;
  }
  if (product.garmentLength) measurements.length = product.garmentLength;
  try {
    localStorage.setItem('tt-measurements', JSON.stringify({ source: '3d-avatar', measurements, savedAt: Date.now() }));
  } catch { return msg(m, 'Your browser blocked saving. Please enter your measurements on the product page.'); }
  location.href = `/product/${encodeURIComponent(product.slug)}?fit=1`;
}

// Tuutoo is a women's store: always the feminine base (the chooser is hidden).
async function ensureBase() {
  const base = await until(() => { const s = $('#body-type'); return s && s.options.length > 1 ? s : null; });
  if (base && base.value !== 'female') { base.value = 'female'; fire(base, 'input', 'change'); }
}

// Face from the customer's own front photo, once per new photo, after the body is analysed.
let faceWanted = false;
async function matchFaceIfNeeded() {
  const btn = $('#match-face');
  if (!faceWanted || !btn || btn.disabled || document.body.dataset.ttStage !== 'avatar') return false;
  const chest = $('#number-chest');
  if (!chest || chest.value === '' || $('#analyze')?.disabled) return false;
  faceWanted = false;
  const status = $('#face-status'), before = status?.textContent;
  btn.click();
  await until(() => status && status.textContent !== before && !/·\s*\d+s$/.test(status.textContent), 60000, 400);
  return true;
}

// Dresses the avatar in the product as soon as the studio allows it, and again whenever the
// body measurements change (new photos analysed, values edited). Waits for values to settle first.
function autoFit(canFit) {
  const kind = product?.garmentType === 'shirt' ? 'top' : 'dress';
  const apply = $('#apply-garment');
  const status = $('#garment-status');
  const card = (text, warn = false) => { const l = $('#tt-fit-status'); if (l) { l.textContent = text; l.classList.toggle('warn', warn); } };
  let fitted = '', seen = '', since = 0, running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    const faced = await matchFaceIfNeeded().catch(() => false);
    running = false;
    if (faced || !canFit || !apply || apply.disabled || document.body.dataset.ttStage !== 'avatar') return;
    const sig = JSON.stringify(readBody());
    if (sig !== seen) { seen = sig; since = Date.now(); return; }
    if (sig === fitted || Date.now() - since < 1000) return;
    running = true;
    try {
      if (fillGarment(product)) { card(`Fill your bust, waist and hips to see the ${kind} on your avatar.`, true); return; }
      await wait(150);
      if (apply.disabled) return;
      const before = status?.textContent;
      card(`Putting the ${kind} on your avatar…`);
      apply.click();
      await until(() => status && status.textContent !== before && !apply.disabled, 25000, 300);
      fitted = sig;
      const failed = status?.classList.contains('error');
      card(failed ? status.textContent : `On your avatar now. Drag to turn it around.`, failed);
    } finally { running = false; }
  }, 600);
}

function topBar() {
  const el = document.createElement('div');
  el.className = 'tt-bridge';
  const img = product?.images[0]?.thumb;
  el.innerHTML = product
    ? `<a class="tt-back" href="/product/${encodeURIComponent(product.slug)}" aria-label="Back to product">←</a>
       ${img ? `<img src="${esc(img)}" alt="">` : ''}
       <div class="tt-info"><span class="tt-kicker">3D fitting room</span><strong>${esc(product.name)}</strong><span>${money(product.price)}</span></div>
       <a class="tt-logo" href="/" aria-label="Tuutoo home">TUUTOO</a>`
    : `<a class="tt-back" href="/shop.html" aria-label="Back to shop">←</a><div class="tt-info"><span class="tt-kicker">Tuutoo</span><strong>3D fitting room</strong></div><a class="tt-logo" href="/" aria-label="Tuutoo home">TUUTOO</a>`;
  document.body.prepend(el);
  document.body.classList.add('tt-bridged');
}

async function init() {
  document.body.dataset.ttStage = 'start';
  if (slug) {
    try {
      const r = await fetch(`/api/products/${encodeURIComponent(slug)}`);
      if (r.ok) product = (await r.json()).product;
    } catch { /* shown without a product */ }
  }
  topBar();
  buildFlow();
  ensureBase();
  const canFit = !!(product?.tryOnImage && product.garmentType !== 'other');
  if (product && !canFit) { const l = $('#tt-fit-status'); if (l) l.textContent = 'A 3D preview isn’t ready for this style yet. Your measurements will still be used to make it.'; }
  autoFit(canFit);
  // Load the product photo into the try-on panel in the background while the customer adds photos.
  if (canFit && !(await loadProductPhoto(product).catch(() => false))) {
    const l = $('#tt-fit-status'); if (l) { l.textContent = 'This style couldn’t be shown on the avatar. Your measurements will still be used to make it.'; l.classList.add('warn'); }
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
