// The list toolbar shared by the shop and gift packs pages: Filter panel (side panel / phone drawer),
// products per row, the animated Sort by menu, and the motion when the list changes.
import { $, esc } from './common.js';

export const reduce = matchMedia('(prefers-reduced-motion: reduce)');
export const phone = matchMedia('(max-width: 720px)');
export const EASE = 'cubic-bezier(.22,.61,.36,1)';
const LEAVE_MS = 420;
const onScreen = (r) => r.bottom > -200 && r.top < innerHeight + 200;

/* ---------- motion ----------
   A new list: the old cards fade to white, then the new ones rise in one after another.
   Per-row change or opening the panel: every card glides to its new place (FLIP). */
export function motion(grid) {
  let leftAt = 0;
  const enter = (cards) => {
    if (reduce.matches) return;
    let i = 0;
    for (const c of cards) {
      if (!onScreen(c.getBoundingClientRect())) continue;
      c.animate([{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' }],
        { duration: 520, delay: Math.min(i++, 11) * 55, easing: EASE, fill: 'backwards' });
    }
  };
  const flip = (mutate) => {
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
  };
  const leave = () => {
    grid.style.setProperty('min-height', `${grid.offsetHeight}px`);
    grid.classList.add('is-leaving');
    leftAt = performance.now();
    // Bring the toolbar back into view if the shopper had scrolled down the list.
    const top = $('.shop-bar').getBoundingClientRect().top;
    if (top < 0) scrollTo({ top: scrollY + top - 90, behavior: reduce.matches ? 'auto' : 'smooth' });
  };
  const swapIn = async (html) => {
    const wait = LEAVE_MS - (performance.now() - leftAt);
    if (wait > 0 && !reduce.matches) await new Promise((r) => setTimeout(r, wait));
    grid.innerHTML = html;
    grid.classList.remove('is-leaving');
    enter([...grid.children]);
    setTimeout(() => grid.style.removeProperty('min-height'), 650);
  };
  const fail = (html) => { grid.classList.remove('is-leaving'); grid.innerHTML = html; };
  return { enter, flip, leave, swapIn, fail };
}

/* ---------- products per row ---------- */
export function wireCols({ grid, box, key, defaults = { desk: 4, phone: 2 }, flip }) {
  const COLS = { desk: [2, 3, 4, 5], phone: [1, 2] };
  const k = () => (phone.matches ? 'phone' : 'desk');
  const saved = (kk) => { const v = Number(localStorage.getItem(`${key}-${kk}`)); return COLS[kk].includes(v) ? v : defaults[kk]; };
  const paint = () => {
    const kk = k(), n = saved(kk);
    grid.classList.remove(...[1, 2, 3, 4, 5].map((i) => `cols-${i}`));
    grid.classList.add(`cols-${n}`);
    box.innerHTML = COLS[kk].map((c) => `<button type="button" class="col-btn${c === n ? ' on' : ''}" data-cols="${c}" aria-pressed="${c === n}" aria-label="${c} per row" title="${c} per row">${'<i></i>'.repeat(c)}</button>`).join('');
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cols]');
    if (!b || b.classList.contains('on')) return;
    localStorage.setItem(`${key}-${k()}`, b.dataset.cols);
    flip(paint);
  });
  phone.addEventListener('change', paint);
  paint();
}

/* ---------- filter panel: beside the list on wide screens, a drawer on phones ---------- */
export function wirePanel({ flip, onClear }) {
  const panel = $('#filters'), scrim = $('#filters-scrim'), fbtn = $('#filter-btn');
  let closing = null;
  const open = (on) => {
    fbtn.setAttribute('aria-expanded', String(on));
    closing?.cancel(); closing = null;
    if (phone.matches) {
      if (on) {
        panel.hidden = false; scrim.hidden = false;
        document.body.classList.add('filters-open');
        $('#filters-close').focus();
      } else if (!panel.hidden) {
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
    scrim.hidden = true;
    document.body.classList.remove('filters-open');
    flip(() => { panel.hidden = !on; $('#shop-body').classList.toggle('with-filters', on); });
    if (on && !reduce.matches) panel.animate([{ opacity: 0, transform: 'translateX(-16px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
  };
  fbtn.addEventListener('click', () => open(panel.hidden));
  $('#filters-close').addEventListener('click', () => open(false));
  $('#filters-done').addEventListener('click', () => open(false));
  scrim.addEventListener('click', () => open(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden && phone.matches) open(false); });
  phone.addEventListener('change', () => { if (!panel.hidden) open(true); });
  $('#filters-clear').addEventListener('click', onClear);
  return { panel, open };
}

/* ---------- filter pieces ---------- */
export const filterOpt = (name, value, label, count, checked) => `<label class="f-opt${count ? '' : ' none'}"><input type="checkbox" name="${name}" value="${esc(value)}" ${checked ? 'checked' : ''}><span class="f-dot" aria-hidden="true"></span><span class="f-label">${esc(label)}</span><span class="f-count">(${count})</span></label>`;

/** Price slider + From/To. lo/hi are whole rupees; min/max are the chosen values or null. */
export const priceSection = (lo, hi, min, max) => `<section class="f-sec"><h3>Price</h3>
  <div class="f-range" id="f-range">
    <div class="f-track"><div class="f-fill" id="f-fill"></div></div>
    <input type="range" id="f-lo" min="${lo}" max="${hi}" step="100" value="${Math.min(Math.max(min ?? lo, lo), hi)}" aria-label="Lowest price">
    <input type="range" id="f-hi" min="${lo}" max="${hi}" step="100" value="${Math.min(Math.max(max ?? hi, lo), hi)}" aria-label="Highest price">
  </div>
  <div class="f-prices">
    <label><span>From</span><span class="f-money"><b>Rs</b><input type="number" inputmode="numeric" id="f-min" min="0" step="100" value="${min ?? ''}" placeholder="${lo}"></span></label>
    <label><span>To</span><span class="f-money"><b>Rs</b><input type="number" inputmode="numeric" id="f-max" min="0" step="100" value="${max ?? ''}" placeholder="${hi}"></span></label>
  </div>
</section>`;
export function paintFill() {
  const a = $('#f-lo'), b = $('#f-hi');
  if (!a) return;
  const lo = +a.min, hi = +a.max, span = hi - lo || 1;
  $('#f-fill').style.setProperty('left', `${((Math.min(+a.value, +b.value) - lo) / span) * 100}%`);
  $('#f-fill').style.setProperty('right', `${100 - ((Math.max(+a.value, +b.value) - lo) / span) * 100}%`);
}
export const wholeRupees = (v) => { const n = Number.parseInt(v ?? '', 10); return Number.isInteger(n) && n >= 0 ? n : null; };
/** Rounded slider range from prices in cents. */
export function priceBounds(minCents, maxCents) {
  const lo = Math.floor(Math.round((minCents || 0) / 100) / 100) * 100;
  const hi = Math.ceil(Math.round((maxCents || 0) / 100) / 100) * 100;
  return { lo, hi: Math.max(hi, lo + 100) };
}
/** Read the price inputs after a change. Returns {min, max} in whole rupees, null = no limit. */
export function readPrice(target, { lo, hi }) {
  if (target.id === 'f-lo' || target.id === 'f-hi') {
    const a = +$('#f-lo').value, b = +$('#f-hi').value;
    const mn = Math.min(a, b), mx = Math.max(a, b);
    const out = { min: mn > lo ? mn : null, max: mx < hi ? mx : null };
    $('#f-min').value = out.min ?? ''; $('#f-max').value = out.max ?? '';
    return out;
  }
  let mn = wholeRupees($('#f-min').value), mx = wholeRupees($('#f-max').value);
  if (mn != null && mx != null && mn > mx) [mn, mx] = [mx, mn];
  return { min: mn, max: mx };
}
/** Live slider feedback while dragging. */
export function trackPrice(panel) {
  panel.addEventListener('input', (e) => {
    if (e.target.id !== 'f-lo' && e.target.id !== 'f-hi') return;
    const a = +$('#f-lo').value, b = +$('#f-hi').value;
    $('#f-min').value = Math.min(a, b); $('#f-max').value = Math.max(a, b);
    paintFill();
  });
}
/** Chips for the filters in use, plus Clear all; and the count badge on the Filter button. */
export function paintChips(chips) {
  const n = chips.length;
  $('#filter-n').hidden = !n; $('#filter-n').textContent = n;
  $('#active-filters').hidden = !n;
  $('#active-filters').innerHTML = chips.map(([k, l]) => `<button type="button" class="af-chip" data-remove="${esc(k)}" aria-label="Remove ${esc(l)}">${esc(l)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`).join('')
    + (n ? '<button type="button" class="link-btn" data-clear-all>Clear all</button>' : '');
}
export const priceChip = (min, max) => (min != null || max != null ? [['price', `Rs ${min ?? 0} – ${max != null ? 'Rs ' + max : 'any'}`]] : []);

/* ---------- Sort by: slides down slowly, closes smoothly; keyboard and screen reader friendly ---------- */
export function wireSort({ value, onPick }) {
  const dd = $('#sort-dd'), sbtn = $('#sort-btn'), menu = $('#sort-menu');
  const opts = [...menu.querySelectorAll('[role=option]')];
  opts.forEach((o, i) => { o.id = `sort-opt-${i}`; o.style.setProperty('--i', i); });
  let active = 0, cur = value;
  const paint = () => {
    opts.forEach((o) => o.setAttribute('aria-selected', String(o.dataset.v === cur)));
    $('#sort-cur').textContent = cur ? opts.find((o) => o.dataset.v === cur)?.textContent || 'Sort by' : 'Sort by';
  };
  const setActive = (i) => {
    active = (i + opts.length) % opts.length;
    opts.forEach((o, k) => o.classList.toggle('act', k === active));
    menu.setAttribute('aria-activedescendant', opts[active].id);
  };
  const open = (on) => {
    if (on === dd.classList.contains('open')) return;
    dd.classList.toggle('open', on);
    sbtn.setAttribute('aria-expanded', String(on));
    if (on) { setActive(Math.max(0, opts.findIndex((o) => o.dataset.v === cur))); menu.focus({ preventScroll: true }); }
  };
  const pick = (i) => {
    const v = opts[i].dataset.v;
    open(false);
    sbtn.focus({ preventScroll: true });
    if (v === cur) return;
    cur = v; paint();
    // Let the menu fold away first, then swap the list.
    setTimeout(() => onPick(v), reduce.matches ? 0 : 180);
  };
  sbtn.addEventListener('click', () => open(!dd.classList.contains('open')));
  sbtn.addEventListener('keydown', (e) => { if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); open(true); } });
  menu.addEventListener('click', (e) => { const o = e.target.closest('[role=option]'); if (o) pick(opts.indexOf(o)); });
  menu.addEventListener('mousemove', (e) => { const o = e.target.closest('[role=option]'); if (o && opts.indexOf(o) !== active) setActive(opts.indexOf(o)); });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(opts.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(active); }
    else if (e.key === 'Escape') { e.preventDefault(); open(false); sbtn.focus(); }
    else if (e.key === 'Tab') open(false);
  });
  document.addEventListener('pointerdown', (e) => { if (!dd.contains(e.target)) open(false); });
  paint();
}
