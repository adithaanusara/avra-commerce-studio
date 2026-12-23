import { ready, api, $, esc, productCard, skeletonCards } from './common.js';

const params = new URLSearchParams(location.search);
const num = (v) => { const n = Number.parseInt(v ?? '', 10); return Number.isInteger(n) && n >= 0 ? n : null; };
const state = {
  category: params.get('category') || '', q: params.get('q') || '', sort: params.get('sort') || '', sale: params.get('sale') === '1',
  sizes: (params.get('size') || '').split(',').filter(Boolean), stock: ['in', 'out'].includes(params.get('stock')) ? params.get('stock') : '',
  min: num(params.get('min')), max: num(params.get('max')),
  page: 1, shown: 0,
};
const SIZE_SHOW = 5;
let facets = null, moreSizes = false;

$('#grid').innerHTML = skeletonCards(8);

const cfg = await ready;
const cats = await api('/categories').catch(() => []);
const current = cats.find((c) => c.slug === state.category);
const title = state.q ? `Search: “${state.q}”` : state.sale ? 'Sale' : current ? current.name : 'Shop all';
$('#shop-title').textContent = title;
document.title = `${title} — ${cfg.storeName}`;

// Category chips start a fresh view (filters cleared); sort is kept.
const href = (patch) => {
  const p = new URLSearchParams();
  const next = { ...state, ...patch };
  if (next.category) p.set('category', next.category);
  if (next.q) p.set('q', next.q);
  if (next.sort) p.set('sort', next.sort);
  if (next.sale) p.set('sale', '1');
  return '/shop.html' + (p.toString() ? '?' + p : '');
};
// Category links for the top of the filter panel (they open a fresh view of that category).
const catLinks = () => {
  const list = [{ slug: '', name: 'All', on: !state.category && !state.sale }]
    .concat(cats.filter((c) => c.count > 0).map((c) => ({ slug: c.slug, name: c.name, count: c.count, on: c.slug === state.category })));
  return `<section class="f-sec"><h3>Category</h3>${list.map((c) => `<a class="f-opt f-cat${c.on ? ' on' : ''}" href="${href({ category: c.slug, sale: false })}"${c.on ? ' aria-current="page"' : ''}><span class="f-dot" aria-hidden="true"></span><span class="f-label">${esc(c.name)}</span>${c.count != null ? `<span class="f-count">(${c.count})</span>` : ''}</a>`).join('')}</section>`;
};

/* ---------- query string ---------- */
function query(extra = {}) {
  const q = new URLSearchParams(extra);
  if (state.category) q.set('category', state.category);
  if (state.q) q.set('q', state.q);
  if (state.sale) q.set('sale', '1');
  if (state.sizes.length) q.set('size', state.sizes.join(','));
  if (state.stock) q.set('stock', state.stock);
  if (state.min != null) q.set('min', state.min);
  if (state.max != null) q.set('max', state.max);
  return q;
}
function syncUrl() {
  const q = query();
  if (state.sort) q.set('sort', state.sort);
  history.replaceState(null, '', '/shop.html' + (q.toString() ? '?' + q : ''));
}
const filterCount = () => state.sizes.length + (state.stock ? 1 : 0) + (state.min != null || state.max != null ? 1 : 0);

/* ---------- motion ----------
   Changing the sort or a filter fades the old products down, then the new ones rise in one after another.
   Changing products-per-row or opening the filter panel slides every card to its new place (FLIP).
   Everything is skipped for shoppers who turn off animations. */
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.22,.61,.36,1)';
const LEAVE_MS = 420;
const onScreen = (r) => r.bottom > -200 && r.top < innerHeight + 200;
function enter(cards) {
  if (reduce.matches) return;
  let i = 0;
  for (const c of cards) {
    if (!onScreen(c.getBoundingClientRect())) continue;
    c.animate([{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' }],
      { duration: 520, delay: Math.min(i++, 11) * 55, easing: EASE, fill: 'backwards' });
  }
}
function flip(mutate) {
  const grid = $('#grid');
  if (reduce.matches) { mutate(); return; }
  const cards = [...grid.children];
  const before = new Map(cards.map((c) => [c, c.getBoundingClientRect()]));
  mutate();
  for (const c of cards) {
    const a = before.get(c), b = c.getBoundingClientRect();
    if (!b.width || !(onScreen(a) || onScreen(b))) continue;
    const dx = a.left - b.left, dy = a.top - b.top, s = a.width / b.width;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(s - 1) < 0.01) continue;
    c.animate([{ transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transformOrigin: '0 0', transform: 'none' }],
      { duration: 560, easing: EASE });
  }
}
let leftAt = 0;
function leave() {
  const grid = $('#grid');
  grid.style.setProperty('min-height', `${grid.offsetHeight}px`);
  grid.classList.add('is-leaving');
  leftAt = performance.now();
  // Bring the toolbar back into view if the shopper had scrolled down the list.
  const bar = $('.shop-bar');
  const top = bar.getBoundingClientRect().top;
  if (top < 0) scrollTo({ top: scrollY + top - 90, behavior: reduce.matches ? 'auto' : 'smooth' });
}
async function swapIn(html) {
  const grid = $('#grid');
  const wait = LEAVE_MS - (performance.now() - leftAt);
  if (wait > 0 && !reduce.matches) await new Promise((r) => setTimeout(r, wait));
  grid.innerHTML = html;
  grid.classList.remove('is-leaving');
  enter([...grid.children]);
  setTimeout(() => grid.style.removeProperty('min-height'), 650);
}

/* ---------- products ---------- */
let loadSeq = 0;
async function load(append = false) {
  const seq = ++loadSeq;
  const q = query({ page: state.page, limit: 24 });
  if (state.sort) q.set('sort', state.sort);
  const btn = $('#load-more');
  btn.disabled = true;
  const first = !$('#grid').querySelector('.card, .empty') ;
  if (!append && !first) leave();
  try {
    const r = await api('/products?' + q);
    if (seq !== loadSeq) return;
    const html = r.products.map((p) => productCard(p, cfg)).join('');
    if (append) {
      const n = $('#grid').children.length;
      $('#grid').insertAdjacentHTML('beforeend', html);
      enter([...$('#grid').children].slice(n));
    } else {
      await swapIn(html || `<div class="empty">No products match these filters.${filterCount() ? ' <button type="button" class="link-btn" data-clear-all>Clear filters</button>' : ' Try another category or search.'}</div>`);
      if (seq !== loadSeq) return;
    }
    state.shown = append ? state.shown + r.products.length : r.products.length;
    $('#result-count').textContent = `${r.total} product${r.total === 1 ? '' : 's'}`;
    $('#filters-done').textContent = `Show ${r.total} product${r.total === 1 ? '' : 's'}`;
    $('#shown-count').textContent = r.total ? `Showing ${state.shown} of ${r.total}` : '';
    btn.hidden = r.page >= r.pages;
  } catch (e) {
    $('#grid').classList.remove('is-leaving');
    $('#grid').innerHTML = `<p class="empty">${esc(e.message)}</p>`;
  } finally { btn.disabled = false; }
}

/* ---------- products per row ---------- */
const mq = matchMedia('(max-width: 720px)');
const COLS = { desk: [2, 3, 4, 5], phone: [1, 2] };
const colKey = () => (mq.matches ? 'phone' : 'desk');
const savedCols = (k) => { const v = Number(localStorage.getItem(`tt-cols-${k}`)); return COLS[k].includes(v) ? v : (k === 'phone' ? 2 : 4); };
function paintCols() {
  const k = colKey(), n = savedCols(k);
  const grid = $('#grid');
  grid.classList.remove(...[1, 2, 3, 4, 5].map((i) => `cols-${i}`));
  grid.classList.add(`cols-${n}`);
  $('#cols').innerHTML = COLS[k].map((c) => `<button type="button" class="col-btn${c === n ? ' on' : ''}" data-cols="${c}" aria-pressed="${c === n}" aria-label="${c} per row" title="${c} per row">${'<i></i>'.repeat(c)}</button>`).join('');
}
$('#cols').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cols]');
  if (!b) return;
  if (b.classList.contains('on')) return;
  localStorage.setItem(`tt-cols-${colKey()}`, b.dataset.cols);
  flip(paintCols);
});
mq.addEventListener('change', paintCols);
paintCols();

/* ---------- filter panel ---------- */
const rs = (cents) => Math.round(cents / 100);
function priceBounds() {
  const lo = Math.floor(rs(facets?.price.min || 0) / 100) * 100;
  const hi = Math.ceil(rs(facets?.price.max || 0) / 100) * 100;
  return { lo, hi: Math.max(hi, lo + 100) };
}
function renderFilters() {
  if (!facets) return;
  const sizes = facets.sizes;
  const shownSizes = moreSizes ? sizes : sizes.slice(0, SIZE_SHOW);
  const opt = (name, value, label, count, checked) => `<label class="f-opt${count ? '' : ' none'}"><input type="checkbox" name="${name}" value="${esc(value)}" ${checked ? 'checked' : ''}><span class="f-dot" aria-hidden="true"></span><span class="f-label">${esc(label)}</span><span class="f-count">(${count})</span></label>`;
  const { lo, hi } = priceBounds();
  const from = state.min ?? lo, to = state.max ?? hi;
  $('#filters-body').innerHTML = `
    ${catLinks()}
    ${sizes.length ? `<section class="f-sec"><h3>Size</h3>
      ${shownSizes.map((s) => opt('size', s.size, s.size, s.count, state.sizes.includes(s.size))).join('')}
      ${sizes.length > SIZE_SHOW ? `<button type="button" class="f-more" id="f-more" aria-expanded="${moreSizes}">${moreSizes ? '− Show less' : '+ Show more'}</button>` : ''}
    </section>` : ''}
    <section class="f-sec"><h3>Availability</h3>
      ${opt('stock', 'in', 'In stock', facets.stock.in, state.stock === 'in')}
      ${opt('stock', 'out', 'Out of stock', facets.stock.out, state.stock === 'out')}
    </section>
    <section class="f-sec"><h3>Price</h3>
      <div class="f-range" id="f-range">
        <div class="f-track"><div class="f-fill" id="f-fill"></div></div>
        <input type="range" id="f-lo" min="${lo}" max="${hi}" step="100" value="${Math.min(Math.max(from, lo), hi)}" aria-label="Lowest price">
        <input type="range" id="f-hi" min="${lo}" max="${hi}" step="100" value="${Math.min(Math.max(to, lo), hi)}" aria-label="Highest price">
      </div>
      <div class="f-prices">
        <label><span>From</span><span class="f-money"><b>Rs</b><input type="number" inputmode="numeric" id="f-min" min="0" step="100" value="${state.min ?? ''}" placeholder="${lo}"></span></label>
        <label><span>To</span><span class="f-money"><b>Rs</b><input type="number" inputmode="numeric" id="f-max" min="0" step="100" value="${state.max ?? ''}" placeholder="${hi}"></span></label>
      </div>
    </section>`;
  paintFill();
}
function paintFill() {
  const a = $('#f-lo'), b = $('#f-hi');
  if (!a) return;
  const lo = +a.min, hi = +a.max, span = hi - lo || 1;
  $('#f-fill').style.setProperty('left', `${((Math.min(+a.value, +b.value) - lo) / span) * 100}%`);
  $('#f-fill').style.setProperty('right', `${100 - ((Math.max(+a.value, +b.value) - lo) / span) * 100}%`);
}
function renderActive() {
  const chips = [
    ...state.sizes.map((s) => [`size:${s}`, `Size ${s}`]),
    ...(state.stock ? [['stock', state.stock === 'in' ? 'In stock' : 'Out of stock']] : []),
    ...(state.min != null || state.max != null ? [['price', `Rs ${state.min ?? 0} – ${state.max != null ? 'Rs ' + state.max : 'any'}`]] : []),
  ];
  const n = chips.length;
  $('#filter-n').hidden = !n; $('#filter-n').textContent = n;
  $('#active-filters').hidden = !n;
  $('#active-filters').innerHTML = chips.map(([k, l]) => `<button type="button" class="af-chip" data-remove="${esc(k)}" aria-label="Remove ${esc(l)}">${esc(l)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`).join('')
    + (n ? '<button type="button" class="link-btn" data-clear-all>Clear all</button>' : '');
}
async function loadFacets() {
  try { facets = await api('/products/facets?' + query()); renderFilters(); } catch { /* panel keeps the last counts */ }
}
let applyT;
function apply({ now = false } = {}) {
  clearTimeout(applyT);
  applyT = setTimeout(() => {
    state.page = 1;
    syncUrl(); renderActive(); load(); loadFacets();
  }, now ? 0 : 350);
}
function clearAll() {
  state.sizes = []; state.stock = ''; state.min = null; state.max = null;
  renderFilters(); apply({ now: true });
}

const panel = $('#filters'), scrim = $('#filters-scrim'), fbtn = $('#filter-btn');
const isDrawer = () => mq.matches;
let closing = null;
function openPanel(open) {
  fbtn.setAttribute('aria-expanded', String(open));
  closing?.cancel(); closing = null;
  if (isDrawer()) {
    if (open) {
      panel.hidden = false; scrim.hidden = false;
      document.body.classList.add('filters-open');
      $('#filters-close').focus();
    } else if (!panel.hidden) {
      // Slide the drawer back out before hiding it.
      document.body.classList.remove('filters-open');
      const done = () => { panel.hidden = true; scrim.hidden = true; closing = null; };
      if (reduce.matches) done();
      else {
        scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-out' });
        closing = panel.animate([{ transform: 'none' }, { transform: 'translateX(-100%)' }], { duration: 240, easing: 'cubic-bezier(.4,0,1,1)' });
        closing.onfinish = done;
      }
      fbtn.focus();
    }
    return;
  }
  // Wide screens: the products slide over to make room for the panel (or to fill it).
  scrim.hidden = true;
  document.body.classList.remove('filters-open');
  flip(() => { panel.hidden = !open; $('#shop-body').classList.toggle('with-filters', open); });
  if (open && !reduce.matches) panel.animate([{ opacity: 0, transform: 'translateX(-16px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
}
fbtn.addEventListener('click', () => openPanel(panel.hidden));
$('#filters-close').addEventListener('click', () => openPanel(false));
$('#filters-done').addEventListener('click', () => openPanel(false));
scrim.addEventListener('click', () => openPanel(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden && isDrawer()) openPanel(false); });
mq.addEventListener('change', () => { if (!panel.hidden) openPanel(true); });
$('#filters-clear').addEventListener('click', clearAll);

panel.addEventListener('change', (e) => {
  const t = e.target;
  if (t.name === 'size') {
    state.sizes = t.checked ? [...new Set([...state.sizes, t.value])] : state.sizes.filter((s) => s !== t.value);
    apply();
  } else if (t.name === 'stock') {
    state.stock = t.checked ? t.value : '';
    renderFilters(); apply();
  } else if (t.id === 'f-lo' || t.id === 'f-hi') {
    const a = +$('#f-lo').value, b = +$('#f-hi').value, { lo, hi } = priceBounds();
    const mn = Math.min(a, b), mx = Math.max(a, b);
    state.min = mn > lo ? mn : null; state.max = mx < hi ? mx : null;
    $('#f-min').value = state.min ?? ''; $('#f-max').value = state.max ?? '';
    apply();
  } else if (t.id === 'f-min' || t.id === 'f-max') {
    let mn = num($('#f-min').value), mx = num($('#f-max').value);
    if (mn != null && mx != null && mn > mx) [mn, mx] = [mx, mn];
    state.min = mn; state.max = mx;
    apply({ now: true });
  }
});
panel.addEventListener('input', (e) => {
  if (e.target.id !== 'f-lo' && e.target.id !== 'f-hi') return;
  const a = +$('#f-lo').value, b = +$('#f-hi').value;
  $('#f-min').value = Math.min(a, b); $('#f-max').value = Math.max(a, b);
  paintFill();
});
panel.addEventListener('click', (e) => {
  if (e.target.closest('#f-more')) { moreSizes = !moreSizes; renderFilters(); }
});
document.addEventListener('click', (e) => {
  const r = e.target.closest('[data-remove]');
  if (r) {
    const k = r.dataset.remove;
    if (k.startsWith('size:')) state.sizes = state.sizes.filter((s) => s !== k.slice(5));
    if (k === 'stock') state.stock = '';
    if (k === 'price') { state.min = null; state.max = null; }
    renderFilters(); apply({ now: true });
  }
  if (e.target.closest('[data-clear-all]')) clearAll();
});

/* ---------- sort dropdown: slides down slowly, closes smoothly, keyboard + screen reader friendly ---------- */
const dd = $('#sort-dd'), sbtn = $('#sort-btn'), menu = $('#sort-menu');
const opts = [...menu.querySelectorAll('[role=option]')];
opts.forEach((o, i) => { o.id = `sort-opt-${i}`; o.style.setProperty('--i', i); });
let active = 0;
function paintSort() {
  opts.forEach((o) => o.setAttribute('aria-selected', String(o.dataset.v === state.sort)));
  $('#sort-cur').textContent = state.sort ? opts.find((o) => o.dataset.v === state.sort)?.textContent || 'Sort by' : 'Sort by';
}
function setActive(i) {
  active = (i + opts.length) % opts.length;
  opts.forEach((o, k) => o.classList.toggle('act', k === active));
  menu.setAttribute('aria-activedescendant', opts[active].id);
}
function openSort(open) {
  if (open === dd.classList.contains('open')) return;
  dd.classList.toggle('open', open);
  sbtn.setAttribute('aria-expanded', String(open));
  if (open) { setActive(Math.max(0, opts.findIndex((o) => o.dataset.v === state.sort))); menu.focus({ preventScroll: true }); }
}
function pickSort(i) {
  const v = opts[i].dataset.v;
  openSort(false);
  sbtn.focus({ preventScroll: true });
  if (v === state.sort) return;
  state.sort = v; state.page = 1;
  paintSort(); syncUrl();
  // Let the menu fold away first, then swap the products.
  setTimeout(() => load(), reduce.matches ? 0 : 180);
}
sbtn.addEventListener('click', () => openSort(!dd.classList.contains('open')));
sbtn.addEventListener('keydown', (e) => { if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); openSort(true); } });
menu.addEventListener('click', (e) => { const o = e.target.closest('[role=option]'); if (o) pickSort(opts.indexOf(o)); });
menu.addEventListener('mousemove', (e) => { const o = e.target.closest('[role=option]'); if (o && opts.indexOf(o) !== active) setActive(opts.indexOf(o)); });
menu.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
  else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
  else if (e.key === 'End') { e.preventDefault(); setActive(opts.length - 1); }
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickSort(active); }
  else if (e.key === 'Escape') { e.preventDefault(); openSort(false); sbtn.focus(); }
  else if (e.key === 'Tab') openSort(false);
});
document.addEventListener('pointerdown', (e) => { if (!dd.contains(e.target)) openSort(false); });
paintSort();
$('#load-more').addEventListener('click', () => { state.page++; load(true); });
renderActive();
load();
loadFacets();
