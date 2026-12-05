import { ready, $, money, cart, cartLineHtml, wireCartLines, shipProgress, applyBars, refreshCart } from './common.js';

const cfg = await ready;
await refreshCart();

function render() {
  const items = cart.items();
  if (!items.length) {
    $('#cart-lines').innerHTML = `<div class="empty"><p>Your bag is empty.</p><a class="btn" href="/shop.html">Start shopping</a></div>`;
    $('#cart-summary').innerHTML = '';
    $('#cart-summary').hidden = true;
    return;
  }
  $('#cart-summary').hidden = false;
  $('#cart-lines').innerHTML = items.map(cartLineHtml).join('');
  wireCartLines($('#cart-lines'));
  const sub = cart.subtotal();
  const free = cfg.freeShippingOver && sub >= cfg.freeShippingOver * 100;
  const ship = free ? 0 : (cfg.shippingFee || 0) * 100;
  $('#cart-summary').innerHTML = `<h2>Summary</h2>${shipProgress(sub, cfg)}
    <div class="totals"><div><span>Subtotal</span><span>${money(sub)}</span></div><div><span>Delivery</span><span>${ship ? money(ship) : 'Free'}</span></div>
    <div class="grand"><span>Total</span><span>${money(sub + ship)}</span></div></div>
    <a class="btn block" href="/checkout.html">Checkout</a>`;
  applyBars($('#cart-summary'));
}
document.addEventListener('cart:change', render);
render();
