import { ready, api, $, $$, esc, cart, toast, productCard, priceHtml, bnplLine, icon, wishlist } from './common.js';
import { dropIntoBag } from './bag.js';
import { mountDressora } from '/dressora/dressora-mount.js';
import { fabricPreview } from './fabric-preview.js';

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
// Colours come from the photos (each photo can be tagged with a colour in Admin).
// Photos without a colour are shown with every colour.
const colors = p.colors || [];
const fabrics = p.fabrics || [];
state.fabric = null; // a fabric from p.fabrics = made to order in that cloth
// With two or more fabrics the shopper must choose one (or "As shown") before adding to the bag.
const needFabric = fabrics.length >= 2;
state.fabricChosen = !needFabric;
const photosFor = (c) => (c ? p.images.filter((im) => !im.color || im.color === c) : p.images);
// The shopper picks the colour; a ?color= link (from a colour swatch) counts as their choice.
state.color = colors.find((c) => c.name === params.get('color'))?.name || null;
const shownColor = () => state.color || colors[0]?.name || null;

/** A scroll-snap track: native swipe on touch; arrows, thumbs and keys call go(). */
function slider(track, onChange, signal) {
  let cur = 0, raf = 0;
  const count = track.children.length;
  const go = (i, smooth = true) => {
    if (!count) return;
    cur = (i + count) % count;
    track.scrollTo({ left: cur * track.clientWidth, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
    onChange(cur);
  };
  track.addEventListener('scroll', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      if (i !== cur && i >= 0 && i < count) { cur = i; onChange(cur); }
    });
  }, { passive: true, signal });
  addEventListener('resize', () => track.scrollTo({ left: cur * track.clientWidth }), { passive: true, signal });
  return { go, step: (d) => go(cur + d), get index() { return cur; } };
}

const lb = document.createElement('dialog');
lb.className = 'lightbox';
lb.setAttribute('aria-label', `${p.name} photos`);
document.body.append(lb);
let imgs = [], n = 0, gallery = null, lbSlider = null, slides = null, galleryAbort = null;
const openViewer = (start) => {
  if (!n) return;
  lb.showModal();
  document.documentElement.classList.add('lb-open');
  requestAnimationFrame(() => lbSlider.go(Number.isInteger(start) && start >= 0 ? start : gallery.index, false));
};
lb.addEventListener('close', () => { document.documentElement.classList.toggle('lb-open', false); gallery?.go(lbSlider.index, false); });
lb.addEventListener('click', (e) => { if (e.target.classList.contains('lb-slide') || e.target === lb) lb.close(); });

function renderGallery() {
  galleryAbort?.abort();
  galleryAbort = new AbortController();
  const { signal } = galleryAbort;
  imgs = photosFor(shownColor()); n = imgs.length;
  const label = `${p.name}${shownColor() ? ` – ${shownColor()}` : ''}`;
  const alt = (i) => esc(`${label}${n > 1 ? ` – photo ${i + 1} of ${n}` : ''}`);
  const navBtns = (cls) => (n > 1 ? `<button type="button" class="${cls} prev" data-step="-1" aria-label="Previous photo">${icon('left')}</button><button type="button" class="${cls} next" data-step="1" aria-label="Next photo">${icon('right')}</button>` : '');
  main.innerHTML = `
    <div class="slides" id="slides" tabindex="0" role="region" aria-roledescription="carousel" aria-label="Product photos">
      ${imgs.map((im, i) => `<div class="slide"><img src="${esc(im.src)}" alt="${alt(i)}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async" draggable="false"></div>`).join('')}
    </div>
    ${navBtns('g-nav')}
    ${!p.inStock ? '<span class="sold-tag">Sold out</span>' : ''}
    ${n > 1 ? '<span class="g-count" id="g-count" aria-live="polite"></span>' : ''}
    ${n ? `<button type="button" class="g-full" id="g-full" aria-label="View photos full screen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>` : ''}`;
  $('#thumbs').innerHTML = n > 1 ? imgs.map((im, i) => `<button type="button" aria-label="Show photo ${i + 1}"><img src="${esc(im.thumb)}" alt="" loading="lazy"></button>`).join('') : '';
  $('.gallery').classList.toggle('single', n <= 1);

  slides = $('#slides');
  gallery = slider(slides, (i) => {
    $$('#thumbs button').forEach((b, j) => { b.classList.toggle('active', i === j); b.setAttribute('aria-current', String(i === j)); });
    if ($('#g-count')) $('#g-count').textContent = `${i + 1} / ${n}`;
  }, signal);
  gallery.go(0, false);
  // Desktop shows the photos stacked: a thumbnail scrolls the page to its photo, and the thumbnail of the
  // photo in view is marked as you scroll. Phones keep the swipe slider.
  const stacked = matchMedia('(min-width: 901px)');
  const markThumb = (i) => $$('#thumbs button').forEach((b, j) => { b.classList.toggle('active', i === j); b.setAttribute('aria-current', String(i === j)); if (i === j && stacked.matches) b.scrollIntoView({ block: 'nearest' }); });
  $$('#thumbs button').forEach((b, i) => b.addEventListener('click', () => {
    if (stacked.matches) { slides.children[i]?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); markThumb(i); }
    else gallery.go(i);
  }));
  if (n > 1 && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => {
      if (!stacked.matches) return;
      for (const e of es) if (e.isIntersecting) markThumb([...slides.children].indexOf(e.target));
    }, { rootMargin: '-45% 0px -45% 0px' });
    [...slides.children].forEach((el) => io.observe(el));
    signal.addEventListener('abort', () => io.disconnect());
  }
  $$('.g-nav', main).forEach((b) => b.addEventListener('click', () => gallery.step(+b.dataset.step)));
  // A click opens the full-screen viewer.
  slides.addEventListener('click', (e) => openViewer([...slides.children].indexOf(e.target.closest('.slide'))));
  // Desktop mouse: the photo under the pointer zooms in and follows the pointer, with a round "+" cursor.
  const hoverZoom = matchMedia('(min-width: 901px) and (hover: hover) and (pointer: fine)');
  const lens = document.createElement('span');
  lens.className = 'zoom-cursor'; lens.setAttribute('aria-hidden', 'true');
  main.append(lens);
  let zoomed = null;
  const unzoom = () => { zoomed?.classList.remove('zoomed'); zoomed = null; lens.classList.remove('on'); };
  slides.addEventListener('pointermove', (e) => {
    const s = e.pointerType === 'mouse' && hoverZoom.matches ? e.target.closest('.slide') : null;
    if (s !== zoomed) { unzoom(); if (s) { zoomed = s; s.classList.add('zoomed'); lens.classList.add('on'); } }
    if (!s) return;
    const r = s.getBoundingClientRect();
    s.style.setProperty('--zx', `${((e.clientX - r.left) / r.width) * 100}%`);
    s.style.setProperty('--zy', `${((e.clientY - r.top) / r.height) * 100}%`);
    const m = main.getBoundingClientRect();
    lens.style.transform = `translate(${e.clientX - m.left}px, ${e.clientY - m.top}px)`;
  }, { signal });
  slides.addEventListener('pointerleave', unzoom, { signal });
  addEventListener('scroll', unzoom, { signal, passive: true });
  $('#g-full')?.addEventListener('click', () => openViewer());

  /* Full-screen viewer for the same photos */
  // The page stays visible (dimmed) behind; the photo sits in the middle and all photos are listed at the side.
  lb.innerHTML = `
    <div class="lb-stage">
      <div class="lb-track">${imgs.map((im, i) => `<div class="lb-slide"><img src="${esc(im.src)}" alt="${alt(i)}" loading="lazy" decoding="async" draggable="false"></div>`).join('')}</div>
      ${navBtns('lb-nav')}
      <span class="lb-count"></span>
    </div>
    ${n > 1 ? `<aside class="lb-side" aria-label="All photos"><div class="lb-grid">${imgs.map((im, i) => `<button type="button" data-i="${i}" aria-label="Show photo ${i + 1}"><img src="${esc(im.thumb || im.src)}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div></aside>` : ''}
    <button type="button" class="lb-close" aria-label="Close">${icon('x')}</button>`;
  lb.classList.toggle('lb-single', n <= 1);
  lbSlider = slider($('.lb-track', lb), (i) => {
    $('.lb-count', lb).textContent = n > 1 ? `${i + 1} / ${n}` : '';
    $$('.lb-grid button', lb).forEach((b, j) => { b.classList.toggle('active', i === j); b.setAttribute('aria-current', String(i === j)); if (i === j && lb.open) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  }, signal);
  $$('.lb-grid button', lb).forEach((b) => b.addEventListener('click', () => lbSlider.go(+b.dataset.i)));
  $$('.lb-nav', lb).forEach((b) => b.addEventListener('click', () => lbSlider.step(+b.dataset.step)));
  $('.lb-close', lb).addEventListener('click', () => lb.close());
}
renderGallery();

// ← / → change photos (in the viewer when it is open, otherwise on the page).
document.addEventListener('keydown', (e) => {
  if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey || n < 2) return;
  const d = e.key === 'ArrowLeft' ? -1 : 1;
  if (lb.open) { e.preventDefault(); lbSlider.step(d); return; }
  const a = document.activeElement;
  if (document.querySelector('dialog[open]') || (a && a !== document.body && !a.closest('.gallery'))) return;
  e.preventDefault(); gallery.step(d);
});

/* ---------- Info ---------- */
const soldOut = !p.inStock;
$('#info').innerHTML = `
  ${p.category ? `<div class="eyebrow">${esc(p.category.name)}</div>` : ''}
  <h1>${esc(p.name)}</h1>
  ${priceHtml(p)}
  ${bnplLine(p.price, cfg)}
  ${p.sku ? `<div class="sku">SKU: ${esc(p.sku)}</div>` : ''}
  ${colors.length ? `<div class="opt-label"><span><strong>Select colour:</strong> <b id="color-name">${state.color ? esc(state.color) : '<i class="opt-need">Choose a colour</i>'}</b></span></div>
  <div class="colors" id="colors" role="group" aria-label="Colour">
    ${colors.map((c) => `<button type="button" class="color-btn" data-color="${esc(c.name)}" aria-pressed="${c.name === state.color}" title="${esc(c.name)}"><img src="${esc(c.thumb)}" alt="${esc(c.name)}"></button>`).join('')}
  </div>` : ''}
  ${fabrics.length ? `<div class="opt-label"><span><strong>Fabric:</strong> <b id="fabric-name">${needFabric ? '<i class="opt-need">Choose a fabric</i>' : 'As shown'}</b></span></div>
  <div class="fabrics" id="fabrics" role="group" aria-label="Fabric">
    ${needFabric ? `<button type="button" class="fab-btn fab-shown" data-fabric="" aria-pressed="false" title="As shown in the photos" aria-label="As shown in the photos">As shown</button>` : ''}
    ${fabrics.map((f) => `<button type="button" class="fab-btn" data-fabric="${esc(f.id)}" aria-pressed="false" title="${esc(f.name)}" aria-label="${esc(f.name)}"><img src="${esc(f.thumb)}" alt="" loading="lazy" decoding="async"></button>`).join('')}
  </div>
  <p class="fab-note" id="fab-preview" hidden></p>` : ''}
  <div class="opt-label"><span>Select size</span><button type="button" class="link-btn" id="open-chart">Size guide</button></div>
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
    <button class="btn" id="add" type="button">Add to bag ${icon('bag')}</button>
    <button class="btn outline" id="buy" type="button">Buy now</button>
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


// Dressora virtual try-on button, just above "Add to bag" (popup + flow in /dressora/).
mountDressora({ product: p, getSize: () => state.size, getColor: () => state.color || shownColor() });
if (state.color && state.color !== colors[0]?.name) {
  const fitImg = document.querySelector('.ai-fit-checker__garment-img');
  if (fitImg) fitImg.src = colors.find((c) => c.name === state.color)?.thumb || fitImg.src;
}

/* ---------- Info column (desktop): pinned just under the header; see .pdp-info in store.css ---------- */
const pinInfo = () => {
  const header = Math.ceil(document.querySelector('header.site-header')?.getBoundingClientRect().height || 0);
  ($('.pdp') || $('#info')).style.setProperty('--info-top', `${header + 20}px`);
};
addEventListener('resize', pinInfo, { passive: true });
pinInfo();

/* ---------- Colour selection ---------- */
$$('#colors .color-btn').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.color === state.color) return;
  const redraw = b.dataset.color !== shownColor();
  state.color = b.dataset.color;
  $$('#colors .color-btn').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  $('#color-name').textContent = state.color;
  $('#pdp-error').hidden = true;
  if (redraw) { renderGallery(); showFabric(false); }
  // The try-on popup shows (and sends) the chosen colour.
  const fitImg = document.querySelector('.ai-fit-checker__garment-img');
  if (fitImg) fitImg.src = colors.find((c) => c.name === state.color)?.thumb || fitImg.src;
  const u = new URL(location.href); u.searchParams.set('color', state.color); history.replaceState(null, '', u);
}));

/* ---------- Fabric selection (made to order in the chosen cloth) ---------- */
$$('#fabrics .fab-btn').forEach((b) => b.addEventListener('click', () => {
  // Tap a fabric to choose it; tap it again to go back to the design as shown.
  // With "As shown" on the list, every tap is a choice (tapping the chosen one again keeps it).
  const f = needFabric ? fabrics.find((x) => x.id === b.dataset.fabric) || null
    : state.fabric?.id === b.dataset.fabric ? null : fabrics.find((x) => x.id === b.dataset.fabric) || null;
  state.fabric = f;
  state.fabricChosen = true;
  $$('#fabrics .fab-btn').forEach((x) => x.setAttribute('aria-pressed', String(needFabric ? x === b : !!f && x === b)));
  $('#fabric-name').textContent = f ? f.name : 'As shown';
  const pv = $('#fab-preview');
  pv.hidden = !f;
  pv.innerHTML = f ? `Made to order in this fabric · 7–14 working days · <button type="button" class="fab-zoom">See closer</button>${p.fabricMasks ? '<br><span class="fab-hint">The photo shows a preview in this fabric; the real piece may differ slightly.</span>' : ''}` : '';
  pv.querySelector('.fab-zoom')?.addEventListener('click', () => openFabricViewer(fabrics.indexOf(f)));
  // Ready-made stock doesn't matter for a made-to-order fabric.
  $$('#sizes .size-btn:not(.custom-size)').forEach((x) => { x.disabled = soldOut && !f; });
  if (soldOut && !f && state.size && state.size !== 'Custom') selectSize(null);
  $('#pdp-error').hidden = true;
  showFabric(true);
}));

// The chosen fabric drawn on the design (2D), on every photo of the shown colour (front, back, side…) and in the
// full-screen viewer. Each photo needs the mask the admin makes automatically; a photo without one stays as it is.
let fabricRun = 0;
async function showFabric(reveal) {
  const run = ++fabricRun;
  const slideEls = [...(slides?.children || [])], thumbEls = $$('#thumbs button img'), lbEls = $$('.lb-track img', lb);
  const sets = imgs.map((im, i) => ({ im, i, mask: p.fabricMasks?.[im.src], els: [slideEls[i]?.querySelector('img'), thumbEls[i], lbEls[i]].filter(Boolean) }));
  for (const { els } of sets) for (const el of els) el.dataset.orig ||= el.getAttribute('src');
  const reset = ({ i, els }) => {
    for (const el of els) el.src = el.dataset.orig;
    slideEls[i]?.classList.remove('fab-on', 'fab-busy'); slideEls[i]?.querySelector('.fab-tag')?.remove();
  };
  if (!state.fabric) { sets.forEach(reset); return; }
  const f = state.fabric;
  const todo = sets.filter((x) => x.mask);
  sets.filter((x) => !x.mask).forEach(reset);
  todo.forEach(({ i }) => slideEls[i]?.classList.add('fab-busy'));
  let first = true;
  for (const set of todo) {
    const { im, i, mask, els } = set;
    const slide = slideEls[i];
    try {
      const url = await fabricPreview(im.src, mask, f.src);
      if (run !== fabricRun) return;
      for (const el of els) el.src = url;
      if (slide) {
        slide.classList.add('fab-on');
        let tag = slide.querySelector('.fab-tag');
        if (!tag) { tag = document.createElement('span'); tag.className = 'fab-tag'; slide.append(tag); }
        tag.textContent = `Preview · ${f.name}`;
      }
      if (reveal && first) {
        first = false;
        if (matchMedia('(min-width: 901px)').matches) {
          const r = slide?.getBoundingClientRect();
          if (r && (r.bottom < 120 || r.top > innerHeight)) slide.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (!todo.some((x) => x.i === gallery?.index)) gallery?.go(i);
      }
    } catch { if (run === fabricRun) reset(set); }
    finally { if (run === fabricRun) slide?.classList.remove('fab-busy'); }
  }
}

// "See closer": the fabric photos in the same viewer as the product photos (stays on this page).
let fabLb = null, fabSlider = null;
function openFabricViewer(start) {
  if (!fabrics.length) return;
  if (!fabLb) {
    const m = fabrics.length;
    fabLb = document.createElement('dialog');
    fabLb.className = 'lightbox';
    fabLb.setAttribute('aria-label', `${p.name} fabrics`);
    fabLb.innerHTML = `
      <div class="lb-stage">
        <div class="lb-track">${fabrics.map((f) => `<div class="lb-slide"><img src="${esc(f.src)}" alt="${esc(f.name)}" loading="lazy" decoding="async" draggable="false"></div>`).join('')}</div>
        ${m > 1 ? `<button type="button" class="lb-nav prev" data-step="-1" aria-label="Previous fabric">${icon('left')}</button><button type="button" class="lb-nav next" data-step="1" aria-label="Next fabric">${icon('right')}</button>` : ''}
        <span class="lb-count" aria-live="polite"></span>
      </div>
      ${m > 1 ? `<aside class="lb-side" aria-label="All fabrics"><div class="lb-grid lb-grid-sq">${fabrics.map((f, i) => `<button type="button" data-i="${i}" aria-label="${esc(f.name)}" title="${esc(f.name)}"><img src="${esc(f.thumb)}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div></aside>` : ''}
      <button type="button" class="lb-close" aria-label="Close">${icon('x')}</button>`;
    fabLb.classList.toggle('lb-single', m <= 1);
    document.body.append(fabLb);
    fabSlider = slider($('.lb-track', fabLb), (i) => {
      $('.lb-count', fabLb).textContent = `${fabrics[i].name}${m > 1 ? ` · ${i + 1} / ${m}` : ''}`;
      $$('.lb-grid button', fabLb).forEach((b, j) => { b.classList.toggle('active', i === j); b.setAttribute('aria-current', String(i === j)); if (i === j && fabLb.open) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
    });
    $$('.lb-grid button', fabLb).forEach((b) => b.addEventListener('click', () => fabSlider.go(+b.dataset.i)));
    $$('.lb-nav', fabLb).forEach((b) => b.addEventListener('click', () => fabSlider.step(+b.dataset.step)));
    $('.lb-close', fabLb).addEventListener('click', () => fabLb.close());
    fabLb.addEventListener('click', (e) => { if (e.target.classList.contains('lb-slide') || e.target === fabLb) fabLb.close(); });
    fabLb.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault(); fabSlider.step(e.key === 'ArrowLeft' ? -1 : 1);
    });
    fabLb.addEventListener('close', () => document.documentElement.classList.remove('lb-open'));
  }
  fabLb.showModal();
  document.documentElement.classList.add('lb-open');
  requestAnimationFrame(() => fabSlider.go(Math.max(0, start), false));
}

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
  box.innerHTML = `<div class="custom-summary-head"><strong>${c.source === '3d-avatar' ? 'Measurements from your 3D avatar' : 'Your measurements'}</strong>
      <span class="custom-summary-actions"><button type="button" class="link-btn" id="edit-measure">Edit</button><button type="button" class="link-btn danger" id="delete-measure">Delete</button></span></div>
    <dl>${entries.map(([k, v]) => `<div><dt>${LABELS[k]}</dt><dd>${esc(v)} cm</dd></div>`).join('')}</dl>`;
  box.hidden = false;
  $('#edit-measure').onclick = openMeasure;
  $('#delete-measure').onclick = deleteMeasurements;
}

// Forget the saved measurements (this device only); the shopper can add new ones or pick a standard size.
function deleteMeasurements() {
  if (!confirm('Delete your saved measurements from this device?')) return;
  try { localStorage.removeItem(MEAS_KEY); } catch { /* private mode */ }
  state.custom = null;
  renderCustom();
  toast('Measurements deleted');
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
// This design's own size guide image (uploaded in the admin) replaces the standard chart.
if (p.sizeGuide?.src) {
  const own = $('#own-chart'), g = p.sizeGuide;
  own.innerHTML = `<p class="hint">Measurements for this design.${p.customizable ? ' Between sizes? Choose <strong>Custom size</strong> and we’ll tailor it.' : ''}</p>
    <a class="own-chart-img" href="${esc(g.src)}" target="_blank" rel="noopener" aria-label="Open the size guide full size"><img src="${esc(g.src)}" alt="Size guide for ${esc(p.name)}" width="${+g.width || ''}" height="${+g.height || ''}" loading="lazy" decoding="async"></a>
    <p class="own-chart-tip">Tap the image to zoom.</p>`;
  own.hidden = false;
  $('#std-chart').hidden = true;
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
  if (colors.length && !state.color) { $('#colors')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return fail('Please choose a colour.'); }
  if (!state.fabricChosen) { $('#fabrics')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return fail('Please choose a fabric.'); }
  if (!state.size) { $('#sizes')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return fail('Please choose a size.'); }
  if (state.size === 'Custom') {
    if (!state.custom) return fail('Add your measurements — create your 3D avatar or enter them manually.');
    const m = state.custom.measurements;
    if (!(m.bust || m.chest) || !m.waist || !m.hips) return fail('Custom size needs bust, waist and hip measurements.');
  } else if (soldOut && !state.fabric) return fail('This size is sold out.');
  cart.add({
    productId: p.id, slug: p.slug, name: p.name, price: p.price, image: photosFor(state.color)[0]?.thumb || null,
    color: state.color, size: state.size, qty: state.qty, custom: state.size === 'Custom' ? state.custom : null,
    fabric: state.fabric ? { id: state.fabric.id, name: state.fabric.name, thumb: state.fabric.thumb } : null,
  });
  return true;
}
let dropping = false;
$('#add').addEventListener('click', async () => {
  if (dropping || !addToCart()) return;
  dropping = true;
  toast('Added to your bag');
  // The garment (its cut-out when the shop has one, else the photo on screen) flies from the gallery into the bag.
  const shown = slides?.children[gallery?.index || 0]?.querySelector('img') || $('#main-image img');
  // The chosen colour's own cut-out; the main cut-out belongs to the first colour.
  const cut = p.colorCutouts?.[state.color] || (!colors.length || state.color === colors[0].name ? p.cutout : null);
  const src = cut?.src || shown?.currentSrc || shown?.src;
  try { await dropIntoBag({ src, from: shown }); } finally { dropping = false; }
  // The cart does not pop open; the bag (and the header count) show it was added. Tap the bag to open the cart.
});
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
