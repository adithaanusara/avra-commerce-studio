// "Shop the look" sale lookbook: cut-out models on a stage, garments hanging on a rail,
// and an animated TUUTOO paper bag that catches what you add. No audio anywhere.
import { api, $, $$, esc, money, cart, toast } from './common.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(max-width: 900px)');
const SIZE_DEFAULT = ['M', 'S', 'L'];
const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));
const HANGER = '<svg class="lk-hanger" viewBox="0 0 100 44" aria-hidden="true"><path d="M50 1c-5 0-7 3-7 6s3 5 7 5v7"/><path d="M50 19 8 38c-3 1.5-2 4 1 4h82c3 0 4-2.5 1-4Z"/></svg>';

export async function initLookbook() {
  const root = $('#lookbook');
  if (!root) return;
  let looks = [];
  try { ({ looks } = await api('/looks')); } catch { return; }
  if (!looks?.length) return;
  root.hidden = false;
  const head = $('#lookbook-head'); if (head) head.hidden = false;

  const stage = $('#lk-stage'), models = $('#lk-models'), items = $('#lk-items'), cursor = $('#lk-cursor');
  const bagPos = $('#tt-bag-pos'), bag = $('#tt-bag'), bagItems = $('#tt-bag-items'), bagCount = $('#tt-bag-count'), plus = $('#tt-bag-plus');
  const chosen = new Map(); // productId -> size
  const n = looks.length;
  let cur = 0, busy = false, onRail = [];

  const off = (p) => Math.round((1 - p.price / p.comparePrice) * 100);
  const photo = (p) => {
    const c = p.colors?.[0]?.name;
    return (c && p.images.find((im) => im.color === c)) || p.images.find((im) => !im.color) || p.images[0] || {};
  };
  const sizeFor = (p) => chosen.get(p.id) ?? (p.sizes.length ? (SIZE_DEFAULT.find((s) => p.sizes.includes(s)) || p.sizes[0]) : 'Free size');
  const pad = (k) => String(k).padStart(2, '0');

  /* ---------- Stage: current look in front, neighbours smaller at the sides ---------- */
  models.innerHTML = looks.map((l, i) => `<div class="lk-model${l.image?.cutout ? '' : ' framed'}" data-i="${i}">
      <span class="lk-shadow"></span>${l.image ? `<img src="${esc(l.image.src)}" alt="${esc(l.title || `Sale look ${i + 1}`)}" ${i < 2 || i === n - 1 ? '' : 'loading="lazy"'} decoding="async" draggable="false">` : ''}
    </div>`).join('');
  const modelEls = $$('.lk-model', models);
  function place() {
    modelEls.forEach((el, i) => {
      const d = (i - cur + n) % n;
      let pos = 'hidden-r';
      if (d === 0) pos = 'cur';
      else if (d === 1) pos = 'next';
      else if (d === n - 1 && n > 2) pos = 'prev';
      else if (d > n / 2) pos = 'hidden-l';
      el.className = el.className.replace(/\s?pos-\S+/g, '') + ` pos-${pos}`;
      el.setAttribute('aria-hidden', String(d !== 0));
    });
  }

  function renderPanel() {
    const l = looks[cur];
    // The rail hangs what the three women on the stage are wearing right now (each look's first item),
    // in stage order: left, front, right.
    const idx = n >= 3 ? [cur - 1, cur, cur + 1] : n === 2 ? [cur, cur + 1] : [cur];
    const seen = new Set();
    const shown = idx.map((i) => looks[(i + n) % n].products[0]).filter((p) => p && !seen.has(p.id) && seen.add(p.id));
    onRail = shown;
    const now = shown.reduce((a, p) => a + p.price, 0), was = shown.reduce((a, p) => a + p.comparePrice, 0);
    $('#lk-count').textContent = `${pad(cur + 1)} / ${pad(n)}`;
    $('#lk-stage-badge').textContent = `Sale · up to −${Math.max(...shown.map(off))}%`;
    $('#lk-total').innerHTML = `<s>${money(was)}</s> <b>${money(now)}</b>`;
    $('#lk-complete').hidden = shown.length < 2;
    items.classList.toggle('single', shown.length === 1);
    items.innerHTML = shown.map((p) => {
      const im = photo(p), size = sizeFor(p);
      const g = p.cutout ? `<span class="lk-fab"><img src="${esc(p.cutout.src)}" alt="${esc(p.name)}" decoding="async" draggable="false"></span>` : `<img src="${esc(im.thumb || im.src || '')}" alt="${esc(p.name)}" loading="lazy" decoding="async" draggable="false">`;
      return `<article class="lk-item" data-id="${p.id}">
        <div class="lk-hang">${HANGER}<a class="lk-garment${p.cutout ? '' : ' photo'}" href="/product/${encodeURIComponent(p.slug)}">${g}</a><span class="lk-badge">−${off(p)}%</span></div>
        <a class="lk-name" href="/product/${encodeURIComponent(p.slug)}">${esc(p.name)}</a>
        <div class="lk-price"><b>${money(p.price)}</b><s>${money(p.comparePrice)}</s></div>
        <div class="lk-save">Sale · you save ${money(p.comparePrice - p.price)}</div>
        ${p.sizes.length ? `<div class="lk-sizes" role="radiogroup" aria-label="Size for ${esc(p.name)}">${p.sizes.map((s) => `<button type="button" role="radio" aria-checked="${s === size}" class="${s === size ? 'on' : ''}" data-size="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
        <button class="lk-add" type="button" data-add>Add</button>
      </article>`;
    }).join('');
    // CSP blocks inline style attributes, so per-item values go through the CSSOM.
    $$('.lk-item', items).forEach((el, k) => el.style.setProperty('--k', k));
    // The cut-out doubles as a mask for the fabric shading layer (see .lk-garment::after).
    $$('.lk-garment:not(.photo) img', items).forEach((im) => { im.closest('.lk-garment').style.setProperty('--src', `url("${im.getAttribute('src')}")`); fitHang(im); });
  }

  /* ---------- Hang each cut-out properly: hanger sized to its shoulders, centred on the neck, shoulders level ---------- */
  const shapes = new Map(); // src -> measured shape (natural px)
  function measure(img) {
    const k = Math.min(1, 200 / img.naturalWidth), w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
    const a = g.getImageData(0, 0, w, h).data, on = (x, y) => a[(y * w + x) * 4 + 3] > 128;
    let top = -1;
    for (let y = 0; y < h && top < 0; y++) { let n = 0; for (let x = 0; x < w; x++) if (on(x, y)) n++; if (n >= Math.max(2, w * 0.03)) top = y; }
    if (top < 0) return null;
    const row = Math.min(h - 1, top + Math.round(h * 0.07));
    let L = -1, R = -1;
    for (let x = 0; x < w; x++) if (on(x, row)) { if (L < 0) L = x; R = x; }
    if (R - L < w * 0.15) return null;
    // Gravity: a hung garment turns until its centre of mass sits straight under the hook.
    let sx = 0, sy = 0, n = 0;
    for (let y = top; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) { sx += x; sy += y; n++; }
    const span = R - L, px = (L + R) / 2;
    let tilt = n ? Math.atan2(sx / n - px, sy / n - top) * 180 / Math.PI : 0;
    tilt = Math.max(-12, Math.min(12, tilt));
    return { cx: px / k, top: top / k, sw: span / k, tilt };
  }
  const hangerSvg = (W) => `<path d="M${W / 2} 1c-5 0-7 3-7 6s3 5 7 5v7"/><path d="M${W / 2} 19 8 38c-3 1.5-2 4 1 4h${W - 18}c3 0 4-2.5 1-4Z"/>`;
  function placeHang(img) {
    const hang = img.closest('.lk-hang'), shape = shapes.get(img.getAttribute('src'));
    if (!hang || !shape) return;
    const HW = hang.clientWidth, HH = hang.clientHeight;
    if (!HW || !HH) return;
    const s = Math.min((HH - 24) / img.naturalHeight, (HW * 0.96) / img.naturalWidth);
    const W = Math.round(Math.max(56, Math.min(HW * 0.95, shape.sw * s * 1.05)));
    const svg = $('.lk-hanger', hang);
    svg.setAttribute('viewBox', `0 0 ${W} 44`); svg.innerHTML = hangerSvg(W);
    const set = (k, v) => hang.style.setProperty(k, v);
    set('--hw', `${W}px`); set('--hl', `${(HW - W) / 2}px`);
    set('--gw', `${img.naturalWidth * s}px`); set('--gh', `${img.naturalHeight * s}px`);
    set('--gl', `${HW / 2 - shape.cx * s}px`); set('--gt', `${18 - shape.top * s}px`);
    set('--ox', `${shape.cx * s}px`); set('--oy', `${shape.top * s}px`); set('--rot', `${shape.tilt}deg`);
    hang.classList.add('fit');
  }
  function fitHang(img) {
    const go = () => { const src = img.getAttribute('src'); if (!shapes.has(src)) { try { shapes.set(src, measure(img)); } catch { shapes.set(src, null); } } placeHang(img); };
    if (img.complete && img.naturalWidth) go(); else img.addEventListener('load', go, { once: true });
  }
  new ResizeObserver(() => $$('.lk-garment:not(.photo) img', items).forEach(placeHang)).observe(items);

  function go(to) {
    if (n < 2 || busy) return;
    const next = (to + n) % n;
    if (next === cur) return;
    cur = next;
    place();
    items.classList.add('swap');
    setTimeout(() => { renderPanel(); items.classList.remove('swap'); }, reduce ? 0 : 220);
  }

  /* ---------- Bag ---------- */
  let hideTimer;
  function showBag() {
    clearTimeout(hideTimer);
    const home = phone.matches ? document.body : stage;
    if (bagPos.parentNode !== home) home.append(bagPos);
    bagPos.classList.toggle('floating', phone.matches);
    bagCount.textContent = cart.count();
    if (bag.hidden) { bag.hidden = false; void bag.offsetWidth; bag.classList.add('show'); }
  }
  function hideBag(clear) {
    bag.classList.remove('show');
    setTimeout(() => { if (!bag.classList.contains('show')) { bag.hidden = true; if (clear) { bagItems.textContent = ''; bag.classList.remove('full'); } } }, 450);
  }
  const afterAdd = () => { if (phone.matches) { clearTimeout(hideTimer); hideTimer = setTimeout(() => hideBag(false), 3500); } };
  bag.addEventListener('click', () => document.dispatchEvent(new Event('cart:open')));
  document.addEventListener('cart:change', () => {
    bagCount.textContent = cart.count();
    if (!cart.count() && !bag.hidden) hideBag(true);
  });

  // Garment flies from the rail, hovers over the bag, then drops in and peeks out of the top.
  async function drop(src, from) {
    const a = from.getBoundingClientRect(), b = bagPos.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const w = b.width * 0.7, s = w / a.width, h = a.height * s;
    const openY = b.top + b.height * 0.27; // the bag's opening
    const cx = b.left + b.width * 0.46, hoverTop = openY - h * 0.92;
    const ghost = from.cloneNode();
    ghost.className = 'lk-ghost';
    Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
    document.body.append(ghost);
    const dx = cx - (a.left + a.width / 2), dy = hoverTop + h / 2 - (a.top + a.height / 2);
    const lift = Math.min(-40, Math.min(0, dy) - 80);
    await ghost.animate([
      { transform: 'translate(0,0) scale(1) rotate(0)' },
      { transform: 'translate(0,-14px) scale(1.02) rotate(0)', offset: 0.12 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 + lift}px) scale(${(1 + s) / 2}) rotate(${dx > 0 ? -6 : 6}deg)`, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(0)` },
    ], { duration: 820, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' }).finished.catch(() => {});
    // Hand over to an element inside the bag (between its back and front) so the front panel covers it.
    const box = bagItems.getBoundingClientRect();
    const g = document.createElement('img');
    g.src = src; g.alt = ''; g.className = 'tt-bag-garment';
    Object.assign(g.style, { left: `${cx - w / 2 - box.left}px`, top: `${hoverTop - box.top}px`, width: `${w}px` });
    bagItems.append(g);
    ghost.remove();
    while (bagItems.children.length > 3) bagItems.firstElementChild.remove();
    // It does not land standing up: it tips over, slumps and sinks in, so only a fold of fabric
    // shows above the rim (a little more for each piece already in the bag, as the pile grows).
    const pile = bagItems.children.length - 1;
    const tilt = [-26, 18, -12, 24, -20, 10][(bagItems.children.length + ((Math.random() * 6) | 0)) % 6] + (Math.random() * 6 - 3);
    const t = (Math.abs(tilt) * Math.PI) / 180;
    const tallNow = w * Math.sin(t) + h * Math.cos(t); // height of the tipped garment
    const peek = b.height * (0.15 + 0.04 * Math.min(pile, 2));
    const sy = (openY - peek + tallNow / 2) - (hoverTop + h / 2);
    const sx = b.width * (0.06 + (Math.random() * 2 - 1) * 0.05); // land in the middle of the opening
    const end = `translate(${sx}px, ${sy}px) rotate(${tilt}deg)`;
    await g.animate([
      { transform: 'translate(0,0) rotate(0)' },
      { transform: `translate(${sx * 0.6}px, ${sy * 0.78}px) rotate(${tilt * 0.45}deg)`, offset: 0.5 },
      { transform: `translate(${sx}px, ${sy + 7}px) rotate(${tilt * 1.06}deg) scale(1.02, .94)`, offset: 0.78 },
      { transform: end },
    ], { duration: 640, easing: 'cubic-bezier(.45,0,.3,1)', fill: 'forwards' }).finished.catch(() => {});
    g.style.transform = end;
  }

  async function addOne(p, card) {
    const im = photo(p);
    cart.add({
      productId: p.id, slug: p.slug, name: p.name, price: p.price, image: im.thumb || im.src || '',
      size: sizeFor(p), color: p.colors?.[0]?.name || undefined, qty: 1, custom: null,
    });
    const wasHidden = bag.hidden;
    showBag();
    if (!reduce) {
      if (wasHidden) await wait(320);
      const hang = $('.lk-hang', card), img = $('.lk-garment img', card);
      hang.classList.add('lifted');
      await drop(p.cutout?.src || img.currentSrc || img.src, img);
      setTimeout(() => hang.classList.remove('lifted'), 700);
    }
    bag.classList.remove('bump'); void bag.offsetWidth; bag.classList.add('bump', 'full'); // with something inside, the rope handles flop over
    plus.classList.remove('go'); void plus.offsetWidth; plus.classList.add('go');
    bagCount.textContent = cart.count();
  }

  async function addFrom(cards) {
    if (busy) return;
    busy = true;
    const btns = cards.map((c) => $('[data-add]', c));
    btns.forEach((b) => { b.classList.add('adding'); b.textContent = 'Adding'; });
    $('#lk-complete').disabled = true;
    try {
      for (const [k, c] of cards.entries()) {
        if (k) await wait(140);
        await addOne(onRail.find((x) => x.id === +c.dataset.id), c);
        btns[k].classList.replace('adding', 'added'); btns[k].textContent = 'Added ✓';
      }
      toast(cards.length > 1 ? `${cards.length} sale pieces added to your bag` : 'Added to your bag');
    } finally {
      busy = false; $('#lk-complete').disabled = false; afterAdd();
      setTimeout(() => btns.forEach((b) => { if (b.isConnected) { b.classList.remove('added', 'adding'); b.textContent = 'Add'; } }), 1800);
    }
  }

  /* ---------- Events ---------- */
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
  $('#lk-prev').hidden = $('#lk-next').hidden = n < 2;

  // Side models: a red "View" cursor follows the pointer; clicking brings that look forward.
  const sideAt = (t) => t.closest?.('.lk-model.pos-prev img, .lk-model.pos-next img');
  stage.addEventListener('pointermove', (e) => {
    const side = e.pointerType === 'mouse' && sideAt(e.target);
    cursor.classList.toggle('on', !!side);
    if (side) { const r = stage.getBoundingClientRect(); cursor.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`; }
  });
  stage.addEventListener('pointerleave', () => cursor.classList.remove('on'));
  models.addEventListener('click', (e) => { const side = sideAt(e.target); if (side) { cursor.classList.remove('on'); go(+side.closest('.lk-model').dataset.i); } });
  root.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea')) return;
    if (e.key === 'ArrowLeft') go(cur - 1); else if (e.key === 'ArrowRight') go(cur + 1);
  });
  let sx = null, sy = 0;
  stage.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (sx === null) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) go(cur + (dx < 0 ? 1 : -1));
  }, { passive: true });

  place();
  renderPanel();

  /* ---------- Scroll story: the look pins while scrolling turns 3 looks, then the page carries on ----------
     Desktop pins the whole block; phones pin just the model stage (the panel follows after). */
  const steps = Math.min(3, n - 1);
  if (steps > 0 && !reduce) {
    const wrap = root.querySelector('.wrap');
    const box = document.createElement('div'), roomEl = document.createElement('div');
    box.className = 'lk-stage-box'; roomEl.className = 'lk-pin-room'; roomEl.setAttribute('aria-hidden', 'true');
    stage.before(box); box.append(stage, roomEl);
    const desk = matchMedia('(min-width: 901px)');
    let mode = '', extra = 0, last = 0, ticking = false, lw = 0, lh = 0;
    const header = () => document.querySelector('header.site-header')?.offsetHeight || 0;
    const layout = (force) => {
      // Phones fire resize when the address bar slides; ignore small height-only changes.
      if (!force && innerWidth === lw && Math.abs(innerHeight - lh) < 140) return;
      lw = innerWidth; lh = innerHeight;
      root.classList.remove('pin', 'pin-m'); mode = '';
      const hh = header(), room = innerHeight - hh;
      if (desk.matches && wrap.offsetHeight <= room - 16) {
        mode = 'pin';
        root.style.setProperty('--pin-top', `${Math.round(hh + Math.max(8, (room - wrap.offsetHeight) / 2))}px`);
      } else if (!desk.matches && stage.offsetHeight <= room - 8) {
        mode = 'pin-m';
        root.style.setProperty('--pin-top', `${hh}px`);
      }
      if (!mode) return;
      extra = Math.round(innerHeight * (mode === 'pin' ? 0.55 : 0.45) * steps);
      root.style.setProperty('--pin-extra', `${extra}px`);
      root.classList.add(mode);
      update();
    };
    const update = () => {
      ticking = false;
      if (!mode) return;
      // How far the pinned element has travelled through the extra scroll room (0 → 1).
      const travelled = mode === 'pin'
        ? wrap.getBoundingClientRect().top - root.getBoundingClientRect().top - (parseFloat(getComputedStyle(root).paddingTop) || 0)
        : stage.getBoundingClientRect().top - box.getBoundingClientRect().top;
      const p = Math.min(1, Math.max(0, travelled / extra));
      const k = Math.min(steps, Math.floor(p * steps + 0.25));
      if (k !== last) { const d = k - last; last = k; go(cur + d); }
    };
    addEventListener('scroll', () => { if (mode && !ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    addEventListener('resize', () => layout(false), { passive: true });
    desk.addEventListener('change', () => layout(true));
    layout(true);
  }
}
