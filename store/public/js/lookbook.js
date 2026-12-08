// "Shop the look" sale lookbook on the homepage: switch looks, pick sizes, add pieces,
// and watch them drop into the TUUTOO bag. No audio anywhere.
import { api, $, $$, esc, money, cart, toast } from './common.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SIZE_DEFAULT = ['M', 'S', 'L'];

export async function initLookbook() {
  const root = $('#lookbook');
  if (!root) return;
  let looks = [];
  try { ({ looks } = await api('/looks')); } catch { return; }
  if (!looks?.length) return;
  root.hidden = false;

  const frames = $('#lk-frames'), items = $('#lk-items'), thumbs = $('#lk-thumbs');
  const stage = $('#lk-stage'), bag = $('#tt-bag'), bagCount = $('#tt-bag-count');
  const chosen = new Map(); // productId -> size
  let cur = 0, busy = false;

  const off = (p) => Math.round((1 - p.price / p.comparePrice) * 100);
  const photo = (p) => {
    const c = p.colors?.[0]?.name;
    return (c && p.images.find((im) => im.color === c)) || p.images.find((im) => !im.color) || p.images[0] || {};
  };
  const sizeFor = (p) => chosen.get(p.id) ?? (p.sizes.length ? (SIZE_DEFAULT.find((s) => p.sizes.includes(s)) || p.sizes[0]) : 'Free size');

  frames.innerHTML = looks.map((l, i) => `<figure class="lk-frame${i ? '' : ' on'}" data-i="${i}">
      ${l.image ? `<img src="${esc(l.image.src)}" alt="${esc(l.title || `Sale look ${i + 1}`)}" ${i ? 'loading="lazy"' : ''} decoding="async">` : ''}
      ${l.title ? `<figcaption>${esc(l.title)}</figcaption>` : ''}</figure>`).join('');
  thumbs.innerHTML = looks.length > 1 ? looks.map((l, i) => `<button type="button" role="tab" class="lk-thumb${i ? '' : ' on'}" aria-selected="${!i}" aria-label="Look ${i + 1}" data-i="${i}">${l.image ? `<img src="${esc(l.image.src)}" alt="" loading="lazy">` : ''}<span>${String(i + 1).padStart(2, '0')}</span></button>`).join('') : '';
  $('#lk-prev').hidden = $('#lk-next').hidden = looks.length < 2;

  function renderItems() {
    const l = looks[cur];
    const now = l.products.reduce((a, p) => a + p.price, 0), was = l.products.reduce((a, p) => a + p.comparePrice, 0);
    $('#lk-pieces').textContent = `${l.products.length} ${l.products.length === 1 ? 'piece' : 'pieces'}`;
    $('#lk-count').textContent = `Look ${String(cur + 1).padStart(2, '0')} / ${String(looks.length).padStart(2, '0')}`;
    $('#lk-stage-badge').textContent = `Sale · up to −${Math.max(...l.products.map(off))}%`;
    $('#lk-total').innerHTML = `<s>${money(was)}</s> <b>${money(now)}</b>`;
    $('#lk-complete').hidden = l.products.length < 2;
    items.style.setProperty('--n', l.products.length);
    items.innerHTML = l.products.map((p, k) => {
      const im = photo(p), size = sizeFor(p);
      return `<article class="lk-item" data-id="${p.id}">
        <a class="lk-ph" href="/product/${encodeURIComponent(p.slug)}"><img src="${esc(im.thumb || im.src || '')}" alt="${esc(p.name)}" loading="lazy" decoding="async"><span class="lk-badge">Sale −${off(p)}%</span></a>
        <a class="lk-name" href="/product/${encodeURIComponent(p.slug)}">${esc(p.name)}</a>
        <div class="lk-price"><b>${money(p.price)}</b><s>${money(p.comparePrice)}</s></div>
        <div class="lk-save">You save ${money(p.comparePrice - p.price)}</div>
        ${p.sizes.length ? `<div class="lk-sizes" role="radiogroup" aria-label="Size for ${esc(p.name)}">${p.sizes.map((s) => `<button type="button" role="radio" aria-checked="${s === size}" class="${s === size ? 'on' : ''}" data-size="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
        <button class="lk-add" type="button" data-add>Add</button>
      </article>`;
    }).join('');
    // CSP blocks inline style attributes, so the stagger index is set through the CSSOM.
    $$('.lk-item', items).forEach((el, k) => el.style.setProperty('--k', k));
  }

  function go(n) {
    if (!looks.length) return;
    const next = (n + looks.length) % looks.length;
    if (next === cur) return;
    const dir = n > cur ? 1 : -1;
    const fs = $$('.lk-frame', frames);
    fs.forEach((f) => f.classList.remove('on', 'from-l', 'from-r'));
    fs[next].classList.add('on', dir > 0 ? 'from-r' : 'from-l');
    $$('.lk-thumb', thumbs).forEach((t, i) => { t.classList.toggle('on', i === next); t.setAttribute('aria-selected', String(i === next)); });
    cur = next;
    items.classList.add('swap');
    setTimeout(() => { renderItems(); items.classList.remove('swap'); }, reduce ? 0 : 180);
  }

  /* ---------- Bag: appear, catch the garment, show count ---------- */
  let hideTimer;
  const phone = matchMedia('(max-width: 900px)');
  const showBag = () => {
    clearTimeout(hideTimer);
    // Desktop: the bag sits in the photo. Phones: it floats above the page, so it lives on <body>.
    const home = phone.matches ? document.body : stage;
    if (bag.parentNode !== home) home.append(bag);
    bag.classList.toggle('floating', phone.matches);
    bagCount.textContent = cart.count();
    if (bag.hidden) { bag.hidden = false; requestAnimationFrame(() => bag.classList.add('show')); }
  };
  const scheduleHide = () => { clearTimeout(hideTimer); hideTimer = setTimeout(() => { bag.classList.remove('show'); setTimeout(() => { if (!bag.classList.contains('show')) bag.hidden = true; }, 400); }, 3200); };
  bag.addEventListener('click', () => document.dispatchEvent(new Event('cart:open')));
  bag.addEventListener('pointerenter', () => clearTimeout(hideTimer));
  bag.addEventListener('pointerleave', scheduleHide);

  function fly(img) {
    if (reduce || !img) return Promise.resolve();
    const a = img.getBoundingClientRect(), b = bag.getBoundingClientRect();
    if (!a.width || !b.width) return Promise.resolve();
    const ghost = img.cloneNode();
    ghost.className = 'lk-ghost'; ghost.removeAttribute('loading');
    Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
    document.body.append(ghost);
    // Aim for the bag's opening (top edge of the bag body).
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height * 0.3 - (a.top + a.height / 2);
    const s = Math.min(0.42, (b.width * 0.55) / a.width);
    const lift = Math.min(-60, dy * 0.25 - 90);
    const anim = ghost.animate([
      { transform: 'translate(0,0) scale(1) rotate(0)', opacity: 1, offset: 0 },
      { transform: `translate(${dx * 0.55}px, ${dy * 0.35 + lift}px) scale(${(1 + s) / 2}) rotate(${dx > 0 ? 8 : -8}deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy - 18}px) scale(${s}) rotate(0)`, opacity: 1, offset: 0.82 },
      { transform: `translate(${dx}px, ${dy + 26}px) scale(${s * 0.8})`, opacity: 0, offset: 1 },
    ], { duration: 900, easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'forwards' });
    return anim.finished.then(() => ghost.remove(), () => ghost.remove());
  }

  async function addOne(p, card) {
    const im = photo(p);
    cart.add({
      productId: p.id, slug: p.slug, name: p.name, price: p.price, image: im.thumb || im.src || '',
      size: sizeFor(p), color: p.colors?.[0]?.name || undefined, qty: 1, custom: null,
    });
    showBag();
    bag.classList.remove('bump'); void bag.offsetWidth;
    await fly($('.lk-ph img', card));
    bag.classList.add('bump');
    bagCount.textContent = cart.count();
  }

  async function addFrom(cards) {
    if (busy) return;
    busy = true;
    const l = looks[cur];
    const btns = cards.map((c) => $('[data-add]', c));
    btns.forEach((b) => { b.classList.add('adding'); b.textContent = 'Adding'; });
    $('#lk-complete').disabled = true;
    try {
      for (const [k, c] of cards.entries()) {
        const p = l.products.find((x) => x.id === +c.dataset.id);
        if (k) await new Promise((r) => setTimeout(r, reduce ? 0 : 160));
        await addOne(p, c);
        btns[k].classList.remove('adding'); btns[k].classList.add('added'); btns[k].textContent = 'Added ✓';
      }
      toast(cards.length > 1 ? `${cards.length} sale pieces added to your bag` : 'Added to your bag');
    } finally {
      busy = false; $('#lk-complete').disabled = false; scheduleHide();
      setTimeout(() => btns.forEach((b) => { if (b.isConnected) { b.classList.remove('added'); b.textContent = 'Add'; } }), 1800);
    }
  }

  items.addEventListener('click', (e) => {
    const s = e.target.closest('[data-size]');
    if (s) {
      const card = s.closest('.lk-item');
      chosen.set(+card.dataset.id, s.dataset.size);
      $$('[data-size]', card).forEach((b) => { const on = b === s; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
      return;
    }
    const add = e.target.closest('[data-add]');
    if (add) addFrom([add.closest('.lk-item')]);
  });
  $('#lk-complete').addEventListener('click', () => addFrom($$('.lk-item', items)));
  $('#lk-prev').addEventListener('click', () => go(cur - 1));
  $('#lk-next').addEventListener('click', () => go(cur + 1));
  thumbs.addEventListener('click', (e) => { const t = e.target.closest('[data-i]'); if (t) go(+t.dataset.i); });
  root.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea')) return;
    if (e.key === 'ArrowLeft') go(cur - 1); else if (e.key === 'ArrowRight') go(cur + 1);
  });
  // Swipe between looks on touch screens.
  let sx = null, sy = 0;
  stage.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (sx === null) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) go(cur + (dx < 0 ? 1 : -1));
  }, { passive: true });
  document.addEventListener('cart:change', () => { if (!bag.hidden) bagCount.textContent = cart.count(); });

  renderItems();
}
