import { ready, api, $, productCard, wishlist } from './common.js';

const cfg = await ready;
async function render() {
  const box = $('#wish-box');
  const ids = wishlist.ids();
  if (!ids.length) {
    box.innerHTML = `<div class="empty"><p>Your wishlist is empty. Tap the ♡ on any product to save it here.</p><a class="btn" href="/shop.html">Shop all</a></div>`;
    return;
  }
  const { products } = await api(`/products?ids=${ids.join(',')}&limit=48`).catch(() => ({ products: [] }));
  box.innerHTML = `<div class="grid">${products.map((p) => productCard(p, cfg)).join('')}</div>`;
}
document.addEventListener('lists:change', render);
render();
