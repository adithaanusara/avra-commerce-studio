// Connects the existing Avra 3D studio (served at /studio/) to the shop.
// - Shows which product is being customized
// - Pre-selects the feminine avatar base and loads the product photo for try-on
// - Fills garment measurements from the customer's body measurements (+ ease)
// - Sends the reviewed body measurements back to the product page
// Photos never leave the browser; only confirmed measurement numbers are kept.

const $ = (s) => document.querySelector(s);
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

function bar(html) {
  const el = document.createElement('div');
  el.className = 'tt-bridge';
  el.innerHTML = html;
  document.body.prepend(el);
  document.body.classList.add('tt-bridged');
  return el;
}

function note(text, kind = '') {
  const n = $('#tt-note');
  if (!n) return;
  n.textContent = text;
  n.className = 'tt-note ' + kind;
}

function readBody() {
  const out = {};
  for (const k of ['height', 'shoulder', 'chest', 'waist', 'hips', 'arm', 'inseam']) {
    const el = document.getElementById(`number-${k}`);
    const v = el && el.value !== '' ? Number(el.value) : NaN;
    if (Number.isFinite(v)) out[k] = v;
  }
  return out;
}

function clampInto(input, v) {
  const lo = Number(input.min), hi = Number(input.max);
  let n = Math.round(v);
  if (Number.isFinite(lo)) n = Math.max(lo, n);
  if (Number.isFinite(hi)) n = Math.min(hi, n);
  return n;
}

// The admin's garment cut-out (no model, no background) gives the studio the dress alone,
// which keeps its real colours. Flatten it onto white, as the studio expects a flat photo.
async function garmentOnWhite(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const pad = Math.round(Math.max(img.naturalWidth, img.naturalHeight) * 0.06);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth + pad * 2; c.height = img.naturalHeight + pad * 2;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, pad, pad);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('cut-out'))), 'image/jpeg', 0.92));
}

async function loadProductPhoto(product) {
  if (!product.tryOnImage || product.garmentType === 'other') return false;
  const category = $('#garment-category');
  const fileInput = $('#garment-front-file');
  if (!category || !fileInput) return false;
  category.value = product.garmentType === 'shirt' ? 'shirt' : 'dress';
  fire(category, 'input', 'change');
  const blob = (product.cutout?.src && await garmentOnWhite(product.cutout.src).catch(() => null))
    || await fetch(product.tryOnImage).then((r) => (r.ok ? r.blob() : null));
  if (!blob) return false;
  const file = new File([blob], `${product.slug}.jpg`, { type: blob.type || 'image/jpeg' });
  for (let attempt = 0; attempt < 4; attempt++) {
    const dt = new DataTransfer();
    dt.items.add(file);
    fileInput.files = dt.files;
    fire(fileInput, 'change');
    // The studio ignores uploads while it is busy loading; retry until it accepts.
    const ok = await until(() => $('#garment-front-frame') && !$('#garment-front-frame').hidden, 6000);
    if (ok) return true;
    await wait(1500);
  }
  return false;
}

function fillGarment(product) {
  const b = readBody();
  if (!b.chest || !b.waist || !b.hips) return 'Add your photos and analyse them first (or enter your measurements in step 2).';
  const ease = { chest: b.chest + 8, waist: b.waist + 8, hips: b.hips + 8, hem: b.hips + 30, shoulders: b.shoulder || 38, length: product.garmentLength || 100, sleeve: product.sleeveLength ?? 20 };
  for (const [k, v] of Object.entries(ease)) {
    const input = document.getElementById(`garment-${k}`);
    const label = input?.closest('[data-garment-field]');
    if (!input || (label && label.hidden)) continue;
    input.value = clampInto(input, v);
    fire(input, 'input', 'change');
  }
  // With the garment-only cut-out, project the whole photo so multi-colour and all-over prints stay true.
  const mode = $('#garment-texture-mode');
  if (product.cutout?.src && mode && mode.value !== 'photo' && [...mode.options].some((o) => o.value === 'photo')) { mode.value = 'photo'; fire(mode, 'input', 'change'); }
  return null;
}

function rebrand() {
  const mark = $('.wordmark');
  if (mark) { mark.href = '/'; mark.innerHTML = 'Tuutoo<span> / </span><small>3D FITTING ROOM</small>'; }
  const sym = $('.brand-symbol');
  if (sym) { sym.href = '/'; sym.setAttribute('aria-label', 'Tuutoo home'); sym.textContent = 'T'; }
}

async function init() {
  rebrand();
  if (!slug) {
    bar(`<a class="tt-back" href="/shop.html">← Back to shop</a><span class="tt-title">Tuutoo 3D fitting room</span>`);
    return;
  }
  let product;
  try {
    const r = await fetch(`/api/products/${encodeURIComponent(slug)}`);
    if (!r.ok) throw new Error();
    product = (await r.json()).product;
  } catch {
    bar(`<a class="tt-back" href="/shop.html">← Back to shop</a><span class="tt-title">Product not found</span>`);
    return;
  }
  const img = product.images[0]?.thumb;
  bar(`
    <a class="tt-back" href="/product/${encodeURIComponent(product.slug)}" aria-label="Back to product">←</a>
    ${img ? `<img src="${esc(img)}" alt="">` : ''}
    <div class="tt-info"><span class="tt-kicker">Customizing</span><strong>${esc(product.name)}</strong><span>${money(product.price)}</span></div>
    <div class="tt-steps"><span>1 · Add front &amp; side photos + height</span><span>2 · Check &amp; confirm measurements</span><span>3 · See it on you &amp; order</span></div>
    <div class="tt-actions">
      <button type="button" class="tt-btn" id="tt-use">Use my measurements</button>
    </div>
    <p class="tt-note" id="tt-note" role="status">Your photos stay on this device. Only the measurements you confirm are sent with your order.</p>`);

  // Pre-select the feminine base once the studio is ready.
  const base = await until(() => { const s = $('#body-type'); return s && s.options.length > 1 ? s : null; });
  if (base && !base.value) { base.value = 'female'; fire(base, 'input', 'change'); }

  $('#tt-use').addEventListener('click', () => {
    $('#save-draft')?.click();
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem('avra-draft') || 'null'); } catch { /* ignore */ }
    const m = draft?.measurements || readBody();
    if (draft?.source === 'sample' && !draft.editedFields?.length) { note('These are sample numbers, not yours. Add your front and side photos (or type your own values) first.', 'warn'); return; }
    if (draft?.pendingFields?.length) { note(`Please fill in: ${draft.pendingFields.join(', ')}.`, 'warn'); return; }
    if (!m.chest || !m.waist || !m.hips) { note('Add your photos and analyse them, or enter your measurements in step 2.', 'warn'); return; }
    if (draft && !draft.reviewed && !confirm('You haven’t pressed “Confirm measurements” yet. Use these numbers anyway? You can still edit them on the product page.')) return;
    const measurements = {};
    for (const [k, v] of Object.entries({ height: m.height, shoulder: m.shoulder, bust: m.chest, waist: m.waist, hips: m.hips, arm: m.arm, inseam: m.inseam })) {
      if (Number.isFinite(v)) measurements[k] = Math.round(v * 2) / 2;
    }
    if (product.garmentLength) measurements.length = product.garmentLength;
    try {
      localStorage.setItem('tt-measurements', JSON.stringify({ source: '3d-avatar', measurements, savedAt: Date.now() }));
    } catch { note('Your browser blocked saving. Please enter measurements manually on the product page.', 'warn'); return; }
    location.href = `/product/${encodeURIComponent(product.slug)}?fit=1`;
  });

  const canFit = product.tryOnImage && product.garmentType !== 'other';
  const card = productCard(product, canFit);
  if (!canFit) return;
  // Load the product photo into the try-on panel, then keep the avatar dressed in it.
  const loaded = await loadProductPhoto(product).catch(() => false);
  if (!loaded) { card.status('This style could not be loaded onto the avatar. You can still use your measurements.', true); return; }
  autoFit(product, card);
}

// Replaces the studio's "upload a clothing photo" panel with the product being customized.
function productCard(product, canFit) {
  const kind = product.garmentType === 'shirt' ? 'top' : 'dress';
  const photos = $('.photos-panel .section-copy');
  if (photos) photos.textContent = canFit
    ? `Add a front photo and a 90° side photo of yourself in fitted clothing. The ${kind} you picked is put on your avatar automatically.`
    : 'Add a front photo and a 90° side photo of yourself in fitted clothing to get your measurements.';
  const panel = $('.clothing-panel');
  if (!panel) return { status() {} };
  document.body.classList.add('tt-product');
  const heading = $('#clothing-heading');
  if (heading) heading.textContent = `Your ${kind}`;
  const img = product.images[0]?.thumb;
  const el = document.createElement('div');
  el.className = 'tt-fitcard';
  el.innerHTML = `${img ? `<img src="${esc(img)}" alt="">` : ''}
    <div><strong>${esc(product.name)}</strong><p id="tt-fit-status" role="status">${canFit ? `Putting this ${kind} on your avatar…` : 'A 3D preview isn’t available for this style yet. Your measurements will still be used to make it.'}</p></div>`;
  panel.querySelector('.panel-heading')?.after(el);
  const line = el.querySelector('#tt-fit-status');
  return { status(text, warn = false) { line.textContent = text; line.classList.toggle('warn', warn); } };
}

// Dresses the avatar in the product as soon as the studio allows it, and again whenever the
// body measurements change (new photos analysed, values edited). Waits for values to settle first.
function autoFit(product, card) {
  const kind = product.garmentType === 'shirt' ? 'top' : 'dress';
  const apply = $('#apply-garment');
  const status = $('#garment-status');
  if (!apply) return;
  let fitted = '', seen = '', since = 0, running = false;
  setInterval(async () => {
    if (running || apply.disabled) return;
    const sig = JSON.stringify(readBody());
    if (sig !== seen) { seen = sig; since = Date.now(); return; }
    if (sig === fitted || Date.now() - since < 1200) return;
    running = true;
    try {
      if (fillGarment(product)) return;
      await wait(150);
      if (apply.disabled) return;
      const before = status?.textContent;
      card.status(`Putting this ${kind} on your avatar…`);
      apply.click();
      await until(() => status && status.textContent !== before && !apply.disabled, 20000, 300);
      fitted = sig;
      const failed = status?.classList.contains('error');
      card.status(failed ? status.textContent : `On your avatar now. Rotate it to see the ${kind} from every side. It updates when your measurements change.`, failed);
    } finally { running = false; }
  }, 600);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
