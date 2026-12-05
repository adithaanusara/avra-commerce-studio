import { ready, api, $, $$, esc, compare, priceHtml } from './common.js';

await ready;
async function render() {
  const box = $('#compare-box');
  const ids = compare.ids();
  if (!ids.length) {
    box.innerHTML = `<div class="empty"><p>No products to compare. Tap the ⇄ button on up to 4 products.</p><a class="btn" href="/shop.html">Shop all</a></div>`;
    return;
  }
  const { products } = await api(`/products?ids=${ids.join(',')}&limit=4`).catch(() => ({ products: [] }));
  const row = (label, fn) => `<tr><th>${label}</th>${products.map((p) => `<td>${fn(p)}</td>`).join('')}</tr>`;
  box.innerHTML = `<table class="compare-table"><tbody>
    ${row('', (p) => `<a href="/product/${encodeURIComponent(p.slug)}">${p.images[0] ? `<img src="${esc(p.images[0].thumb)}" alt="">` : ''}</a>`)}
    ${row('Product', (p) => `<a href="/product/${encodeURIComponent(p.slug)}"><strong>${esc(p.name)}</strong></a>`)}
    ${row('Price', (p) => priceHtml(p))}
    ${row('Category', (p) => esc(p.category?.name || '—'))}
    ${row('Sizes', (p) => esc(p.sizes.join(', ')) + (p.customizable ? ' + Custom' : ''))}
    ${row('Availability', (p) => (p.inStock ? 'In stock' : p.customizable ? 'Made to order' : 'Sold out'))}
    ${row('Length', (p) => (p.garmentLength ? `${p.garmentLength} cm` : '—'))}
    ${row('3D fitting', (p) => (p.customizable ? 'Yes' : '—'))}
    ${row('', (p) => `<a class="btn" href="/product/${encodeURIComponent(p.slug)}">Select options</a> <button class="link-btn" data-drop="${p.id}" type="button">Remove</button>`)}
  </tbody></table>`;
  $$('[data-drop]', box).forEach((b) => b.addEventListener('click', () => compare.drop(+b.dataset.drop)));
}
document.addEventListener('lists:change', render);
render();
