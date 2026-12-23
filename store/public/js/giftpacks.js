import { ready, api, $, $$, esc, money, cart, toast, priceHtml, bnplLine } from './common.js';
import { dropIntoBag } from './bag.js';
import { motion, wireCols, wirePanel, wireSort, filterOpt, priceSection, paintFill, wholeRupees, priceBounds, readPrice, trackPrice, paintChips, priceChip } from './listbar.js';

// Gift packs. /gift-packs.html lists the packs (each shows the photo made for the whole pack);
// /gift-packs/<slug> opens one: its photo first, then every piece inside with its own photos.
// The customer picks a size (and colour) for each piece of clothing; the pack has one price.
const cfg = await ready;
const root = $('#gp-root');
const slug = decodeURIComponent((location.pathname.match(/^\/gift-packs\/([^/]+)\/?$/) || [])[1] || '');

const GIFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8S10.5 3.5 8 4.5 9 8 12 8Zm0 0s1.5-4.5 4-3.5S15 8 12 8Z"/></svg>';
const ARROW = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d === 'prev' ? 'm15 5-7 7 7 7' : 'm9 5 7 7-7 7'}"/></svg>`;

if (slug) showPack(slug); else showList();

/* ---------- List ---------- */
// Same toolbar as the shop: Filter panel, packs per row, Sort by. Packs are few, so filtering is done here.
async function showList() {
  const list = $('#gp-list');
  list.innerHTML = Array.from({ length: 3 }, () => '<div class="gp-card"><div class="gp-ph skeleton"></div><div class="skeleton skel-line"></div></div>').join('');
  let packs = [], page = null;
  try { ({ packs, page } = await api('/gift-packs')); } catch { /* shown as empty */ }
  if (page?.title) $('#gp-title').textContent = page.title;
  if (!packs.length) {
    $('.shop-bar').remove();
    $('#shop-body').outerHTML = `<div class="empty gp-empty">${GIFT}<p>New gift packs are on the way.</p><a class="btn outline" href="/shop.html">Shop all clothes</a></div>`;
    return;
  }
  packs.forEach((k, i) => { k.order = i; });

  const params = new URLSearchParams(location.search);
  const SORTS = ['', 'newest', 'price-asc', 'price-desc', 'saving', 'name'];
  const counts = [...new Set(packs.map((k) => k.count))].sort((x, y) => x - y);
  const st = {
    sort: SORTS.includes(params.get('sort')) ? params.get('sort') : '',
    items: (params.get('items') || '').split(',').map(Number).filter((n) => counts.includes(n)),
    sale: params.get('sale') === '1',
    min: wholeRupees(params.get('min')), max: wholeRupees(params.get('max')),
  };
  const bounds = priceBounds(Math.min(...packs.map((k) => k.price)), Math.max(...packs.map((k) => k.price)));
  const onSale = (k) => k.comparePrice > k.price;
  const rs = (k) => k.price / 100;

  const m = motion(list);
  const card = (k) => `
    <a class="gp-card" href="/gift-packs/${encodeURIComponent(k.slug)}">
      <span class="gp-ph">${k.cover ? `<img src="${esc(k.cover.thumb || k.cover.src)}" alt="${esc(k.name)}" width="600" height="750" loading="lazy" decoding="async">` : ''}
        <span class="gp-badge">${GIFT}${k.count} item${k.count === 1 ? '' : 's'}</span></span>
      <span class="gp-card-name">${esc(k.name)}</span>
      ${priceHtml(k)}
      <span class="gp-card-cta">See what’s inside</span>
    </a>`;
  // Each group's counts use the other filters, so a number shows what ticking it would give.
  const match = (k, skip) => (skip === 'items' || !st.items.length || st.items.includes(k.count))
    && (skip === 'sale' || !st.sale || onSale(k))
    && (skip === 'price' || ((st.min == null || rs(k) >= st.min) && (st.max == null || rs(k) <= st.max)));
  const shown = () => {
    const out = packs.filter((k) => match(k));
    const by = {
      newest: (x, y) => y.id - x.id,
      'price-asc': (x, y) => x.price - y.price,
      'price-desc': (x, y) => y.price - x.price,
      saving: (x, y) => ((y.comparePrice || y.price) - y.price) - ((x.comparePrice || x.price) - x.price),
      name: (x, y) => x.name.localeCompare(y.name),
    }[st.sort];
    return out.sort((x, y) => (by ? by(x, y) : 0) || x.order - y.order);
  };
  const filterCount = () => st.items.length + (st.sale ? 1 : 0) + (st.min != null || st.max != null ? 1 : 0);

  const syncUrl = () => {
    const p = new URLSearchParams();
    if (st.sort) p.set('sort', st.sort);
    if (st.items.length) p.set('items', st.items.join(','));
    if (st.sale) p.set('sale', '1');
    if (st.min != null) p.set('min', st.min);
    if (st.max != null) p.set('max', st.max);
    const qs = p.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
  };
  const renderFilters = () => {
    const nItems = (n) => packs.filter((k) => k.count === n && match(k, 'items')).length;
    const nSale = packs.filter((k) => onSale(k) && match(k, 'sale')).length;
    $('#filters-body').innerHTML = `
      ${counts.length > 1 ? `<section class="f-sec"><h3>Items in the pack</h3>${counts.map((n) => filterOpt('items', n, `${n} item${n === 1 ? '' : 's'}`, nItems(n), st.items.includes(n))).join('')}</section>` : ''}
      ${packs.some(onSale) ? `<section class="f-sec"><h3>Offers</h3>${filterOpt('sale', '1', 'On sale', nSale, st.sale)}</section>` : ''}
      ${priceSection(bounds.lo, bounds.hi, st.min, st.max)}`;
    paintFill();
  };
  const renderChips = () => paintChips([
    ...st.items.map((n) => [`items:${n}`, `${n} item${n === 1 ? '' : 's'}`]),
    ...(st.sale ? [['sale', 'On sale']] : []),
    ...priceChip(st.min, st.max),
  ]);
  const paint = (first) => {
    const out = shown();
    $('#result-count').textContent = `${out.length} gift pack${out.length === 1 ? '' : 's'}`;
    const html = out.map(card).join('') || `<div class="empty">No gift packs match these filters. <button type="button" class="link-btn" data-clear-all>Clear filters</button></div>`;
    if (first) { list.innerHTML = html; m.enter([...list.children]); return; }
    m.leave(); m.swapIn(html);
  };
  const apply = () => { syncUrl(); renderChips(); renderFilters(); paint(); };
  const clearAll = () => { st.items = []; st.sale = false; st.min = null; st.max = null; apply(); };

  wireCols({ grid: list, box: $('#cols'), key: 'tt-gp-cols', defaults: { desk: 3, phone: 2 }, flip: m.flip });
  const { panel } = wirePanel({ flip: m.flip, onClear: clearAll });
  trackPrice(panel);
  panel.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'items') st.items = [...panel.querySelectorAll('input[name=items]:checked')].map((i) => Number(i.value));
    else if (t.name === 'sale') st.sale = t.checked;
    else if (['f-lo', 'f-hi', 'f-min', 'f-max'].includes(t.id)) Object.assign(st, readPrice(t, bounds));
    else return;
    apply();
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-clear-all]')) { clearAll(); return; }
    const chip = e.target.closest('[data-remove]');
    if (!chip) return;
    const [k, v] = chip.dataset.remove.split(':');
    if (k === 'items') st.items = st.items.filter((n) => n !== Number(v));
    else if (k === 'sale') st.sale = false;
    else if (k === 'price') { st.min = null; st.max = null; }
    apply();
  });
  wireSort({ value: st.sort, onPick: (v) => { st.sort = v; syncUrl(); paint(); } });

  renderChips(); renderFilters(); paint(true);
}

/* ---------- One pack ---------- */
async function showPack(slug) {
  root.innerHTML = '<div class="gp-detail"><div class="gp-media"><div class="gp-stage skeleton"></div></div><div class="gp-info"><div class="skeleton skel-line"></div><div class="skeleton skel-line short"></div></div></div>';
  let pack, page;
  try { ({ pack, page } = await api(`/gift-packs/${encodeURIComponent(slug)}`)); }
  catch {
    root.innerHTML = `<div class="empty gp-empty">${GIFT}<p>This gift pack isn’t available right now.</p><a class="btn outline" href="/gift-packs.html">See all gift packs</a></div>`;
    return;
  }
  document.title = `${pack.name} — Gift pack — ${cfg.storeName || 'Tuutoo Clothing'}`;

  // Choices for each piece of clothing (index in pack.items → {size, color}).
  const pick = new Map();
  pack.items.forEach((it, n) => {
    if (it.type !== 'product') return;
    const p = it.product;
    pick.set(n, { size: p.sizes.length ? null : 'One size', color: p.colors.length === 1 ? p.colors[0].name : null });
  });
  const photosOf = (n) => {
    const it = pack.items[n];
    if (it.type === 'extra') return it.image ? [it.image] : [];
    const c = pick.get(n).color;
    const all = it.product.images;
    const own = c ? all.filter((im) => !im.color || im.color === c) : all;
    return own.length ? own : all;
  };
  const sets = () => [{ key: 'cover', label: pack.name, photos: pack.cover ? [pack.cover] : [] },
    ...pack.items.map((it, n) => ({ key: n, label: it.type === 'product' ? it.product.name : it.name, photos: photosOf(n) }))];

  const clothes = pack.items.filter((i) => i.type === 'product').length;
  root.innerHTML = `
    <div class="crumbs gp-crumbs"><a href="/">Home</a> / <a href="/gift-packs.html">${esc(page.title || 'Gift packs')}</a> / ${esc(pack.name)}</div>
    <div class="gp-detail">
      <div class="gp-media">
        <div class="gp-stage" id="gp-stage">
          <img id="gp-main" alt="">
          <button type="button" class="gp-nav prev" id="gp-prev" aria-label="Previous photo">${ARROW('prev')}</button>
          <button type="button" class="gp-nav next" id="gp-next" aria-label="Next photo">${ARROW('next')}</button>
          <div class="gp-caption"><span id="gp-cap"></span><span id="gp-count"></span></div>
        </div>
        <div class="gp-rail" id="gp-rail" role="tablist" aria-label="Pack photos"></div>
      </div>
      <div class="gp-info">
        <p class="eyebrow gp-eyebrow">${GIFT}Gift pack · ${pack.items.length} item${pack.items.length === 1 ? '' : 's'}</p>
        <h1>${esc(pack.name)}</h1>
        ${priceHtml(pack)}
        ${bnplLine(pack.price, cfg)}
        ${page.onePrice ? `<p class="gp-oneprice">${esc(page.onePrice)}</p>` : ''}
        ${pack.description ? `<div class="gp-desc">${esc(pack.description).replace(/\n/g, '<br>')}</div>` : ''}
        <h2 class="gp-inside">What’s inside</h2>
        <ol class="gp-items" id="gp-items">
          ${pack.items.map((it, n) => it.type === 'product' ? `
          <li class="gp-item" data-n="${n}">
            <button type="button" class="gp-item-ph" data-show="${n}" aria-label="See photos of ${esc(it.product.name)}"><img alt="" loading="lazy" decoding="async"></button>
            <div class="gp-item-body">
              <div class="gp-item-head"><b>${esc(it.product.name)}</b><button type="button" class="link-btn gp-see" data-show="${n}">Photos</button></div>
              ${it.product.colors.length > 1 ? `<div class="gp-opt">Colour: <b data-color-name>Choose</b></div>
              <div class="gp-colors">${it.product.colors.map((c) => `<button type="button" class="gp-swatch" data-color="${esc(c.name)}" aria-pressed="false" title="${esc(c.name)}">${c.thumb ? `<img src="${esc(c.thumb)}" alt="">` : ''}<span>${esc(c.name)}</span></button>`).join('')}</div>` : ''}
              ${it.product.sizes.length ? `<div class="gp-opt">Size: <b data-size-name>Choose</b></div>
              <div class="sizes gp-sizes">${it.product.sizes.map((s) => `<button type="button" class="size-btn" data-size="${esc(s)}" aria-pressed="false">${esc(s)}</button>`).join('')}</div>` : '<div class="gp-opt">One size</div>'}
            </div>
          </li>` : `
          <li class="gp-item gp-extra" data-n="${n}">
            <button type="button" class="gp-item-ph" data-show="${n}" aria-label="See photo of ${esc(it.name)}">${it.image ? `<img src="${esc(it.image.thumb || it.image.src)}" alt="" loading="lazy" decoding="async">` : ''}</button>
            <div class="gp-item-body"><div class="gp-item-head"><b>${esc(it.name)}</b></div><span class="gp-included">✓ Included</span></div>
          </li>`).join('')}
        </ol>
        <p class="gp-progress" id="gp-progress" aria-live="polite"></p>
        <p class="notice error" id="gp-error" hidden></p>
        <div class="gp-actions">
          <button type="button" class="btn block" id="gp-add">Add gift pack to bag</button>
          <button type="button" class="btn outline block" id="gp-buy">Buy now</button>
        </div>
        ${page.points.length ? `<ul class="gp-points">${page.points.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      </div>
    </div>`;

  /* Photo viewer: the pack's own photo first; choosing an item shows that item's photos. */
  let set = 'cover', index = 0;
  const main = $('#gp-main'), stage = $('#gp-stage');
  const current = () => sets().find((s) => s.key === set) || sets()[0];
  function renderRail() {
    $('#gp-rail').innerHTML = sets().map((s) => {
      const im = s.photos[0];
      return `<button type="button" class="gp-thumb${s.key === set ? ' on' : ''}" role="tab" aria-selected="${s.key === set}" data-set="${s.key}" title="${esc(s.label)}">
        ${im ? `<img src="${esc(im.thumb || im.src)}" alt="" loading="lazy" decoding="async">` : ''}<span>${s.key === 'cover' ? 'The pack' : esc(s.label)}</span></button>`;
    }).join('');
    $$('#gp-rail [data-set]').forEach((b) => b.addEventListener('click', () => show(b.dataset.set === 'cover' ? 'cover' : +b.dataset.set)));
  }
  function draw() {
    const s = current(), ph = s.photos;
    index = (index + ph.length) % Math.max(1, ph.length);
    const im = ph[index];
    main.src = im ? im.src : '';
    main.alt = s.key === 'cover' ? pack.name : s.label;
    $('#gp-cap').textContent = s.key === 'cover' ? 'The whole pack' : s.label;
    $('#gp-count').textContent = ph.length > 1 ? `${index + 1} / ${ph.length}` : '';
    $('#gp-prev').hidden = $('#gp-next').hidden = ph.length < 2;
    $$('#gp-rail [data-set]').forEach((b) => { const on = String(set) === b.dataset.set; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    $$('#gp-items .gp-item').forEach((li) => li.classList.toggle('viewing', String(set) === li.dataset.n));
  }
  function show(key, scroll = false) {
    set = key; index = 0; draw();
    if (scroll && matchMedia('(max-width: 900px)').matches) stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  $('#gp-prev').addEventListener('click', () => { index--; draw(); });
  $('#gp-next').addEventListener('click', () => { index++; draw(); });
  let touchX = null;
  stage.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (touchX == null) return;
    const dx = e.changedTouches[0].clientX - touchX; touchX = null;
    if (Math.abs(dx) > 40 && current().photos.length > 1) { index += dx < 0 ? 1 : -1; draw(); }
  });
  $$('[data-show]').forEach((b) => b.addEventListener('click', () => show(+b.dataset.show, true)));

  /* Choices */
  function refreshItem(n) {
    const li = $(`#gp-items [data-n="${n}"]`), c = pick.get(n);
    if (!li) return;
    if (c) {
      $$('.size-btn', li).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.size === c.size)));
      $$('.gp-swatch', li).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === c.color)));
      const sn = $('[data-size-name]', li); if (sn) sn.textContent = c.size || 'Choose';
      const cn = $('[data-color-name]', li); if (cn) cn.textContent = c.color || 'Choose';
      li.classList.toggle('done', !!(c.size && (pack.items[n].product.colors.length < 2 || c.color)));
    }
    const ph = photosOf(n)[0];
    const img = $('.gp-item-ph img', li);
    if (ph && img && img.getAttribute('src') !== (ph.thumb || ph.src)) img.src = ph.thumb || ph.src;
  }
  const missing = () => [...pick.entries()].filter(([n, c]) => !c.size || (pack.items[n].product.colors.length > 1 && !c.color)).map(([n]) => n);
  function progress() {
    const left = missing().length, done = clothes - left;
    $('#gp-progress').innerHTML = left ? `Choose sizes: <b>${done} of ${clothes}</b> done` : '<b>All set</b> — ready to add to your bag';
    $('#gp-progress').classList.toggle('ok', !left);
  }
  $$('#gp-items .gp-item').forEach((li) => {
    const n = +li.dataset.n;
    $$('.size-btn', li).forEach((b) => b.addEventListener('click', () => { pick.get(n).size = b.dataset.size; $('#gp-error').hidden = true; refreshItem(n); progress(); }));
    $$('.gp-swatch', li).forEach((b) => b.addEventListener('click', () => { pick.get(n).color = b.dataset.color; $('#gp-error').hidden = true; refreshItem(n); progress(); if (set === n) { index = 0; draw(); } }));
    refreshItem(n);
  });
  renderRail(); draw(); progress();

  function addToBag() {
    const err = $('#gp-error'), left = missing();
    if (left.length) {
      const it = pack.items[left[0]].product;
      err.textContent = `Choose ${pick.get(left[0]).size ? 'a colour' : 'a size'} for ${it.name}.`;
      err.hidden = false;
      $(`#gp-items [data-n="${left[0]}"]`).scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    cart.add({
      packId: pack.id, slug: pack.slug, name: pack.name, price: pack.price, qty: 1,
      image: pack.cover?.thumb || pack.cover?.src || null,
      picks: [...pick.entries()].map(([n, c]) => ({ productId: pack.items[n].product.id, name: pack.items[n].product.name, size: c.size, ...(c.color ? { color: c.color } : {}) })),
      extras: pack.items.filter((i) => i.type === 'extra').map((i) => i.name),
    });
    return true;
  }
  let dropping = false;
  $('#gp-add').addEventListener('click', async () => {
    if (dropping || !addToBag()) return;
    dropping = true;
    toast('Gift pack added to your bag');
    try { await dropIntoBag({ src: pack.cover?.src || main.src, from: main }); } catch { /* animation only */ } finally { dropping = false; }
  });
  $('#gp-buy').addEventListener('click', () => { if (addToBag()) location.href = '/checkout.html'; });
}
