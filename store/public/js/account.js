import { ready, api, $, esc } from './common.js';

await ready;
try {
  const last = JSON.parse(sessionStorage.getItem('tt-last-order') || 'null');
  if (last?.no && last?.t) $('#recent').innerHTML = `<p class="hint">Recent order on this device: <a class="link-btn" href="/order.html?no=${encodeURIComponent(last.no)}&t=${encodeURIComponent(last.t)}">${esc(last.no)}</a></p>`;
} catch { /* ignore */ }

$('#lookup-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#lookup-error'); err.hidden = true;
  const orderNo = e.target.orderNo.value.trim(), email = e.target.email.value.trim();
  if (!orderNo || !email) { err.textContent = 'Enter your order number and email.'; err.hidden = false; return; }
  try {
    const r = await api('/orders/lookup', { method: 'POST', body: { orderNo, email } });
    location.href = `/order.html?no=${encodeURIComponent(r.orderNo)}&t=${encodeURIComponent(r.token)}`;
  } catch (e2) { err.textContent = e2.message; err.hidden = false; }
});
