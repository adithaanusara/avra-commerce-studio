import { ready, api, $, esc, money, accountReady, accountState, accountApi, authForms, wireAuthForms, toast } from './common.js';

const STATUS = {
  pending_payment: 'Awaiting payment', paid: 'Confirmed', processing: 'Being prepared', ready: 'Ready to ship', shipped: 'With courier',
  delivered: 'Delivered', cancelled: 'Cancelled', failed: 'Payment failed',
};
const main = $('#ac-main');
const head = (h1, lead = '') => { $('#ac-h1').textContent = h1; $('#ac-crumb').textContent = h1; $('#ac-lead').textContent = lead; };
const orderLink = (o) => `/order.html?no=${encodeURIComponent(o.orderNo)}&t=${encodeURIComponent(o.token)}`;

await Promise.all([ready, accountReady]);
const resetToken = new URLSearchParams(location.search).get('reset');

if (resetToken) showReset();
else if (accountState.customer) showAccount();
else showSignIn();

/* ---------- Signed out: sign in / create account, plus guest order tracking ---------- */
function showSignIn() {
  head('Sign in', 'Sign in to see all your orders in one place.');
  main.innerHTML = `<div class="ac-card"><div id="ac-title" class="sr-only">Sign in</div>${authForms('p')}</div>`;
  main.querySelector('.ac-guest')?.remove();
  wireAuthForms(main, () => location.replace('/account.html'));
  wireTracking();
  if (location.hash === '#track') $('#track').scrollIntoView();
}

function wireTracking() {
  $('#track').hidden = false;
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
}

/* ---------- Signed in: orders, add a guest order, change password, sign out ---------- */
async function showAccount() {
  const c = accountState.customer;
  head(c.name ? `Hi, ${c.name}` : 'My account', `Signed in as ${c.email}`);
  main.innerHTML = `
    <div class="ac-bar"><h2>My orders</h2><button class="link-btn" type="button" id="ac-logout">Sign out</button></div>
    <div class="ac-orders" id="ac-orders"><p class="hint">Loading your orders…</p></div>
    <details class="ac-more">
      <summary>Add an order you placed without signing in</summary>
      <form class="ac-inline" id="claim-form" novalidate>
        <input name="orderNo" placeholder="Order number (TT261205-ABCDE)" aria-label="Order number" maxlength="30" required autocomplete="off">
        <input name="email" type="email" placeholder="Email used at checkout" aria-label="Email used at checkout" maxlength="120" required value="${esc(c.email)}">
        <p class="ac-error" role="alert" hidden></p>
        <button class="btn" type="submit">Add to my orders</button>
      </form>
    </details>
    <details class="ac-more">
      <summary>Change password</summary>
      <form class="ac-inline" id="pw-form" novalidate>
        <input name="current" type="password" placeholder="Current password" aria-label="Current password" autocomplete="current-password" maxlength="200" required>
        <input name="password" type="password" placeholder="New password (8+ characters, letters and numbers)" aria-label="New password" autocomplete="new-password" maxlength="200" required>
        <p class="ac-error" role="alert" hidden></p>
        <button class="btn" type="submit">Save new password</button>
      </form>
    </details>`;

  $('#ac-logout').addEventListener('click', async () => {
    await accountApi('/account/logout').catch(() => {});
    location.replace('/account.html');
  });
  inlineForm('#claim-form', async (f) => {
    await accountApi('/account/orders/claim', { orderNo: f.orderNo.value.trim(), email: f.email.value.trim() });
    f.orderNo.value = ''; toast('Order added to your account'); loadOrders();
  });
  inlineForm('#pw-form', async (f) => {
    await accountApi('/account/password', { current: f.current.value, password: f.password.value });
    f.reset(); toast('Password changed');
  });
  loadOrders();
}

function inlineForm(sel, run) {
  const f = $(sel), err = f.querySelector('.ac-error'), btn = f.querySelector('[type=submit]');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.hidden = true; btn.disabled = true;
    try { await run(f); } catch (e2) { err.textContent = e2.message; err.hidden = false; } finally { btn.disabled = false; }
  });
}

async function loadOrders() {
  const box = $('#ac-orders');
  try {
    const { orders } = await api('/account/orders');
    if (!orders.length) {
      box.innerHTML = '<div class="ac-empty"><p>No orders yet. Orders you place while signed in appear here.</p><a class="btn" href="/shop.html">Start shopping</a></div>';
      return;
    }
    box.innerHTML = orders.map((o) => `
      <a class="ac-order" href="${orderLink(o)}">
        ${o.image ? `<img src="${esc(o.image)}" alt="" width="64" height="80" loading="lazy">` : '<span class="ac-ph"></span>'}
        <span class="ac-o-main"><strong>${esc(o.orderNo)}</strong><span>${esc(o.names.join(', '))}${o.count > o.names.length ? ' …' : ''}</span><small>${esc(new Date(o.createdAt.replace(' ', 'T') + 'Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))} · ${o.count} item${o.count === 1 ? '' : 's'}</small></span>
        <span class="ac-o-side"><span class="ac-status s-${esc(o.status)}">${esc(STATUS[o.status] || o.status)}</span><strong>${money(o.total)}</strong></span>
      </a>`).join('');
  } catch (e) {
    box.innerHTML = `<p class="notice error">${esc(e.message)}</p>`;
  }
}

/* ---------- Password reset link (sent by the shop) ---------- */
function showReset() {
  head('Set a new password', 'Choose a new password for your account.');
  main.innerHTML = `<div class="ac-card"><form class="ac-form" id="reset-form" novalidate>
    <input name="password" type="password" placeholder="New password (8+ characters, letters and numbers)" aria-label="New password" autocomplete="new-password" maxlength="200" required>
    <p class="ac-error" role="alert" hidden></p>
    <button class="btn block" type="submit">Save and sign in</button></form></div>`;
  inlineForm('#reset-form', async (f) => {
    await api('/account/reset', { method: 'POST', body: { token: resetToken, password: f.password.value } });
    location.replace('/account.html');
  });
}
