import { ready, api, $, esc, money, cart, refreshCart, accountReady, packSummary, lineImg, deliveryFee, deliveryRange } from './common.js';

const cfg = await ready;
const items = await refreshCart();
const form = $('#checkout-form');
if (!items.length) {
  form.outerHTML = `<div class="empty"><p>Your bag is empty.</p><a class="btn" href="/shop">Start shopping</a></div>`;
} else {
  initCheckout();
}

function initCheckout() {

$('#district').insertAdjacentHTML('beforeend', (cfg.districts || []).map((d) => `<option>${esc(d)}</option>`).join(''));

const METHODS = {
  payhere: ['Card / online banking', 'Visa, Mastercard, Amex, eZ Cash, mCash, Genie, internet banking — via PayHere'],
  koko: ['Koko — pay in 3 instalments', 'Split into 3 interest-free payments with Koko'],
};
const methods = cfg.paymentMethods || [];
$('#pay-options').innerHTML = methods.length
  ? methods.map((m, i) => `<label class="pay-option"><input type="radio" name="paymentMethod" value="${m}" ${i === 0 ? 'checked' : ''}><span><strong>${METHODS[m][0]}</strong><small>${METHODS[m][1]}</small></span></label>`).join('')
  : `<p class="notice error">Online payments are being set up. Please contact us on WhatsApp to order.</p>`;
if (cfg.payhereSandbox && methods.includes('payhere')) $('#pay-options').insertAdjacentHTML('beforeend', '<p class="notice">Test mode: PayHere sandbox is active. No real money will be charged.</p>');
if (!methods.length) $('#place-order').disabled = true;

// Restore contact details typed earlier on this device (no payment data is ever stored).
const DRAFT = 'tt-checkout';
const fields = ['email', 'phone', 'firstName', 'lastName', 'address', 'city', 'district', 'postalCode'];
try { const d = JSON.parse(sessionStorage.getItem(DRAFT) || '{}'); for (const f of fields) if (d[f]) form.elements[f].value = d[f]; } catch { /* ignore */ }
// Signed-in shoppers: this order is saved to their account. Guests get a gentle sign-in prompt.
accountReady.then((acc) => {
  const email = form.elements.email;
  if (acc.customer) {
    if (!email.value) email.value = acc.customer.email;
    email.closest('.field')?.insertAdjacentHTML('beforebegin', `<p class="notice ac-at-checkout">Signed in as <strong>${esc(acc.customer.email)}</strong>. This order will be saved to your account.</p>`);
  } else {
    email.closest('.field')?.insertAdjacentHTML('beforebegin', '<p class="notice ac-at-checkout">Have an account? <a href="/account" data-open="account">Sign in</a> to save this order to your orders. Or continue as a guest.</p>');
    form.querySelector('.ac-at-checkout [data-open=account]')?.addEventListener('click', (e) => { e.preventDefault(); document.querySelector('.header-right [data-open=account]')?.click(); });
  }
});
form.addEventListener('input', () => {
  try { sessionStorage.setItem(DRAFT, JSON.stringify(Object.fromEntries(fields.map((f) => [f, form.elements[f].value])))); } catch { /* ignore */ }
});

function renderSummary() {
  const sub = cart.subtotal();
  // Delivery follows the district chosen in the form (fees can differ by district: Admin → Delivery).
  const district = form.elements.district?.value || '';
  const r = deliveryRange(cfg), varies = r.min !== r.max;
  const free = cfg.freeShippingOver && sub >= cfg.freeShippingOver * 100;
  const waiting = !free && varies && !district;   // fee not known until a district is picked
  const ship = waiting ? 0 : deliveryFee(cfg, sub, district);
  $('#summary').innerHTML = `<h2>Order summary</h2>
    ${cart.items().map((i) => `<div class="cart-line">${lineImg(i)}<div><div class="name">${esc(i.name)}</div><div class="meta">${i.packId ? `Gift pack · Qty ${i.qty}</div><div class="meta pack-in">${packSummary(i)}` : `${i.color ? `Colour: ${esc(i.color)} · ` : ''}${i.fabric ? `Fabric: ${esc(i.fabric.name)} · ` : ''}Size: ${esc(i.size)} · Qty ${i.qty}`}</div></div><strong>${money(i.price * i.qty)}</strong></div>`).join('')}
    <div class="totals"><div><span>Subtotal</span><span>${money(sub)}</span></div><div><span>Delivery${district && varies && !free ? ` (${esc(district)})` : ''}</span><span>${waiting ? 'Choose your district' : ship ? money(ship) : 'Free'}</span></div>
    <div class="grand"><span>Total</span><span>${waiting ? `${money(sub)} + delivery` : money(sub + ship)}</span></div></div>
    <p class="hint">Final total is confirmed by our server before payment.</p>`;
}
renderSummary();
form.elements.district?.addEventListener('change', renderSummary);

function postToGateway({ action, fields: f }) {
  const allowed = ['https://sandbox.payhere.lk/', 'https://www.payhere.lk/', 'https://devapi.paykoko.com/', 'https://prodapi.paykoko.com/'];
  if (!allowed.some((a) => action.startsWith(a))) throw new Error('Unexpected payment address.');
  const gf = document.createElement('form');
  gf.method = 'POST'; gf.action = action; gf.hidden = true;
  for (const [k, v] of Object.entries(f)) {
    const input = document.createElement('input');
    input.type = 'hidden'; input.name = k; input.value = v ?? '';
    gf.append(input);
  }
  document.body.append(gf);
  gf.submit();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#checkout-error');
  err.hidden = true;
  for (const el of form.querySelectorAll('[required]')) el.removeAttribute('aria-invalid');
  const missing = [...form.querySelectorAll('input[required], select[required]')].filter((el) => (el.type === 'checkbox' ? !el.checked : !el.value.trim()));
  if (missing.length) {
    missing.forEach((el) => el.setAttribute('aria-invalid', 'true'));
    err.textContent = missing.some((el) => el.id === 'agree') && missing.length === 1 ? 'Please accept the terms to continue.' : 'Please fill in all required fields.';
    err.hidden = false; missing[0].focus(); return;
  }
  const btn = $('#place-order');
  btn.disabled = true; btn.textContent = 'Securing your order…';
  try {
    const body = {
      customer: Object.fromEntries(fields.map((f) => [f, form.elements[f].value.trim()])),
      notes: form.elements.notes.value.trim(),
      paymentMethod: form.elements.paymentMethod?.value,
      items: cart.items().map((i) => (i.packId
        ? { packId: i.packId, qty: i.qty, picks: (i.picks || []).map((x) => ({ productId: x.productId, size: x.size, color: x.color || null })) }
        : { productId: i.productId, color: i.color || null, fabric: i.fabric?.id || null, size: i.size, qty: i.qty, custom: i.custom || null })),
    };
    const r = await api('/orders', { method: 'POST', body });
    try { sessionStorage.setItem('tt-last-order', JSON.stringify({ no: r.orderNo, t: r.token })); } catch { /* ignore */ }
    btn.textContent = 'Redirecting to payment…';
    postToGateway(r.payment);
  } catch (e2) {
    err.textContent = e2.message; err.hidden = false;
    btn.disabled = false; btn.textContent = 'Pay now';
  }
});
}
