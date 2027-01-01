import { ready, $, money, cart, cartLineHtml, wireCartLines, shipProgress, applyBars, refreshCart, deliveryRange } from './common.js';

const cfg = await ready;
await refreshCart();

function render() {
  const items = cart.items();
  if (!items.length) {
    $('#cart-lines').innerHTML = `<div class="empty"><p>Your bag is empty.</p><a class="btn" href="/shop">Start shopping</a></div>`;
    $('#cart-summary').innerHTML = '';
    $('#cart-summary').hidden = true;
    return;
  }
  $('#cart-summary').hidden = false;
  $('#cart-lines').innerHTML = items.map(cartLineHtml).join('');
  wireCartLines($('#cart-lines'));
  const sub = cart.subtotal();
  // The district is chosen at checkout, so with fees that differ by district show the range here.
  const free = cfg.freeShippingOver && sub >= cfg.freeShippingOver * 100;
  const r = deliveryRange(cfg), same = free || r.min === r.max, ship = free ? 0 : r.min;
  $('#cart-summary').innerHTML = `<h2>Summary</h2>${shipProgress(sub, cfg)}
    <div class="totals"><div><span>Subtotal</span><span>${money(sub)}</span></div><div><span>Delivery</span><span>${same ? (ship ? money(ship) : 'Free') : `${money(r.min)} – ${money(r.max)}`}</span></div>
    ${same ? '' : '<p class="hint">Delivery depends on your district. You’ll see the exact fee at checkout.</p>'}
    <div class="grand"><span>Total</span><span>${same ? money(sub + ship) : `${money(sub)} + delivery`}</span></div></div>
    <a class="btn block" href="/checkout">Checkout</a>`;
  applyBars($('#cart-summary'));
}
document.addEventListener('cart:change', render);
render();
