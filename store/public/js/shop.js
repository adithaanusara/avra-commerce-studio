import { ready, api, $, esc, productCard, skeletonCards } from './common.js';

const params = new URLSearchParams(location.search);
const state = { category: params.get('category') || '', q: params.get('q') || '', sort: params.get('sort') || '', sale: params.get('sale') === '1', page: 1, shown: 0 };
$('#grid').innerHTML = skeletonCards(8);
$('#sort').value = state.sort;

const cfg = await ready;
const cats = await api('/categories').catch(() => []);
const current = cats.find((c) => c.slug === state.category);
const title = state.q ? `Search: “${state.q}”` : state.sale ? 'Sale' : current ? current.name : 'Shop all';
$('#shop-title').textContent = title;
$('#crumb').textContent = title;
document.title = `${title} — ${cfg.storeName}`;

const href = (patch) => {
  const p = new URLSearchParams();
  const next = { ...state, ...patch };
  if (next.category) p.set('category', next.category);
  if (next.q) p.set('q', next.q);
  if (next.sort) p.set('sort', next.sort);
  if (next.sale) p.set('sale', '1');
  return '/shop.html' + (p.toString() ? '?' + p : '');
};
$('#chips').innerHTML = [`<a class="chip ${!state.category && !state.sale ? 'active' : ''}" href="${href({ category: '', sale: false })}">All</a>`]
  .concat(cats.filter((c) => c.count > 0).map((c) => `<a class="chip ${c.slug === state.category ? 'active' : ''}" href="${href({ category: c.slug, sale: false })}">${esc(c.name)}</a>`))
  .join('');

async function load(append = false) {
  const q = new URLSearchParams({ page: state.page, limit: 24 });
  if (state.category) q.set('category', state.category);
  if (state.q) q.set('q', state.q);
  if (state.sort) q.set('sort', state.sort);
  if (state.sale) q.set('sale', '1');
  const btn = $('#load-more');
  btn.disabled = true;
  try {
    const r = await api('/products?' + q);
    const html = r.products.map((p) => productCard(p, cfg)).join('');
    if (append) $('#grid').insertAdjacentHTML('beforeend', html); else $('#grid').innerHTML = html || '<p class="empty">No products found. Try another category or search.</p>';
    state.shown = append ? state.shown + r.products.length : r.products.length;
    $('#result-count').textContent = `${r.total} product${r.total === 1 ? '' : 's'}`;
    $('#shown-count').textContent = r.total ? `Showing ${state.shown} of ${r.total}` : '';
    btn.hidden = r.page >= r.pages;
  } catch (e) {
    $('#grid').innerHTML = `<p class="empty">${esc(e.message)}</p>`;
  } finally { btn.disabled = false; }
}

$('#sort').addEventListener('change', (e) => { location.href = href({ sort: e.target.value }); });
$('#load-more').addEventListener('click', () => { state.page++; load(true); });
load();
