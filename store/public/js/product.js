import { ready, api, $, $$, esc, cart, toast, productCard, priceHtml, bnplLine, icon, wishlist } from './common.js';

const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '');
const params = new URLSearchParams(location.search);
const MEAS_KEY = 'tt-measurements';
const LABELS = { bust: 'Bust', chest: 'Bust', waist: 'Waist', hips: 'Hips', shoulder: 'Shoulder', height: 'Height', length: 'Length', arm: 'Arm', inseam: 'Inseam' };

const loadSaved = () => { try { const v = JSON.parse(localStorage.getItem(MEAS_KEY) || 'null'); return v && v.measurements ? v : null; } catch { return null; } };
const storeSaved = (v) => { try { localStorage.setItem(MEAS_KEY, JSON.stringify(v)); } catch { /* private mode */ } };

const cfg = await ready;
let data;
try { data = await api(`/products/${encodeURIComponent(slug)}`); }
catch {
  $('#pdp').innerHTML = `<div class="status-card"><h1>Product not found</h1><p>This item may have sold out or been removed.</p><a class="btn" href="/shop.html">Continue shopping</a></div>`;
  throw new Error('not found');
}
const p = data.product;
const state = { size: null, qty: 1, custom: null };

/* ---------- Breadcrumbs + gallery ---------- */
$('#crumbs').innerHTML = `<a href="/">Home</a> / <a href="/shop.html">Shop</a>${p.category ? ` / <a href="/shop.html?category=${encodeURIComponent(p.category.slug)}">${esc(p.category.name)}</a>` : ''}`;
const main = $('#main-image');
main.classList.remove('skeleton');
const showImage = (i) => {
  const im = p.images[i];
  main.innerHTML = im ? `<img src="${esc(im.src)}" alt="${esc(p.name)}">` : '';
  $$('#thumbs button').forEach((b, j) => b.classList.toggle('active', i === j));
  main.classList.remove('zoom');
};
$('#thumbs').innerHTML = p.images.length > 1 ? p.images.map((im, i) => `<button type="button" aria-label="Image ${i + 1}"><img src="${esc(im.thumb)}" alt=""></button>`).join('') : '';
$$('#thumbs button').forEach((b, i) => b.addEventListener('click', () => showImage(i)));
if (p.images.length <= 1) $('.gallery').classList.add('single');
showImage(0);
main.addEventListener('click', (e) => {
  if (!matchMedia('(hover: hover)').matches) return;
  main.classList.toggle('zoom');
  const img = $('img', main); if (!img) return;
  const r = main.getBoundingClientRect();
  img.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
});
main.addEventListener('mousemove', (e) => {
  if (!main.classList.contains('zoom')) return;
  const img = $('img', main), r = main.getBoundingClientRect();
  img.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
});

/* ---------- Info ---------- */
const soldOut = !p.inStock;
$('#info').innerHTML = `
  ${p.category ? `<div class="eyebrow">${esc(p.category.name)}</div>` : ''}
  <h1>${esc(p.name)}</h1>
  ${priceHtml(p)}
  ${bnplLine(p.price, cfg)}
  ${p.sku ? `<div class="sku">SKU: ${esc(p.sku)}</div>` : ''}
  <div class="opt-label"><span>Size${state.size ? '' : ''}</span><button type="button" class="link-btn" id="open-chart">Size chart</button></div>
  <div class="sizes" id="sizes">
    ${p.sizes.map((s) => `<button type="button" class="size-btn" data-size="${esc(s)}" aria-pressed="false" ${soldOut ? 'disabled' : ''}>${esc(s)}</button>`).join('')}
    ${p.customizable ? `<button type="button" class="size-btn custom-size" data-size="Custom" aria-pressed="false">Custom size</button>` : ''}
  </div>
  ${soldOut ? `<p class="notice">${p.customizable ? 'Ready-made sizes are sold out — you can still order a custom-made size.' : 'This item is sold out.'}</p>` : p.stock <= 3 ? `<p class="bnpl">Only ${p.stock} left in stock</p>` : ''}
  <div class="custom-panel" id="custom-panel" hidden>
    <h3>${icon('cube')} Made to your measurements</h3>
    <p>We’ll tailor this piece to you. Create your 3D avatar from photos to see the fit, or type your measurements.</p>
    <div class="custom-actions">
      <a class="btn accent" id="open-studio" href="/studio/?product=${encodeURIComponent(p.slug)}">Create my 3D avatar</a>
      <button type="button" class="btn outline" id="open-measure">Enter measurements</button>
    </div>
    <div class="custom-summary" id="custom-summary" hidden></div>
  </div>
  <div class="opt-label"><span>Quantity</span></div>
  <div class="qty"><button type="button" id="qty-dec" aria-label="Decrease">−</button><input id="qty" type="number" min="1" max="20" value="1" aria-label="Quantity"><button type="button" id="qty-inc" aria-label="Increase">+</button></div>
  <div class="buy-row">
    <button class="btn outline" id="add" type="button">Add to bag</button>
    <button class="btn" id="buy" type="button">Buy now</button>
  </div>
  <div class="wish-actions">
    <button type="button" class="link-btn" data-wish="${p.id}" aria-pressed="${wishlist.has(p.id)}">♡ Add to wishlist</button>
    <button type="button" class="link-btn" data-compare="${p.id}">⇄ Compare</button>
  </div>
  <p class="notice error" id="pdp-error" hidden role="alert"></p>
  <div class="trust">
    <div>${icon('truck')} Islandwide delivery${cfg.freeShippingOver ? ` · free over Rs. ${Number(cfg.freeShippingOver).toLocaleString('en-US')}` : ''}</div>
    <div>${icon('swap')} ${cfg.exchangeDays || 7}-day exchange on ready-to-wear sizes</div>
    <div>${icon('lock')} Secure checkout with PayHere${cfg.paymentMethods?.includes('koko') ? ' · Koko instalments' : ''}</div>
  </div>
  <div class="accordion">
    <details open><summary>Description</summary><div class="content">${esc(p.description || '')}</div></details>
    ${p.garmentLength || p.sleeveLength ? `<details><summary>Measurements</summary><div class="content">${p.garmentLength ? `Length (shoulder to hem): ${p.garmentLength} cm\n` : ''}${p.sleeveLength ? `Sleeve length: ${p.sleeveLength} cm` : ''}</div></details>` : ''}
    <details><summary>Delivery &amp; exchange</summary><div class="content">Ready-to-wear: dispatched in 2–5 working days. Custom size: 7–14 working days.\nExchanges within ${cfg.exchangeDays || 7} days for ready-to-wear sizes (unworn, tags on). Custom-made pieces are altered free if they don’t match the measurements you gave. <a href="/shipping-returns.html">Full policy</a></div></details>
  </div>`;

/* ---------- Size selection ---------- */
function selectSize(size) {
  state.size = size;
  $$('#sizes .size-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.size === size)));
  $('#custom-panel').hidden = size !== 'Custom';
  $('#pdp-error').hidden = true;
  if (size === 'Custom') renderCustom();
}
$$('#sizes .size-btn').forEach((b) => b.addEventListener('click', () => selectSize(b.dataset.size)));

function renderCustom() {
  const box = $('#custom-summary');
  const c = state.custom || loadSaved();
  if (!c) { box.hidden = true; return; }
  state.custom = c;
  const entries = Object.entries(c.measurements).filter(([k]) => LABELS[k]);
  box.innerHTML = `<strong>${c.source === '3d-avatar' ? 'Measurements from your 3D avatar' : 'Your measurements'}</strong> <button type="button" class="link-btn" id="edit-measure">Edit</button>
    <dl>${entries.map(([k, v]) => `<div><dt>${LABELS[k]}</dt><dd>${esc(v)} cm</dd></div>`).join('')}</dl>`;
  box.hidden = false;
  $('#edit-measure').onclick = openMeasure;
}

/* ---------- Measurements dialog ---------- */
const dlg = $('#measure-dialog');
function openMeasure() {
  const m = (state.custom || loadSaved())?.measurements || {};
  for (const k of ['bust', 'waist', 'hips', 'shoulder', 'height', 'length']) $(`#m-${k}`).value = m[k] ?? (k === 'bust' ? m.chest ?? '' : '');
  $('#m-note').value = state.custom?.note || '';
  if (!$('#m-length').value && p.garmentLength) $('#m-length').value = p.garmentLength;
  $('#measure-error').hidden = true;
  dlg.showModal();
}
$('#open-measure').addEventListener('click', openMeasure);
$('#measure-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const m = {}; let err = '';
  for (const k of ['bust', 'waist', 'hips', 'shoulder', 'height', 'length']) {
    const el = $(`#m-${k}`), v = el.value.trim();
    el.removeAttribute('aria-invalid');
    if (!v) { if (el.required) { err ||= `Enter your ${k}.`; el.setAttribute('aria-invalid', 'true'); } continue; }
    const n = Number(v);
    if (!Number.isFinite(n) || n < +el.min || n > +el.max) { err ||= `${k[0].toUpperCase() + k.slice(1)} should be between ${el.min} and ${el.max} cm.`; el.setAttribute('aria-invalid', 'true'); continue; }
    m[k] = Math.round(n * 2) / 2;
  }
  if (err) { $('#measure-error').textContent = err; $('#measure-error').hidden = false; return; }
  state.custom = { source: 'manual', measurements: m, note: $('#m-note').value.trim().slice(0, 300) };
  storeSaved({ source: 'manual', measurements: m, savedAt: Date.now() });
  dlg.close();
  renderCustom();
  toast('Measurements saved for this order.');
});
for (const d of $$('dialog')) {
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  for (const b of $$('[data-close-dialog]', d)) b.addEventListener('click', () => d.close());
}
$('#open-chart').addEventListener('click', () => $('#size-chart').showModal());

/* ---------- Quantity + add to cart ---------- */
const qty = $('#qty');
const setQty = (n) => { state.qty = Math.max(1, Math.min(20, n || 1)); qty.value = state.qty; };
$('#qty-dec').onclick = () => setQty(state.qty - 1);
$('#qty-inc').onclick = () => setQty(state.qty + 1);
qty.onchange = () => setQty(+qty.value);

function addToCart() {
  const error = $('#pdp-error');
  const fail = (msg) => { error.textContent = msg; error.hidden = false; return false; };
  if (!state.size) return fail('Please choose a size.');
  if (state.size === 'Custom') {
    if (!state.custom) return fail('Add your measurements — create your 3D avatar or enter them manually.');
    const m = state.custom.measurements;
    if (!(m.bust || m.chest) || !m.waist || !m.hips) return fail('Custom size needs bust, waist and hip measurements.');
  } else if (soldOut) return fail('This size is sold out.');
  cart.add({
    productId: p.id, slug: p.slug, name: p.name, price: p.price, image: p.images[0]?.thumb || null,
    size: state.size, qty: state.qty, custom: state.size === 'Custom' ? state.custom : null,
  });
  return true;
}
$('#add').addEventListener('click', () => { if (addToCart()) { toast('Added to your bag'); document.dispatchEvent(new Event('cart:open')); } });
$('#buy').addEventListener('click', () => { if (addToCart()) location.href = '/checkout.html'; });

/* ---------- Returning from the 3D fitting room ---------- */
if (params.get('fit') === '1' && p.customizable) {
  const saved = loadSaved();
  if (saved) {
    state.custom = saved;
    selectSize('Custom');
    toast('Your 3D avatar measurements are ready. Review them, then add to bag.');
    $('#custom-panel').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  history.replaceState(null, '', location.pathname);
}

/* ---------- Related ---------- */
if (data.related.length) {
  $('#related').innerHTML = data.related.map((r) => productCard(r, cfg)).join('');
  $('#related-section').hidden = false;
}
