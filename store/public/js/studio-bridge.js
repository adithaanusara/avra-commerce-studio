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

async function loadProductPhoto(product) {
  if (!product.tryOnImage || product.garmentType === 'other') return false;
  const category = $('#garment-category');
  const fileInput = $('#garment-front-file');
  if (!category || !fileInput) return false;
  category.value = product.garmentType === 'shirt' ? 'shirt' : 'dress';
  fire(category, 'input', 'change');
  const res = await fetch(product.tryOnImage);
  if (!res.ok) return false;
  const blob = await res.blob();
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
    <div class="tt-steps"><span>1 · Add front &amp; side photos + height</span><span>2 · Check &amp; confirm measurements</span><span>3 · Fit &amp; order</span></div>
    <div class="tt-actions">
      <button type="button" class="tt-btn ghost" id="tt-fit" ${product.tryOnImage && product.garmentType !== 'other' ? '' : 'hidden'}>Fit this ${product.garmentType === 'shirt' ? 'top' : 'dress'} on me</button>
      <button type="button" class="tt-btn" id="tt-use">Use my measurements</button>
    </div>
    <p class="tt-note" id="tt-note" role="status">Your photos stay on this device. Only the measurements you confirm are sent with your order.</p>`);

  // Pre-select the feminine base once the studio is ready.
  const base = await until(() => { const s = $('#body-type'); return s && s.options.length > 1 ? s : null; });
  if (base && !base.value) { base.value = 'female'; fire(base, 'input', 'change'); }

  $('#tt-fit')?.addEventListener('click', async () => {
    const err = fillGarment(product);
    if (err) { note(err, 'warn'); return; }
    const apply = $('#apply-garment');
    if (!apply) return;
    await wait(150);
    if (apply.disabled) { note('Almost there — finish your avatar first (photos analysed, measurements confirmed), then try again.', 'warn'); return; }
    apply.click();
    note('Fitting the style on your avatar…');
    $('#viewport')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // Mirror the studio's own result message so the customer sees success or the reason it failed.
    const status = $('#garment-status');
    const before = status?.textContent;
    await until(() => status && status.textContent !== before, 12000, 300);
    if (status?.textContent) note(status.textContent, status.classList.contains('error') ? 'warn' : '');
  });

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

  // Load the product photo into the try-on panel in the background.
  const loaded = await loadProductPhoto(product).catch(() => false);
  if (product.tryOnImage && product.garmentType !== 'other' && !loaded) note('Product photo could not load into the try-on. You can still use your measurements.', 'warn');
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
