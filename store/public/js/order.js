import { ready, api, $, esc, money, cart, icon, SOCIAL } from './common.js';

const params = new URLSearchParams(location.search);
const no = params.get('no'), t = params.get('t');
const card = $('#status-card');
const cfg = await ready;

function postToGateway({ action, fields }) {
  const allowed = ['https://sandbox.payhere.lk/', 'https://www.payhere.lk/', 'https://devapi.paykoko.com/', 'https://prodapi.paykoko.com/'];
  if (!allowed.some((a) => action.startsWith(a))) return;
  const f = document.createElement('form');
  f.method = 'POST'; f.action = action; f.hidden = true;
  for (const [k, v] of Object.entries(fields)) { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v ?? ''; f.append(i); }
  document.body.append(f); f.submit();
}

// Ready-made WhatsApp text the customer can send to the shop (they press Send themselves).
function waOrderText(o) {
  const items = o.items.map((i) => `• ${i.name}${i.color ? ` (${i.color})` : ''}${i.size ? ` · ${i.size}` : ''} × ${i.qty}`);
  return [`Hi TUUTOO, I placed order ${o.orderNo}.`, ...items, `Total: ${money(o.total)}`, `Name: ${o.customer.firstName || ''} ${o.customer.lastName || ''}`.trim()].join('\n');
}
const waLink = (text) => `https://wa.me/${encodeURIComponent(cfg.whatsapp)}?text=${encodeURIComponent(text)}`;

// Where a paid order is now: confirmed → being prepared → ready → with courier → delivered.
const STAGES = [['paid', 'Confirmed'], ['processing', 'Being prepared'], ['ready', 'Ready to ship'], ['shipped', 'With courier'], ['delivered', 'Delivered']];
function stageTracker(o) {
  const at = STAGES.findIndex(([k]) => k === o.status);
  if (at < 0) return '';
  const steps = STAGES.map(([, label], i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}>${esc(label)}</li>`).join('');
  const track = o.courier
    ? `<div class="ship-info"><span>Courier</span><strong>${esc(o.courier)}</strong>${o.trackingNo ? `<span>Tracking number</span><strong class="trk">${esc(o.trackingNo)}</strong>` : ''}${o.trackingUrl ? `<a class="link-btn" href="${esc(o.trackingUrl)}" target="_blank" rel="noopener noreferrer">Track your parcel</a>` : ''}</div>`
    : '';
  return `<ol class="order-stages" aria-label="Order progress">${steps}</ol>${track}`;
}

function render(o) {
  const paid = o.paymentStatus === 'paid';
  const failed = ['failed', 'cancelled'].includes(o.status) || params.get('cancelled') === '1';
  if (paid) cart.clear();
  const head = paid
    ? `<div class="status-icon ok">${icon('check')}</div><h1>Thank you${o.customer.firstName ? ', ' + esc(o.customer.firstName) : ''}!</h1><p>Your payment was successful and your order is confirmed. We’ve emailed you a confirmation, and we’ll email you again when it’s with the courier.</p>`
    : failed
      ? `<div class="status-icon err">${icon('x')}</div><h1>Payment not completed</h1><p>Your payment was cancelled or declined. Nothing was charged. You can try again below.</p>`
      : `<div class="status-icon">${icon('clock')}</div><h1>Confirming your payment…</h1><p>This usually takes a few seconds. Please keep this page open.</p>`;
  card.innerHTML = `${head}
    <p><strong>Order ${esc(o.orderNo)}</strong></p>
    ${paid ? stageTracker(o) : ''}
    <div class="totals">${o.items.map((i) => `<div><span>${esc(i.name)}${i.color ? ` · ${esc(i.color)}` : ''}${i.fabric ? ` · Fabric: ${esc(i.fabric.name)}` : ''} · ${esc(i.size)} × ${i.qty}${i.pack ? `<small class="pack-in">${[...i.pack.items.map((x) => `${esc(x.name)} (${esc(x.size)}${x.color ? ', ' + esc(x.color) : ''})`), ...(i.pack.extras || []).map(esc)].join(' · ')}</small>` : ''}</span><span>${money(i.price * i.qty)}</span></div>`).join('')}
      <div><span>Delivery</span><span>${o.shipping ? money(o.shipping) : 'Free'}</span></div>
      <div class="grand"><span>Total</span><span>${money(o.total)}</span></div></div>
    <p class="hint">Save this page link to check your order status later.</p>
    ${paid && cfg.whatsapp ? `<div class="wa-order"><p>Send your order number to us on WhatsApp so we can confirm delivery faster.</p><a class="btn wa-order-btn" href="${esc(waLink(waOrderText(o)))}" target="_blank" rel="noopener noreferrer">${SOCIAL.whatsapp}<span>Send order ${esc(o.orderNo)} on WhatsApp</span></a></div>` : ''}
    ${!paid ? `<p><button class="btn" id="retry">Try payment again</button></p>` : `<p><a class="btn outline" href="/shop.html">Continue shopping</a></p>`}
    ${!paid && cfg.whatsapp ? `<p><a class="link-btn" href="${esc(waLink('Hi, about my order ' + o.orderNo))}" target="_blank" rel="noopener noreferrer">Questions? Message us on WhatsApp</a></p>` : ''}`;
  $('#retry')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { const r = await api(`/orders/${encodeURIComponent(no)}/pay`, { method: 'POST', body: { t } }); postToGateway(r.payment); }
    catch (err) { e.target.disabled = false; e.target.textContent = err.message; }
  });
  return paid || failed;
}

if (!no || !t) {
  card.innerHTML = `<h1>Order not found</h1><p>Please use the link from your confirmation page.</p><a class="btn" href="/">Home</a>`;
} else {
  let tries = 0;
  const poll = async () => {
    try {
      const o = await api(`/orders/${encodeURIComponent(no)}?t=${encodeURIComponent(t)}`);
      const done = render(o);
      // The gateway notifies our server in the background; poll for up to ~1 minute.
      if (!done && ++tries < 20) setTimeout(poll, 3000);
    } catch (e) {
      card.innerHTML = `<h1>Order not found</h1><p>${esc(e.message)}</p>`;
    }
  };
  poll();
}
