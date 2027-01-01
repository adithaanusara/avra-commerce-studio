// Tuutoo admin panel (single page, hash routing)
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (c) => 'Rs. ' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (s) => new Date(String(s).replace(' ', 'T') + 'Z').toLocaleString('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
const STATUS = { pending_payment: 'Awaiting payment', paid: 'Paid — new', processing: 'Preparing', ready: 'Ready to ship', shipped: 'Handed to courier', delivered: 'Delivered', cancelled: 'Cancelled', failed: 'Payment failed' };
const STAGES = ['paid', 'processing', 'ready', 'shipped', 'delivered'];
const COURIERS = ['Domex', 'Koombiyo Delivery', 'Pronto Lanka', 'Prompt Xpress', 'Certis Lanka', 'Royal Express', 'Sri Lanka Post', 'Own delivery'];
const mailState = (v) => (!v ? 'not sent' : v.startsWith('sent ') ? `sent ${date(v.slice(5).replace('T', ' ').replace(/\.\d+Z$/, ''))}` : v);
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'Free size'];
const MLABEL = { height: 'Height', bust: 'Bust', chest: 'Bust', waist: 'Waist', hips: 'Hips', shoulder: 'Shoulder', arm: 'Arm length', inseam: 'Inseam', length: 'Dress length', sleeve: 'Sleeve' };
let csrf = '';

function toast(msg, bad = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = 'toast'), 3500);
}

// Photos may be up to 25 MB each (the server resizes them). One upload request stays under nginx's 200 MB.
const MAX_FILE = 25 * 1024 * 1024, MAX_BATCH = 180 * 1024 * 1024;
const batchBytes = (files) => files.reduce((a, f) => a + (f?.size || 0), 0);
async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  if (method !== 'GET') headers['X-CSRF-Token'] = csrf;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch('/api/admin' + path, { method, headers, body: form || (body ? JSON.stringify(body) : undefined), credentials: 'same-origin' });
  if (res.status === 401) { showLogin(); throw new Error('Please sign in.'); }
  if (res.status === 413) throw new Error('Too many large photos in one go. Save a few at a time.');
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
  return data;
}

/* ---------------- Auth ---------------- */
function showLogin(msg) {
  $('#app').hidden = true; $('#login-view').hidden = false;
  showCard('#login-form');
  $('#login-ok')?.remove();
  if (typeof msg === 'string' && msg) {
    const p = document.createElement('p'); p.id = 'login-ok'; p.className = 'login-ok'; p.setAttribute('role', 'status'); p.textContent = msg;
    $('#login-error').before(p);
  }
  $('#login-form [name=username]').focus();
}
function showCard(id) { for (const f of ['#login-form', '#forgot-form', '#reset-form']) $(f).hidden = f !== id; }

/* Forgot password: the server emails a one-time link (with the username) to the shop's admin email. */
$('#forgot-open').addEventListener('click', () => { $('#forgot-error').hidden = true; $('#forgot-send').disabled = false; showCard('#forgot-form'); $('#forgot-send').focus(); });
$$('[data-back-login]').forEach((b) => b.addEventListener('click', () => showLogin()));
$('#forgot-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#forgot-error'), btn = $('#forgot-send');
  err.hidden = true; btn.disabled = true;
  try {
    const r = await fetch('/api/admin/forgot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    if (!d.sentTo) throw new Error('Email is not set up on the server, so a reset link cannot be sent.');
    $('#forgot-msg').textContent = `A reset link is on its way to ${d.sentTo}. It works once, for 30 minutes. Check spam too.`;
  } catch (e2) { err.textContent = e2.message; err.hidden = false; btn.disabled = false; }
});

/* Reset link: <admin page>/#reset=TOKEN (after "#", so the token never reaches server logs). */
const resetToken = (() => {
  const m = location.hash.match(/^#reset=([A-Za-z0-9_-]{20,100})$/);
  if (m) history.replaceState(null, '', location.pathname + location.search); // hide it from the address bar and history
  return m ? m[1] : '';
})();
$('#reset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, err = $('#reset-error');
  err.hidden = true;
  try {
    if (f.password.value !== f.confirm.value) throw new Error('The two passwords are not the same.');
    const r = await fetch('/api/admin/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: resetToken, password: f.password.value }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    f.reset();
    showLogin('Password changed. Sign in with your new password.');
    $('#login-form [name=username]').value = d.username || '';
    $('#login-form [name=password]').focus();
  } catch (e2) { err.textContent = e2.message; err.hidden = false; }
});
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, err = $('#login-error');
  err.hidden = true;
  try {
    const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: f.username.value, password: f.password.value }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    f.password.value = '';
    csrf = d.csrf; start(d.username);
  } catch (e2) { err.textContent = e2.message; err.hidden = false; }
});
$('#logout').addEventListener('click', async () => { await api('/logout', { method: 'POST' }).catch(() => {}); csrf = ''; showLogin(); });

function start(username) {
  $('#login-view').hidden = true; $('#app').hidden = false;
  $('#who').textContent = username; const av = $('.avatar'); if (av) av.textContent = String(username || '?').charAt(0);
  route();
  setTimeout(() => sweepRailCuts().then(sweepColorCuts), 2500);
}

/* ---------------- Router ---------------- */
const view = $('#view');
window.addEventListener('hashchange', () => (/^#reset=/.test(location.hash) ? location.reload() : route()));
async function route() {
  const [, page = 'dashboard', arg] = location.hash.split('?')[0].split('/');
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === page));
  view.innerHTML = '<p class="empty">Loading…</p>';
  try {
    if (page === 'orders' && arg) await orderDetail(decodeURIComponent(arg));
    else if (page === 'orders') await orders();
    else if (page === 'products' && arg) await productForm(arg);
    else if (page === 'products') await products();
    else if (page === 'import') importView();
    else if (page === 'categories') await categories();
    else if (page === 'customers') await customersView();
    else if (page === 'settings') await settings();
    else if (page === 'account') await accountView();
    else if (page === 'policies') await policiesView(arg);
    else if (page === 'sale') await saleView();
    else if (page === 'delivery') await deliveryView();
    else if (page === 'hero') await heroView();
    else if (page === 'gift-packs' && arg) await giftPackForm(arg);
    else if (page === 'gift-packs') await giftPacksView();
    else await dashboard();
  } catch (e) { view.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
const pill = (s, label) => `<span class="pill ${esc(s)}">${esc(label || STATUS[s] || s)}</span>`;

/* ---------------- Dashboard ---------------- */
async function dashboard() {
  const s = await api('/stats');
  const hr = new Date().getHours();
  view.innerHTML = `<div class="head"><div><h1>Dashboard</h1><p class="sub">${hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'}, ${esc($('#who').textContent || '')}. Here’s how the shop is doing.</p></div></div>
    <div class="stats">
      <div class="stat"><b>${s.toProcess}</b><span>Orders to process</span></div>
      <div class="stat"><b>${s.ordersToday}</b><span>Paid orders today</span></div>
      <div class="stat"><b>${money(s.revenue30)}</b><span>Revenue, last 30 days (${s.paid30} orders)</span></div>
      <div class="stat"><b>${s.activeProducts} / ${s.products}</b><span>Active products</span></div>
      <div class="stat"><b>${s.lowStock}</b><span>Low stock (≤ 2)</span></div>
    </div>
    <div class="card sales" id="sales">
      <div class="sales-head"><h2>Sales</h2>
        <div class="seg" role="tablist" aria-label="Group sales by">${[['day', 'Days'], ['week', 'Weeks'], ['month', 'Months']].map(([k, l]) => `<button type="button" role="tab" data-period="${k}" aria-selected="${k === salesPeriod}">${l}</button>`).join('')}</div></div>
      <div id="sales-body"><p class="empty">Loading…</p></div>
    </div>
    <div class="card"><h2>Recent orders</h2>${orderTable(s.recent)}</div>`;
  wireOrderRows();
  $$('[data-period]').forEach((b) => b.addEventListener('click', () => {
    salesPeriod = b.dataset.period;
    try { localStorage.setItem('tt-sales-period', salesPeriod); } catch {}
    $$('[data-period]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    loadSales();
  }));
  loadSales();
}

/* Sales chart: paid orders by day / week / month (Sri Lanka time). */
let salesPeriod = (() => { try { return localStorage.getItem('tt-sales-period') || 'day'; } catch { return 'day'; } })();
if (!['day', 'week', 'month'].includes(salesPeriod)) salesPeriod = 'day';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const bucketLabel = (start, period, long) => {
  const [y, m, d] = start.split('-').map(Number);
  if (period === 'month') return long ? `${MON[m - 1]} ${y}` : MON[m - 1];
  if (period === 'week' && long) {
    const e = new Date(Date.UTC(y, m - 1, d + 6));
    return `Week of ${d} ${MON[m - 1]} – ${e.getUTCDate()} ${MON[e.getUTCMonth()]}`;
  }
  return long ? `${d} ${MON[m - 1]} ${y}` : `${d} ${MON[m - 1]}`;
};
const shortRs = (c) => { const r = c / 100; return r >= 1e6 ? `${+(r / 1e6).toFixed(1)}M` : r >= 1e3 ? `${+(r / 1e3).toFixed(r >= 1e4 ? 0 : 1)}k` : String(Math.round(r)); };
// Axis top = 4 round steps (1, 2, 5 × 10ⁿ rupees), so the labels read 0 / 5k / 10k / 15k / 20k.
const niceMax = (v) => { const r = Math.max(v / 100 / 4, 1), p = 10 ** Math.floor(Math.log10(r)), f = r / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p * 4 * 100; };
const wholeRs = (c) => 'Rs. ' + Math.round(c / 100).toLocaleString('en-US');
async function loadSales() {
  const body = $('#sales-body'); if (!body) return;
  const period = salesPeriod;
  let r;
  try { r = await api(`/sales?period=${period}`); } catch (e) { body.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  if (period !== salesPeriod || !$('#sales-body')) return;
  const range = { day: 'last 30 days', week: 'last 12 weeks', month: 'last 12 months' }[period];
  const prevRange = { day: 'the 30 days before', week: 'the 12 weeks before', month: 'the 12 months before' }[period];
  const t = r.totals, pv = r.previous;
  const change = (now, was) => {
    if (!was) return now ? '<small class="chg up">New</small>' : '<small class="chg">–</small>';
    const pct = Math.round(((now - was) / was) * 100);
    return `<small class="chg ${pct > 0 ? 'up' : pct < 0 ? 'down' : ''}" title="Compared with ${prevRange}">${pct > 0 ? '▲' : pct < 0 ? '▼' : ''} ${Math.abs(pct)}%</small>`;
  };
  const avg = t.orders ? Math.round(t.revenue / t.orders) : 0, pavg = pv.orders ? Math.round(pv.revenue / pv.orders) : 0;
  const kpis = `<div class="kpis">
    <div><span>Revenue</span><b>${wholeRs(t.revenue)}</b>${change(t.revenue, pv.revenue)}</div>
    <div><span>Orders</span><b>${t.orders}</b>${change(t.orders, pv.orders)}</div>
    <div><span>Items sold</span><b>${t.items}</b>${change(t.items, pv.items)}</div>
    <div><span>Average order</span><b>${wholeRs(avg)}</b>${change(avg, pavg)}</div></div>`;
  // Bar chart (single series: revenue). Hover / tap a bar for its numbers.
  const B = r.buckets, W = Math.max(320, Math.min(760, Math.round(body.clientWidth))), H = 240, L = 44, R = 8, T = 12, Bm = 26, pw = W - L - R, ph = H - T - Bm;
  const max = niceMax(Math.max(...B.map((b) => b.revenue))), slot = pw / B.length, gap = 2, bw = Math.max(2, slot - gap);
  const y = (v) => T + ph - (v / max) * ph;
  const ticks = [0, .25, .5, .75, 1].map((f) => f * max);
  const every = Math.max(1, Math.ceil(B.length / Math.floor(pw / 58)));
  const bar = (b, i) => {
    const x = L + i * slot + gap / 2, h = (b.revenue / max) * ph;
    const shape = h <= 0 ? '' : h < 4 ? `<rect x="${x.toFixed(1)}" y="${(T + ph - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}"/>`
      : `<path d="M${x.toFixed(1)} ${T + ph}V${(T + ph - h + 4).toFixed(1)}q0 -4 4 -4H${(x + bw - 4).toFixed(1)}q4 0 4 4V${T + ph}Z"/>`;
    return `<g class="bar" data-i="${i}"><rect class="hit" x="${(L + i * slot).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${ph + Bm}"/>${shape}</g>`;
  };
  const chart = `<div class="chart-wrap"><svg class="sales-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue per ${period}, ${range}">
      ${ticks.map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${shortRs(v)}</text>`).join('')}
      ${B.map(bar).join('')}
      ${B.map((b, i) => ((B.length - 1 - i) % every === 0 ? `<text class="ax" x="${(L + i * slot + slot / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${bucketLabel(b.start, period)}</text>` : '')).join('')}
    </svg><div class="tip" hidden></div></div>
    <p class="chart-note">Revenue (Rs.) from paid orders, ${range}. Cancelled orders are not counted. Hover or tap a bar for details.</p>`;
  const top = r.top.length ? `<h3 class="best-h">Best sellers · ${range}</h3><ol class="best">${r.top.map((p) => `<li>${p.image ? `<img src="${esc(p.image)}" alt="">` : '<span class="ph"></span>'}<span class="nm">${p.productId ? `<a href="#/products/${p.productId}">${esc(p.name)}</a>` : esc(p.name)}</span><span class="q">${p.qty} sold</span><span class="rv">${money(p.revenue)}</span></li>`).join('')}</ol>` : '';
  body.innerHTML = kpis + (t.orders ? chart : `<p class="empty">No paid orders in the ${range}. The chart fills in as orders are paid.</p>`) + top;
  const wrap = $('.chart-wrap', body); if (!wrap) return;
  const tip = $('.tip', wrap), svg = $('svg', wrap);
  const show = (g) => {
    const i = +g.dataset.i, b = B[i];
    $$('.bar', svg).forEach((x) => x.classList.toggle('dim', x !== g));
    tip.innerHTML = `<b>${bucketLabel(b.start, period, true)}</b><span>${money(b.revenue)}</span><span>${b.orders} order${b.orders === 1 ? '' : 's'} · ${b.items} item${b.items === 1 ? '' : 's'}</span>`;
    tip.hidden = false;
    const wr = wrap.getBoundingClientRect(), gr = g.getBoundingClientRect(), tw = tip.offsetWidth;
    const left = Math.min(Math.max(0, gr.left - wr.left + gr.width / 2 - tw / 2), wr.width - tw);
    tip.style.setProperty('left', `${left}px`);
  };
  const hide = () => { tip.hidden = true; $$('.bar', svg).forEach((x) => x.classList.remove('dim')); };
  $$('.bar', svg).forEach((g) => { g.addEventListener('mouseenter', () => show(g)); g.addEventListener('click', () => show(g)); });
  svg.addEventListener('mouseleave', hide);
}
const sizeText = (i) => (i.pack ? 'Gift pack' : i.custom ? 'Custom size' : i.size || '');
const itemPhoto = (i, cls) => (i.photo ? `<img class="${cls}" src="${esc(i.photo)}" alt="" loading="lazy">` : `<span class="${cls} no-photo" aria-hidden="true"></span>`);
function listItems(items = []) {
  return `<div class="li-items">${items.map((i) => `<div class="li-item" title="${esc(i.name)}">${itemPhoto(i, 'li-ph')}<span><b class="size-tag">${esc(sizeText(i))}</b>${i.color ? ` <small>${esc(i.color)}</small>` : ''} ×${i.qty}</span></div>`).join('')}</div>`;
}
function orderTable(rows) {
  if (!rows.length) return '<p class="empty">No orders yet.</p>';
  return `<div class="table-wrap"><table><thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th><th>PDF</th></tr></thead><tbody>
    ${rows.map((o) => `<tr class="click" data-order="${esc(o.order_no)}"><td><strong>${esc(o.order_no)}</strong></td><td>${date(o.created_at)}</td><td>${esc(o.customer.firstName)} ${esc(o.customer.lastName)}<br><small>${esc(o.customer.phone)}</small></td><td>${listItems(o.items)}</td><td>${money(o.total)}</td><td>${pill(o.status)}</td><td><a class="btn small outline" data-pdf href="/api/admin/orders/${encodeURIComponent(o.order_no)}/pdf?download=1" download>Download</a></td></tr>`).join('')}
  </tbody></table></div>`;
}
function wireOrderRows() {
  $$('[data-order]').forEach((r) => r.addEventListener('click', (e) => { if (e.target.closest('[data-pdf]')) return; location.hash = `#/orders/${encodeURIComponent(r.dataset.order)}`; }));
}

/* ---------------- Orders ---------------- */
async function orders(page = 1) {
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const status = qs.get('status') || '', q = qs.get('q') || '';
  const r = await api(`/orders?status=${encodeURIComponent(status)}&q=${encodeURIComponent(q)}&page=${page}`);
  view.innerHTML = `<div class="head"><h1>Orders</h1></div>
    ${reportCard()}
    <form class="tools" id="order-filter">
      <select name="status"><option value="">All placed orders</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === status ? 'selected' : ''}>${v}</option>`).join('')}<option value="all" ${status === 'all' ? 'selected' : ''}>Everything incl. unpaid</option></select>
      <input name="q" placeholder="Order no, name, phone…" value="${esc(q)}">
      <button class="btn outline">Filter</button>
    </form>
    ${orderTable(r.orders)}
    <div class="pager">${r.total} orders · page ${r.page}/${r.pages} ${r.page > 1 ? '<button class="btn small outline" id="prev">Prev</button>' : ''}${r.page < r.pages ? '<button class="btn small outline" id="next">Next</button>' : ''}</div>`;
  wireOrderRows();
  wireReport();
  $('#order-filter').addEventListener('submit', (e) => { e.preventDefault(); const f = e.target; location.hash = `#/orders?status=${encodeURIComponent(f.status.value)}&q=${encodeURIComponent(f.q.value)}`; });
  $('#prev')?.addEventListener('click', () => orders(page - 1));
  $('#next')?.addEventListener('click', () => orders(page + 1));
}

/* Excel report: every order of a day, month, year or all time, with a summary sheet. */
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const slToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
function reportCard() {
  const [y, m] = slToday().split('-');
  return `<form class="card report-card" id="report-form">
    <div class="report-head"><h2>Excel report</h2><p class="hint">Sheets: Summary, Orders, Items, Products. It has customer names, phones and addresses: keep the file private.</p></div>
    <div class="report-row">
      <label>Report<select name="period"><option value="day">Daily</option><option value="month" selected>Monthly</option><option value="year">Yearly</option><option value="all">All time</option></select></label>
      <label data-for="day" hidden>Day<input type="date" name="day" value="${slToday()}" max="${slToday()}"></label>
      <label data-for="month">Month<select name="month">${MONTH_NAMES.map((n, i) => `<option value="${String(i + 1).padStart(2, '0')}" ${i + 1 === +m ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label data-for="month year">Year<select name="year"><option value="${y}">${y}</option></select></label>
      <button class="btn" id="report-go">Download Excel</button>
    </div>
    <p class="err" id="report-error" hidden role="alert"></p>
  </form>`;
}
function wireReport() {
  const f = $('#report-form');
  if (!f) return;
  api('/orders-report/years').then(({ years }) => {
    const cur = f.year.value;
    f.year.innerHTML = years.map((yr) => `<option value="${yr}" ${String(yr) === cur ? 'selected' : ''}>${yr}</option>`).join('');
  }).catch(() => {});
  const show = () => $$('[data-for]', f).forEach((l) => { l.hidden = !l.dataset.for.split(' ').includes(f.period.value); });
  f.period.addEventListener('change', show); show();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#report-error'), btn = $('#report-go'), p = f.period.value;
    const value = p === 'day' ? f.day.value : p === 'month' ? `${f.year.value}-${f.month.value}` : p === 'year' ? f.year.value : 'all';
    err.hidden = true; btn.disabled = true; btn.textContent = 'Preparing…';
    try {
      const r = await fetch(`/api/admin/orders-report.xlsx?period=${encodeURIComponent(p)}&value=${encodeURIComponent(value)}`, { credentials: 'same-origin' });
      if (r.status === 401) { showLogin(); return; }
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Error ${r.status}`);
      const name = (r.headers.get('content-disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'tuutoo-orders.xlsx';
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast('Excel report downloaded.');
    } catch (e2) { err.textContent = e2.message; err.hidden = false; }
    finally { btn.disabled = false; btn.textContent = 'Download Excel'; }
  });
}

/* Order progress: one clear next step at a time, and a courier form that shows the customer's email before it goes. */
const NEXT = {
  paid: { say: 'New paid order. Press the button when you start packing it.', go: 'processing', btn: 'Start preparing' },
  processing: { say: 'Being prepared. Press the button when it is packed.', go: 'ready', btn: 'Packed – ready to ship' },
  ready: { say: 'Packed and ready. When you give it to the courier, fill in the courier details below.' },
  shipped: { say: 'With the courier. Press the button when the customer has received it.', go: 'delivered', btn: 'Mark as delivered' },
  delivered: { say: 'Delivered. All done!' },
};
function shipForm(o) {
  const again = o.status === 'shipped' || o.status === 'delivered';
  return `<div class="ship-form stack" id="ship-form" ${['ready'].includes(o.status) ? '' : 'hidden'}>
    <h3>${again ? 'Change courier details' : 'Hand to courier'}</h3>
    <div class="grid2">
      <label>Courier company<input id="courier" list="courier-list" maxlength="60" value="${esc(o.courier || '')}" placeholder="e.g. Domex" autocomplete="off"><datalist id="courier-list"></datalist></label>
      <label>Tracking number<input id="tracking-no" maxlength="60" value="${esc(o.tracking_no || '')}" placeholder="From the courier receipt" autocomplete="off"></label>
    </div>
    <details class="more"${o.tracking_url ? ' open' : ''}><summary>Add the courier’s tracking website link (optional)</summary>
      <label>Tracking link<input id="tracking-url" type="url" maxlength="300" value="${esc(o.tracking_url || '')}" placeholder="https://…"></label></details>
    <div class="mail-preview"><div class="mp-head">The customer will get this email</div><pre id="ship-preview">Type the courier company to see the email.</pre></div>
    <div class="row-btns">
      <button type="button" class="btn big" id="ship-send">${again ? 'Save and email the customer again' : 'Save and email the customer'}</button>
      <button type="button" class="btn outline" id="ship-quiet">Save without emailing</button>
      ${again ? '<button type="button" class="btn outline" id="ship-cancel">Cancel</button>' : ''}
    </div>
  </div>`;
}
function progressCard(o) {
  if (o.payment_status !== 'paid') {
    return `<div class="card next-card"><div class="next-top"><h2>Order progress</h2>${pill(o.status)}</div>
      <p class="next-say">${o.status === 'cancelled' ? 'This order is cancelled.' : 'Waiting for the customer’s payment. Nothing to do yet.'}</p>${manualStage(o)}</div>`;
  }
  const at = STAGES.indexOf(o.status), n = NEXT[o.status];
  const courierBox = o.courier && ['shipped', 'delivered'].includes(o.status)
    ? `<dl class="courier-box"><dt>Courier</dt><dd>${esc(o.courier)}</dd><dt>Tracking number</dt><dd>${esc(o.tracking_no || '—')}</dd>${o.tracking_url ? `<dt>Tracking link</dt><dd><a href="${esc(o.tracking_url)}" target="_blank" rel="noopener noreferrer">Open</a></dd>` : ''}</dl>`
    : '';
  return `<div class="card next-card">
    <div class="next-top"><h2>Order progress</h2>${pill(o.status)}</div>
    ${at >= 0 ? `<ol class="stages">${STAGES.map((k, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}">${esc(STATUS[k].replace(' — new', ''))}</li>`).join('')}</ol>` : ''}
    ${n ? `<p class="next-say">${esc(n.say)}</p>` : ''}
    ${courierBox}
    <div class="row-btns">
      ${n?.go ? `<button type="button" class="btn big" data-go="${n.go}">${esc(n.btn)}</button>` : ''}
      ${['paid', 'processing'].includes(o.status) ? '<button type="button" class="btn outline" data-show-ship>Already gave it to the courier?</button>' : ''}
      ${['shipped', 'delivered'].includes(o.status) ? '<button type="button" class="btn outline" data-show-ship>Change courier details</button>' : ''}
    </div>
    ${at >= 0 ? shipForm(o) : ''}
    ${manualStage(o)}
  </div>`;
}
function manualStage(o) {
  return `<details class="more manual"><summary>Change the stage by hand (to fix a mistake or cancel)</summary>
    <div class="row-btns"><select id="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <button type="button" class="btn outline" id="save-status">Save stage</button></div>
    <p class="hint">“Paid” is set only by the payment gateway. Handed to courier needs the courier details, so use the form above for it.</p></details>`;
}
function wireProgress(o, reload) {
  const no = o.order_no;
  const patch = async (body, btn) => {
    if (btn) btn.disabled = true;
    try {
      const r = await api(`/orders/${encodeURIComponent(no)}`, { method: 'PATCH', body });
      toast(r.mail ? (r.mail.startsWith('sent') ? 'Saved. Email sent to the customer.' : `Saved, but the email was not sent: ${r.mail}`) : 'Saved', !!r.mail && !r.mail.startsWith('sent'));
      reload();
    } catch (err) { toast(err.message, true); if (btn) btn.disabled = false; }
  };
  $$('[data-go]').forEach((b) => b.addEventListener('click', () => patch({ status: b.dataset.go }, b)));
  $('#save-status')?.addEventListener('click', (e) => {
    const status = $('#status').value;
    if (status === 'shipped' && !o.courier) { $('#ship-form')?.removeAttribute('hidden'); $('#courier')?.focus(); return toast('Fill in the courier details first', true); }
    patch({ status }, e.target);
  });
  const form = $('#ship-form');
  if (!form) return;
  $$('[data-show-ship]').forEach((b) => b.addEventListener('click', () => { form.hidden = false; $('#courier').focus(); form.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }));
  $('#ship-cancel')?.addEventListener('click', () => { form.hidden = true; });
  api('/couriers').then((r) => {
    $('#courier-list').innerHTML = [...new Set([...r.couriers, ...COURIERS])].map((n) => `<option value="${esc(n)}">`).join('');
    if (!$('#courier').value && r.couriers[0]) { $('#courier').value = r.couriers[0]; preview(); }
  }).catch(() => {});
  const vals = () => ({ courier: $('#courier').value.trim(), trackingNo: $('#tracking-no').value.trim(), trackingUrl: $('#tracking-url').value.trim() });
  let t;
  const preview = () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const v = vals();
      if (!v.courier) { $('#ship-preview').textContent = 'Type the courier company to see the email.'; return; }
      try { const r = await api(`/orders/${encodeURIComponent(no)}/customer-mail/preview`, { method: 'POST', body: { kind: 'shipped', ...v } }); $('#ship-preview').textContent = `To: ${r.to}\nSubject: ${r.subject}\n\n${r.text}`; }
      catch (err) { $('#ship-preview').textContent = err.message; }
    }, 300);
  };
  form.addEventListener('input', preview);
  preview();
  const save = (notify) => (e) => {
    const v = vals();
    if (!v.courier) { $('#courier').focus(); return toast('Type the courier company', true); }
    patch({ status: o.status === 'delivered' ? 'delivered' : 'shipped', ...v, notify }, e.target);
  };
  $('#ship-send').addEventListener('click', save(true));
  $('#ship-quiet').addEventListener('click', save(false));
}

async function orderDetail(no) {
  const o = await api(`/orders/${encodeURIComponent(no)}`);
  const c = o.customer;
  const paid = o.payment_status === 'paid';
  let cm = {}; try { cm = JSON.parse(o.customer_mail || '{}') || {}; } catch {}
  view.innerHTML = `<div class="head"><h1>Order ${esc(o.order_no)}</h1>
      <div class="tools"><a class="btn outline" href="/api/admin/orders/${encodeURIComponent(o.order_no)}/pdf" target="_blank" rel="noopener">Open PDF</a><a class="btn outline" href="/api/admin/orders/${encodeURIComponent(o.order_no)}/pdf?download=1" download>Download PDF</a><button class="btn outline" id="mail">Email PDF to owner</button><a class="btn" href="https://wa.me/${esc(String(c.phone).replace(/^0/, '94'))}" target="_blank" rel="noopener">WhatsApp customer</a></div></div>
    ${progressCard(o)}
    <div class="form-grid">
      <div>
        <div class="card"><h2>Items</h2>
          ${o.items.map((i) => `<div class="card order-item"><div class="oi-top">
            ${i.photo ? `<a class="oi-photo" href="${esc(i.photoFull || i.photo)}" target="_blank" rel="noopener" title="Open the large photo"><img src="${esc(i.photo)}" alt="${esc(i.name)}"></a>` : '<span class="oi-photo no-photo" aria-hidden="true"></span>'}
            <div class="oi-info"><strong>${esc(i.name)}</strong> ${i.sku ? `<small>(${esc(i.sku)})</small>` : ''}
              <div class="oi-tags"><span class="size-tag big">${i.pack ? 'Gift pack' : i.custom ? 'Custom size' : `Size ${esc(i.size)}`}</span>${i.color ? `<span class="color-tag">${esc(i.color)}</span>` : ''}<span class="qty-tag">Qty ${i.qty}</span></div>
              <small>${money(i.price)} each = <b>${money(i.price * i.qty)}</b></small></div></div>
            ${i.fabric ? `<div class="measure fab-order"><a href="${esc(i.fabric.src || i.fabric.thumb)}" target="_blank" rel="noopener"><img src="${esc(i.fabric.thumb)}" alt=""></a><div><b>Make in fabric: ${esc(i.fabric.name)}</b><br><small>Made to order — sew this design in this fabric.</small></div></div>` : ''}
            ${i.custom ? `<div class="measure"><b>Custom measurements (cm)</b> — ${i.custom.source === '3d-avatar' ? 'from 3D avatar, reviewed by customer' : 'entered by customer'}<br>
              ${Object.entries(i.custom.measurements).map(([k, v]) => `${MLABEL[k] || esc(k)}: <strong>${esc(v)}</strong>`).join(' · ')}
              ${i.custom.note ? `<br>Note: ${esc(i.custom.note)}` : ''}</div>` : ''}
            ${i.pack ? `<div class="measure"><b>Gift pack — pack these together</b><ul class="pack-list">
              ${i.pack.items.map((x) => `<li class="pack-piece">${x.photo ? `<a href="${esc(x.photoFull || x.photo)}" target="_blank" rel="noopener"><img src="${esc(x.photo)}" alt=""></a>` : '<span class="no-photo" aria-hidden="true"></span>'}<span>${esc(x.name)}${x.sku ? ` <small>(${esc(x.sku)})</small>` : ''}<br><span class="size-tag">Size ${esc(x.size)}</span>${x.color ? ` <span class="color-tag">${esc(x.color)}</span>` : ''}</span></li>`).join('')}
              ${(i.pack.extras || []).map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
          </div>`).join('')}
          <dl class="kv"><dt>Subtotal</dt><dd>${money(o.subtotal)}</dd><dt>Delivery</dt><dd>${o.shipping ? money(o.shipping) : 'Free'}</dd><dt><strong>Total</strong></dt><dd><strong>${money(o.total)}</strong></dd></dl>
        </div>
        ${o.notes ? `<div class="card"><h2>Customer note</h2>${esc(o.notes)}</div>` : ''}
      </div>
      <div>
        <div class="card"><h2>Emails to the customer</h2><dl class="kv">
          <dt>Thank-you email</dt><dd>${esc(mailState(cm.confirmation))}${paid ? ` <button class="btn small outline" data-cmail="confirmation">${cm.confirmation ? 'Send again' : 'Send'}</button>` : ''}</dd>
          <dt>Courier email</dt><dd>${esc(mailState(cm.shipped))}</dd>
        </dl><p class="hint">The customer’s name, order number and courier details are filled in automatically. To change the wording, go to Settings → Customer emails.</p></div>
        <div class="card stack"><h2>Payment</h2>
          <p>${pill(o.payment_status, o.payment_status)} via <strong>${esc(o.payment_method)}</strong></p>
          ${o.payment_ref ? `<p class="hint">Gateway reference: ${esc(o.payment_ref)}</p>` : ''}
        </div>
        <div class="card"><h2>Customer</h2><dl class="kv">
          <dt>Name</dt><dd>${esc(c.firstName)} ${esc(c.lastName)}</dd>
          <dt>Phone</dt><dd><a href="tel:${esc(c.phone)}">${esc(c.phone)}</a></dd>
          <dt>Email</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd>
          <dt>Address</dt><dd>${esc(c.address)}, ${esc(c.city)}${c.district ? ', ' + esc(c.district) : ''} ${esc(c.postalCode || '')}</dd>
          <dt>Placed</dt><dd>${date(o.created_at)}</dd>
          <dt>Owner email</dt><dd>${esc(mailState(o.alert_status))}</dd>
        </dl></div>
        <div class="card"><h2>Payment log</h2>${o.events.length ? o.events.map((e) => `<pre class="log">${esc(date(e.created_at))} · ${esc(e.provider)} · ${e.verified ? 'verified' : 'REJECTED'}\n${esc(e.payload)}</pre>`).join('') : '<p class="hint">No gateway callbacks yet.</p>'}</div>
      </div>
    </div>`;
  wireProgress(o, () => orderDetail(no));
  $$('[data-cmail]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { const r = await api(`/orders/${encodeURIComponent(no)}/customer-mail`, { method: 'POST', body: { kind: b.dataset.cmail } }); toast('Customer email: ' + mailState(r.status), !r.status.startsWith('sent')); orderDetail(no); }
    catch (err) { toast(err.message, true); b.disabled = false; }
  }));
  $('#mail').addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { const r = await api(`/orders/${encodeURIComponent(no)}/email`, { method: 'POST' }); toast('Email: ' + r.status, !r.status.startsWith('sent')); orderDetail(no); }
    catch (err) { toast(err.message, true); e.target.disabled = false; }
  });
}

/* ---------------- Products ---------------- */
let catCache = null;
const getCats = async (force) => (catCache = !force && catCache ? catCache : await api('/categories'));

async function products(page = 1, q = '', category = '') {
  const [r, cats] = await Promise.all([api(`/products?page=${page}&q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}`), getCats()]);
  view.innerHTML = `<div class="head"><h1>Products</h1><div class="tools"><a class="btn outline" href="/api/admin/products-export.csv">Export CSV</a><a class="btn" href="#/products/new">+ Add product</a></div></div>
    <form class="tools" id="pfilter"><input name="q" placeholder="Search name or SKU" value="${esc(q)}"><select name="category"><option value="">All categories</option>${cats.map((c) => `<option value="${esc(c.slug)}" ${c.slug === category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select><button class="btn outline">Search</button></form>
    ${r.products.length ? `<div class="table-wrap"><table><thead><tr><th></th><th>Product</th><th>Price (Rs.)</th><th>Stock</th><th>Visible</th><th>3D try-on</th><th></th></tr></thead><tbody>
      ${r.products.map((p) => `<tr data-id="${p.id}">
        <td>${p.images[0] ? `<img class="thumb" src="${esc(p.images[0].thumb)}" alt="">` : '<div class="thumb"></div>'}</td>
        <td><a href="#/products/${p.id}"><strong>${esc(p.name)}</strong></a><br><small>${esc(p.sku || '—')} · ${esc(p.category?.name || 'No category')}</small>${p.showNew || p.showBest || p.comparePrice ? `<div class="row-tags">${p.showNew ? '<span class="rt new">New arrivals</span>' : ''}${p.showBest ? '<span class="rt best">Best seller</span>' : ''}${p.comparePrice ? '<span class="rt sale">Sale</span>' : ''}</div>` : ''}</td>
        <td><input class="inline" data-f="price" type="number" step="0.01" min="1" value="${p.price / 100}"></td>
        <td><input class="inline" data-f="stock" type="number" min="0" value="${p.stock}"></td>
        <td><input type="checkbox" data-f="active" ${p.active ? 'checked' : ''} aria-label="Visible"></td>
        <td>${p.tryOnImage && p.garmentType !== 'other' ? pill('on', 'Ready') : pill('off', p.customizable ? 'Measurements only' : 'Off')}</td>
        <td><a class="btn small outline" href="#/products/${p.id}">Edit</a></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">No products found.</p>'}
    <div class="pager">${r.total} products · page ${r.page}/${r.pages} ${r.page > 1 ? '<button class="btn small outline" id="prev">Prev</button>' : ''}${r.page < r.pages ? '<button class="btn small outline" id="next">Next</button>' : ''}</div>`;
  $('#pfilter').addEventListener('submit', (e) => { e.preventDefault(); products(1, e.target.q.value, e.target.category.value); });
  $('#prev')?.addEventListener('click', () => products(page - 1, q, category));
  $('#next')?.addEventListener('click', () => products(page + 1, q, category));
  for (const input of $$('[data-f]')) input.addEventListener('change', async () => {
    const id = input.closest('tr').dataset.id, f = input.dataset.f;
    const value = f === 'active' ? input.checked : input.value;
    try {
      const prod = await api(`/products/${id}`, { method: 'PATCH', body: { [f]: value } }); toast('Saved');
      // A lower price can put it on sale: make its clothes-only picture for the homepage hanger right away.
      if (f === 'price') ensureRailCut(prod, () => {}).then((r) => { if (r?.railCut && !prod.railCut) toast('Sale hanger picture ready'); });
    } catch (e) { toast(e.message, true); }
  });
}

/** After saving: cut the garment out of the front/back try-on photos (in this browser) for the 3D fitting room. */
async function makeTryOnCuts(prod, say, force = false) {
  if (!prod || prod.garmentType === 'other') return prod;
  const jobs = [['front', prod.tryOnImage, prod.tryOnCut], ['back', prod.tryOnBack, prod.tryOnBackCut]].filter(([, src, cut]) => src && (force || !cut));
  if (!jobs.length) return prod;
  const { autoCutout } = await import('./cutout.js');
  for (const [side, src] of jobs) {
    try {
      const blob = await autoCutout(src, ({ stage, pct }) => say(`3D ${side}: ${stage} · ${Math.round(pct * 100)}%`), prod.garmentType === 'shirt' ? 'upper' : 'all');
      const fd = new FormData(); fd.append('image', blob, `${side}.webp`);
      prod = await api(`/products/${prod.id}/tryon-cut/${side}`, { method: 'POST', form: fd });
    } catch (e) { toast(`3D ${side} cut-out: ${e.message}`, true); }
  }
  toast('3D try-on ready');
  return prod;
}

// Sale items hang on the homepage rail as clothes only. The 3D cut-out already serves; if a sale item has
// none (e.g. type "Other"), cut the clothes out of its first photo now, so nothing has to be done by hand.
const cutting = new Set();
async function ensureRailCut(prod, say) {
  if (!prod?.comparePrice || prod.railCut || prod.tryOnCut || !prod.images?.[0]?.src || cutting.has(prod.id)) return prod;
  cutting.add(prod.id);
  try {
    const { autoCutout } = await import('./cutout.js');
    const blob = await autoCutout(prod.images[0].src, ({ stage, pct }) => say(`Sale rail cut-out: ${stage} · ${Math.round(pct * 100)}%`));
    const fd = new FormData(); fd.append('image', blob, 'cutout.webp');
    await api(`/settings/cutouts/${prod.id}`, { method: 'POST', form: fd });
    saleCache = null;
    return { ...prod, railCut: true };
  } catch (e) { toast(`Sale rail cut-out: ${e.message}`, true); return prod; }
  finally { cutting.delete(prod.id); }
}

// Every colour after the first gets its own clothes-only picture (the first colour uses the sale/3D cut-out),
// so "Add to bag" drops the colour the shopper chose. Made from the colour's first photo; redone when that photo changes.
const colorCutting = new Set();
async function ensureColorCuts(prod, say) {
  const raw = prod?.rawImages || [];
  const names = [...new Set(raw.map((im) => im.color).filter(Boolean))].slice(1);
  const need = names.filter((n) => prod.colorCuts?.[n]?.from !== raw.find((im) => im.color === n)?.src);
  if (!need.length || colorCutting.has(prod.id)) return prod;
  colorCutting.add(prod.id);
  try {
    const { autoCutout } = await import('./cutout.js');
    for (const name of need) {
      const src = raw.find((im) => im.color === name).src;
      try {
        const blob = await autoCutout(src, ({ stage, pct }) => say(`${name} cut-out: ${stage} · ${Math.round(pct * 100)}%`));
        const fd = new FormData(); fd.append('color', name); fd.append('image', blob, 'cutout.webp');
        prod = await api(`/products/${prod.id}/color-cut`, { method: 'POST', form: fd });
      } catch (e) { toast(`${name} cut-out: ${e.message}`, true); }
    }
    return prod;
  } finally { colorCutting.delete(prod.id); }
}
let sweptColors = false;
async function sweepColorCuts() {
  if (sweptColors) return; sweptColors = true;
  try {
    let made = 0;
    for (let page = 1, pages = 1; page <= pages; page++) {
      const r = await api(`/products?page=${page}`); pages = r.pages;
      for (const p of r.products) {
        const before = Object.keys(p.colorCuts || {}).length;
        const after = await ensureColorCuts(p, () => {});
        made += Math.max(0, Object.keys(after.colorCuts || {}).length - before);
      }
    }
    if (made) toast(`Colour pictures for the bag ready (${made})`);
  } catch { sweptColors = false; }
}

// When the admin opens, any sale item still without a clothes-only picture (added some other way, or an
// earlier cut-out was interrupted) gets one in the background, so every sale item hangs on the rail by itself.
let swept = false;
async function sweepRailCuts() {
  if (swept) return; swept = true;
  try {
    const need = (await api('/products?sale=1')).products.filter((p) => p.active && p.comparePrice && !p.railCut && !p.tryOnCut && p.images?.[0]?.src);
    if (!need.length) return;
    toast(`Making sale hanger pictures for ${need.length} item${need.length > 1 ? 's' : ''}…`);
    let made = 0;
    for (const p of need) if ((await ensureRailCut(p, () => {}))?.railCut) made++;
    if (made) toast(`Sale hanger pictures ready (${made})`);
  } catch { swept = false; }
}

async function productForm(idArg) {
  const isNew = idArg === 'new';
  const [p, cats] = await Promise.all([isNew ? null : api(`/products/${idArg}`), getCats(true)]);
  // Photos are grouped by colour. A group with no name = the product has a single colour.
  const groups = [];
  for (const im of p ? p.rawImages : []) {
    const color = im.color || '';
    let g = groups.find((x) => x.color === color);
    if (!g) groups.push(g = { color, items: [] });
    g.items.push({ ...im, existing: true });
  }
  if (!groups.length) groups.push({ color: '', items: [] });
  let tryOnItem = (p && groups.flatMap((g) => g.items).find((im) => im.tryon === p.tryOnImage)) || null;
  let backItem = (p?.tryOnBack && groups.flatMap((g) => g.items).find((im) => im.tryon === p.tryOnBack)) || null;
  view.innerHTML = `<div class="head"><h1>${isNew ? 'Add product' : 'Edit product'}</h1><div class="tools">${!isNew ? `<a class="btn outline" href="/product/${esc(p.slug)}" target="_blank">View in store ↗</a><button class="btn danger" id="del" type="button">Delete</button>` : ''}</div></div>
  <form id="pform" class="form-grid" novalidate>
    <div>
      <div class="card stack">
        <label>Product name *<input name="name" required maxlength="140" value="${esc(p?.name)}"></label>
        <div class="grid2"><label>SKU (code)<input name="sku" maxlength="40" value="${esc(p?.sku)}" placeholder="e.g. TT1023"></label>
          <label>Category<select name="categoryId"><option value="">— none —</option>${cats.map((c) => `<option value="${c.id}" ${p?.categoryId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label></div>
        <label>Description<textarea name="description" rows="7" maxlength="5000">${esc(p?.description)}</textarea></label>
        <div class="grid3"><label>Price (Rs.) *<input name="price" type="number" min="1" step="0.01" required value="${p ? p.price / 100 : ''}"></label>
          <label>Original price (Rs.)<input name="comparePrice" type="number" min="0" step="0.01" value="${p?.comparePrice ? p.comparePrice / 100 : ''}" placeholder="for sale items"></label>
          <label>Stock (ready-made)<input name="stock" type="number" min="0" value="${p?.stock ?? 0}"></label></div>
        <div class="pf-sale"><label>Sale %<input id="pf-pct" type="number" min="1" max="90" step="1" inputmode="numeric" placeholder="e.g. 20" value="${p?.comparePrice ? Math.round((1 - p.price / p.comparePrice) * 100) : ''}"></label>
          <span class="hint">Type a % to fill the sale price from the original price (rounded to Rs. 10). <button type="button" class="link" id="pf-nosale">Remove sale</button></span></div>
        <div><label>Ready-made sizes</label><div class="sizes-pick">${SIZES.map((s) => `<label><input type="checkbox" name="size" value="${s}" ${(p ? p.sizes.includes(s) : ['S', 'M', 'L', 'XL'].includes(s)) ? 'checked' : ''}> ${s}</label>`).join('')}</div>
          <label class="extra-sizes">Other sizes <span class="hint">(optional, separated by commas, e.g. 3XL, 8, 10, 12)</span><input name="extraSizes" maxlength="160" value="${esc((p?.sizes || []).filter((x) => !SIZES.includes(x)).join(', '))}"></label></div>
      </div>
      <div class="card stack"><h2>Colours &amp; photos</h2>
        <p class="hint">Add the photos for each colour of this design (front, back, details). Shoppers pick a colour on the product page and see only that colour's photos. The first photo of each colour is its colour button. <b>One colour only?</b> Leave the colour name empty.</p>
        <div id="groups" class="cgroups"></div>
        <div><button type="button" class="btn outline" id="add-group">+ Add another colour</button></div>
        <p class="hint">Drag photos onto a colour box or click <b>Add photos</b>. Use ← → to change the order. The photo marked <b>3D</b> is used in the 3D try-on — choose a clear front photo on a plain background. JPG, PNG or WebP, up to 25 MB each, 20 new photos per save.</p>
      </div>
      <div class="card stack"><h2>Fabrics</h2>
        <p class="hint">Cloth you have for this design but haven’t sewn yet. Shoppers see these under the product and can order the design made in one of them (made to order, ready-made stock is not used). Add a clear, close photo of each fabric — they are kept sharp so they can be shown on the model later.</p>
        <div id="fab-box">${isNew ? '<p class="hint"><b>Save the product first</b>, then add its fabrics here.</p>' : ''}</div>
      </div>
    </div>
    <div>
      <div class="card stack"><h2>Custom size &amp; 3D fitting</h2>
        <label class="check"><input type="checkbox" name="customizable" ${p ? (p.customizable ? 'checked' : '') : 'checked'}> Offer custom (made-to-measure) size</label>
        <label>Garment type for 3D try-on<select name="garmentType">
          <option value="dress" ${p?.garmentType === 'dress' || !p ? 'selected' : ''}>Dress / frock</option>
          <option value="shirt" ${p?.garmentType === 'shirt' ? 'selected' : ''}>Top / blouse / shirt</option>
          <option value="other" ${p?.garmentType === 'other' ? 'selected' : ''}>Other (no 3D preview, measurements only)</option></select></label>
        <div class="grid2"><label>Length, shoulder to hem (cm)<input name="garmentLength" type="number" min="30" max="180" value="${p?.garmentLength ?? ''}"></label>
          <label>Sleeve length (cm)<input name="sleeveLength" type="number" min="0" max="90" value="${p?.sleeveLength ?? ''}"></label></div>
        <label>3D shape (closest style)<select name="garmentStyle" id="garment-style"></select></label>
        <div class="tryon-cuts" id="tryon-cuts"></div>
        <p class="hint">Mark a clear <b>front</b> photo with <b>3D</b> and, if the back has a design, a <b>back</b> photo with <b>Back</b>. When you save, the garment is cut out of those photos automatically (tops only for shirts, the whole frock for dresses), so the 3D fitting room shows its real colours and prints.</p>
      </div>
      <div class="card stack"><h2>Size guide image</h2>
        <p class="hint">A measurement chart for <b>this design only</b> (photo or image of its sizes). Shoppers see it when they tap <b>Size guide</b> on the product page. No image? The standard size chart is shown. JPG, PNG or WebP, at least 300px wide, up to 25 MB.</p>
        <div class="sg-box" id="sg-box"></div>
        <input type="file" id="sg-file" accept="image/jpeg,image/png,image/webp" hidden>
      </div>
      <div class="card stack"><h2>Show on homepage</h2>
        <p class="hint">Tick to pin this product to the front of a homepage row. The rest of the row fills by itself (newest items / most sold), so nothing else drops out.</p>
        <label class="check"><input type="checkbox" name="showNew" ${p?.showNew ? 'checked' : ''}> New arrivals</label>
        <label class="check"><input type="checkbox" name="showBest" ${p?.showBest ? 'checked' : ''}> Best sellers</label>
        <p class="hint"><b>Sale:</b> shown in the sale automatically when <b>Original price</b> is higher than the price. <b>Category:</b> choose it at the top of this page.</p>
      </div>
      <div class="card stack"><h2>Visibility</h2>
        <label class="check"><input type="checkbox" name="active" ${p ? (p.active ? 'checked' : '') : 'checked'}> Visible in store</label>
        <label class="check"><input type="checkbox" name="featured" ${p?.featured ? 'checked' : ''}> Featured (shown first)</label>
      </div>
      <p class="err" id="perr" hidden></p>
      <button class="btn" type="submit" id="psave">${isNew ? 'Create product' : 'Save changes'}</button>
    </div>
  </form>`;

  const MAX_NEW = 20, MAX_TOTAL = 30;
  const allItems = () => groups.flatMap((g) => g.items);
  const newCount = () => allItems().filter((im) => im.file).length;
  function addFiles(g, list) {
    for (const file of list) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast(`${file.name}: use JPG, PNG or WebP`, true); continue; }
      if (file.size > MAX_FILE) { toast(`${file.name} is over 25 MB`, true); continue; }
      if (batchBytes(allItems().filter((im) => im.file).map((im) => im.file)) + file.size > MAX_BATCH) { toast('That is a lot of large photos for one save. Save now, then add the rest.', true); break; }
      if (newCount() >= MAX_NEW) { toast(`Up to ${MAX_NEW} new photos per save — save, then add more.`, true); break; }
      if (allItems().length >= MAX_TOTAL) { toast(`A product can have up to ${MAX_TOTAL} photos.`, true); break; }
      g.items.push({ file, url: URL.createObjectURL(file) });
    }
    renderGroups();
  }
  function renderGroups() {
    if (!tryOnItem || !allItems().includes(tryOnItem)) tryOnItem = allItems()[0] || null;
    if (backItem && (!allItems().includes(backItem) || backItem === tryOnItem)) backItem = null;
    const many = groups.length > 1;
    $('#groups').innerHTML = groups.map((g, gi) => `<div class="cgroup" data-g="${gi}">
      <div class="cgroup-head">
        <input class="cname" data-name="${gi}" maxlength="40" value="${esc(g.color)}" placeholder="${many ? 'Colour name, e.g. Red *' : 'Colour name (optional), e.g. Red'}" aria-label="Colour name">
        <span class="hint">${g.items.length} photo${g.items.length === 1 ? '' : 's'}</span>
        ${many ? `<span class="cgroup-tools"><button type="button" class="icon" data-gmove="${gi}:-1" title="Move colour up" ${gi ? '' : 'disabled'}>↑</button><button type="button" class="icon" data-gmove="${gi}:1" title="Move colour down" ${gi < groups.length - 1 ? '' : 'disabled'}>↓</button><button type="button" class="icon danger" data-grm="${gi}" title="Remove this colour">Remove</button></span>` : ''}
      </div>
      <div class="images drop-zone" data-drop="${gi}">
        ${g.items.map((im, i) => `<div class="img-tile ${im === tryOnItem ? 'tryon' : ''}"><img src="${esc(im.thumb || im.url)}" alt="">${im === tryOnItem ? '<span class="tag">3D</span>' : ''}${im === backItem ? '<span class="tag back">Back</span>' : ''}${i === 0 && g.color ? '<span class="tag main">Swatch</span>' : ''}${im.file ? '<span class="tag new">New</span>' : ''}
          <div class="bar"><button type="button" data-mv="${gi}:${i}:-1" title="Move left" ${i ? '' : 'disabled'}>←</button><button type="button" data-mv="${gi}:${i}:1" title="Move right" ${i < g.items.length - 1 ? '' : 'disabled'}>→</button><button type="button" data-try="${gi}:${i}" title="Front photo for 3D try-on">3D</button><button type="button" data-back="${gi}:${i}" title="Back photo for 3D try-on (click again to clear)">B</button><button type="button" data-rm="${gi}:${i}" title="Remove photo">✕</button></div></div>`).join('')}
        <label class="add-tile"><input type="file" data-files="${gi}" accept="image/jpeg,image/png,image/webp" multiple hidden><span>+</span>Add photos</label>
      </div>
    </div>`).join('');
    const at = (v) => v.split(':').map(Number);
    $$('[data-name]').forEach((inp) => inp.oninput = () => {
      groups[+inp.dataset.name].color = inp.value.trim();
      const first = $(`[data-g="${inp.dataset.name}"] .img-tile`);
      if (first) { const tag = $('.tag.main', first); if (inp.value.trim() && !tag) first.insertAdjacentHTML('beforeend', '<span class="tag main">Swatch</span>'); else if (!inp.value.trim()) tag?.remove(); }
    });
    $$('[data-files]').forEach((inp) => inp.onchange = () => { addFiles(groups[+inp.dataset.files], [...inp.files]); });
    $$('[data-drop]').forEach((z) => {
      z.ondragover = (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); z.classList.add('over'); } };
      z.ondragleave = () => z.classList.remove('over');
      z.ondrop = (e) => { e.preventDefault(); z.classList.remove('over'); addFiles(groups[+z.dataset.drop], [...e.dataTransfer.files]); };
    });
    $$('[data-mv]').forEach((b) => b.onclick = () => {
      const [gi, i, d] = at(b.dataset.mv), list = groups[gi].items, j = i + d;
      if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]]; renderGroups();
    });
    $$('[data-try]').forEach((b) => b.onclick = () => { const [gi, i] = at(b.dataset.try); tryOnItem = groups[gi].items[i]; renderGroups(); });
    $$('[data-back]').forEach((b) => b.onclick = () => { const [gi, i] = at(b.dataset.back), it = groups[gi].items[i]; backItem = backItem === it || it === tryOnItem ? null : it; renderGroups(); });
    $$('[data-rm]').forEach((b) => b.onclick = () => {
      const [gi, i] = at(b.dataset.rm), [im] = groups[gi].items.splice(i, 1);
      if (im.url) URL.revokeObjectURL(im.url);
      renderGroups();
    });
    $$('[data-gmove]').forEach((b) => b.onclick = () => {
      const [gi, d] = at(b.dataset.gmove), j = gi + d;
      if (j < 0 || j >= groups.length) return;
      [groups[gi], groups[j]] = [groups[j], groups[gi]]; renderGroups();
    });
    $$('[data-grm]').forEach((b) => b.onclick = () => {
      const g = groups[+b.dataset.grm];
      if (g.items.length && !confirm(`Remove the colour "${g.color || 'unnamed'}" and its ${g.items.length} photo(s)?`)) return;
      g.items.forEach((im) => im.url && URL.revokeObjectURL(im.url));
      groups.splice(+b.dataset.grm, 1);
      if (!groups.length) groups.push({ color: '', items: [] });
      renderGroups();
    });
  }
  renderGroups();
  const STYLE_NAMES = {
    dress: [['shift', 'Sleeveless / A-line frock'], ['tee-short', 'Short sleeves · round neck'], ['tee-three-quarter', '¾ sleeves · round neck'], ['tee-long', 'Long sleeves · round neck'], ['sleeved-short', 'Short sleeves · collar'], ['sleeved-three-quarter', '¾ sleeves · collar'], ['sleeved-long', 'Long sleeves · collar']],
    shirt: [['crew', 'T-shirt / round neck'], ['polo', 'Collar / shirt / polo'], ['long', 'Long-sleeve top']],
  };
  const styleSel = $('#garment-style'), typeSel = $('[name=garmentType]');
  const fillStyles = () => {
    const list = STYLE_NAMES[typeSel.value] || [];
    styleSel.innerHTML = `<option value="">Automatic</option>${list.map(([v, l]) => `<option value="${v}" ${p?.garmentStyle === v ? 'selected' : ''}>${l}</option>`).join('')}`;
    styleSel.disabled = !list.length;
  };
  fillStyles(); typeSel.addEventListener('change', fillStyles);
  const cutsBox = $('#tryon-cuts');
  const showCuts = (prod) => {
    const tile = (c, label) => (c ? `<figure><img src="${esc(c.src)}" alt=""><figcaption>${label}</figcaption></figure>` : '');
    cutsBox.innerHTML = (prod?.tryOnCut || prod?.tryOnBackCut ? `${tile(prod.tryOnCut, '3D front')}${tile(prod.tryOnBackCut, '3D back')}` : '')
      + (prod?.id && prod.tryOnImage && prod.garmentType !== 'other' ? '<button type="button" class="btn small outline" id="remake-cuts">Make 3D cut-outs again</button>' : '');
    const again = $('#remake-cuts');
    if (again) again.onclick = async () => {
      again.disabled = true;
      const done = await makeTryOnCuts(prod, (msg) => { again.textContent = msg; }, true);
      if (done) showCuts(done);
    };
  };
  showCuts(p);
  if (!isNew) fabricsEditor(p);
  // Size guide image: chosen here, uploaded (or removed) right after the product is saved.
  let sgFile = null, sgUrl = null, sgRemove = false;
  const renderSg = () => {
    const src = sgUrl || (!sgRemove && p?.sizeGuide?.src) || '';
    $('#sg-box').innerHTML = (src ? `<a class="sg-prev" href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="Size guide">${sgFile ? '<span class="tag new">New · save to upload</span>' : ''}</a>` : '<p class="sg-empty">No size guide image. The standard chart is shown.</p>')
      + `<div class="tools"><button type="button" class="btn small outline" id="sg-pick">${src ? 'Change image' : 'Upload image'}</button>${src ? '<button type="button" class="btn small outline" id="sg-rm">Remove</button>' : ''}</div>`;
    $('#sg-pick').onclick = () => $('#sg-file').click();
    const rm = $('#sg-rm');
    if (rm) rm.onclick = () => { if (sgUrl) URL.revokeObjectURL(sgUrl); sgFile = sgUrl = null; sgRemove = !!p?.sizeGuide; renderSg(); };
  };
  $('#sg-file').addEventListener('change', (ev) => {
    const file = ev.target.files[0]; ev.target.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast('Use a JPG, PNG or WebP image', true); return; }
    if (file.size > MAX_FILE) { toast('Image is over 25 MB', true); return; }
    if (sgUrl) URL.revokeObjectURL(sgUrl);
    sgFile = file; sgUrl = URL.createObjectURL(file); sgRemove = false; renderSg();
  });
  renderSg();
  $('#add-group').addEventListener('click', () => {
    groups.push({ color: '', items: [] }); renderGroups();
    $(`[data-name="${groups.length - 1}"]`)?.focus();
  });

  $('#del')?.addEventListener('click', async () => {
    if (!confirm(`Delete "${p.name}" permanently? Past orders keep their details.`)) return;
    try { await api(`/products/${p.id}`, { method: 'DELETE' }); toast('Deleted'); location.hash = '#/products'; }
    catch (e) { toast(e.message, true); }
  });

  // Sale %: keeps the original price in "Original price" and works the sale price out from it.
  {
    const pf = $('#pform');
    const original = () => { const pr = Number(pf.price.value) || 0, cp = Number(pf.comparePrice.value) || 0; return Math.round((cp > pr ? cp : pr) * 100); };
    $('#pf-pct').addEventListener('input', (e) => {
      const P = Number(e.target.value), orig = original();
      if (!Number.isInteger(P) || P < 1 || P > 90 || !orig) return;
      const np = salePriceOf(orig, P, 10);
      if (np) { pf.comparePrice.value = orig / 100; pf.price.value = np / 100; }
    });
    $('#pf-nosale').addEventListener('click', () => {
      const pr = Number(pf.price.value) || 0, cp = Number(pf.comparePrice.value) || 0;
      if (cp > pr) pf.price.value = cp;
      pf.comparePrice.value = ''; $('#pf-pct').value = '';
      toast('Sale removed — press Save to keep it.');
    });
  }

  $('#pform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, err = $('#perr'); err.hidden = true;
    if (!f.name.value.trim() || !f.price.value) { err.textContent = 'Name and price are required.'; err.hidden = false; return; }
    const fd = new FormData();
    for (const k of ['name', 'sku', 'categoryId', 'description', 'price', 'comparePrice', 'stock', 'garmentType', 'garmentStyle', 'garmentLength', 'sleeveLength']) fd.append(k, f[k].value);
    fd.append('sizes', [...$$('[name=size]:checked', f).map((c) => c.value), ...f.extraSizes.value.split(',').map((x) => x.trim()).filter(Boolean)].join(','));
    for (const k of ['customizable', 'active', 'featured', 'showNew', 'showBest']) fd.append(k, f[k].checked ? 'true' : 'false');
    // Colours: with more than one colour, every colour needs a unique name and at least one photo.
    const used = groups.filter((g) => g.items.length || g.color);
    if (used.length > 1) {
      const names = used.map((g) => g.color.toLowerCase());
      if (names.some((x) => !x)) { err.textContent = 'Give every colour a name (e.g. Red, Black).'; err.hidden = false; return; }
      if (new Set(names).size !== names.length) { err.textContent = 'Two colours have the same name.'; err.hidden = false; return; }
    }
    const empty = used.find((g) => !g.items.length);
    if (empty) { err.textContent = `Add photos for the colour "${empty.color}" or remove it.`; err.hidden = false; return; }
    const meta = [], uploads = [];
    for (const g of used) for (const im of g.items) {
      if (im.file) { meta.push({ file: uploads.length, color: g.color }); uploads.push(im); } else meta.push({ src: im.src, color: g.color });
    }
    const flat = used.flatMap((g) => g.items);
    fd.append('imageMeta', JSON.stringify(meta));
    fd.append('tryOnIndex', String(Math.max(0, flat.indexOf(tryOnItem))));
    fd.append('tryOnBackIndex', String(backItem ? flat.indexOf(backItem) : -1));
    for (const im of uploads) fd.append('images', im.file, im.file.name);
    const btn = $('#psave'); btn.disabled = true; btn.textContent = uploads.length ? `Uploading ${uploads.length} photo${uploads.length === 1 ? '' : 's'}…` : 'Saving…';
    try {
      let saved = await api(isNew ? '/products' : `/products/${p.id}`, { method: isNew ? 'POST' : 'PUT', form: fd });
      uploads.forEach((im) => URL.revokeObjectURL(im.url));
      if (sgFile) {
        btn.textContent = 'Uploading size guide…';
        const sf = new FormData(); sf.append('image', sgFile, sgFile.name);
        try { saved = await api(`/products/${saved.id}/size-guide`, { method: 'POST', form: sf }); URL.revokeObjectURL(sgUrl); }
        catch (e3) { toast(`Size guide: ${e3.message}`, true); }
      } else if (sgRemove) saved = await api(`/products/${saved.id}/size-guide`, { method: 'DELETE' });
      toast('Saved');
      saved = await makeTryOnCuts(saved, (msg) => { btn.textContent = msg; }) || saved;
      saved = await ensureRailCut(saved, (msg) => { btn.textContent = msg; });
      saved = await ensureColorCuts(saved, (msg) => { btn.textContent = msg; });
      if (isNew) location.hash = `#/products/${saved.id}`; else productForm(String(saved.id));
    } catch (e2) { err.textContent = e2.message; err.hidden = false; btn.disabled = false; btn.textContent = 'Save'; }
  });
}

/* Fabrics of one product: each change is saved straight away. */
function fabricsEditor(p) {
  const box = $('#fab-box');
  let list = p.fabrics || [];
  let busy = false;
  const run = async (fn) => {
    if (busy) return; busy = true;
    try { list = (await fn()).fabrics || []; draw(); } catch (e) { toast(e.message, true); } finally { busy = false; }
  };
  function draw() {
    box.innerHTML = `${list.length ? `<div class="fab-list">${list.map((f, n) => `<div class="fab-row" data-fid="${esc(f.id)}">
        <a href="${esc(f.src)}" target="_blank" rel="noopener" class="fab-sw"><img src="${esc(f.thumb)}" alt=""></a>
        <input value="${esc(f.name)}" maxlength="60" aria-label="Fabric name" data-name>
        <div class="fab-acts"><button type="button" class="btn small outline" data-mv="-1" ${n ? '' : 'disabled'} aria-label="Move up">↑</button><button type="button" class="btn small outline" data-mv="1" ${n < list.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button><button type="button" class="btn small danger" data-rm>Remove</button></div>
      </div>`).join('')}</div>` : '<p class="hint">No fabrics yet.</p>'}
      <div class="fab-add">
        <label>New fabric name<input id="fab-name" maxlength="60" placeholder="e.g. Blue floral cotton"></label>
        <label class="btn outline">Choose photo &amp; add<input type="file" id="fab-file" accept="image/jpeg,image/png,image/webp" hidden></label>
      </div>`;
    $$('.fab-row', box).forEach((row) => {
      const id = encodeURIComponent(row.dataset.fid);
      const name = $('[data-name]', row);
      const original = name.value;
      name.addEventListener('change', () => {
        if (name.value.trim() === original) return;
        run(() => api(`/products/${p.id}/fabrics/${id}`, { method: 'PUT', body: { name: name.value } })).then(() => toast('Fabric name saved'));
      });
      $$('[data-mv]', row).forEach((b) => b.addEventListener('click', () => run(() => api(`/products/${p.id}/fabrics/${id}`, { method: 'PUT', body: { move: +b.dataset.mv } }))));
      $('[data-rm]', row).addEventListener('click', () => {
        if (confirm(`Remove the fabric "${original}"?`)) run(() => api(`/products/${p.id}/fabrics/${id}`, { method: 'DELETE' }));
      });
    });
    $('#fab-file').addEventListener('change', (ev) => {
      const file = ev.target.files[0]; ev.target.value = '';
      if (!file) return;
      const nm = $('#fab-name').value.trim();
      if (!nm) { toast('Type the fabric name first', true); $('#fab-name').focus(); return; }
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast('Use a JPG, PNG or WebP image', true); return; }
      if (file.size > MAX_FILE) { toast('Image is over 25 MB', true); return; }
      const fd = new FormData(); fd.append('name', nm); fd.append('image', file, file.name);
      toast('Uploading fabric…');
      run(() => api(`/products/${p.id}/fabrics`, { method: 'POST', form: fd })).then(() => { if (list.some((f) => f.name === nm)) toast('Fabric added'); });
    });
  }
  draw();
}

/* ---------------- Bulk import ---------------- */
function importView() {
  view.innerHTML = `<h1>Bulk import</h1>
    <div class="card stack"><h2>1. Import products from CSV</h2>
      <p class="hint">Columns: <code>sku,name,category,price,compare_price,sizes,stock,description,garment_type,garment_length,sleeve_length,featured,active</code>. Sizes separated by <code>|</code> (e.g. <code>S|M|L</code>). Rows with an existing SKU are updated. Tip: export the current list first and use it as a template.</p>
      <div class="tools"><a class="btn outline" href="/api/admin/products-export.csv">Download current products CSV</a></div>
      <label>CSV file<input type="file" id="csv" accept=".csv,text/csv"></label>
      <button class="btn" id="do-csv">Import CSV</button>
      <pre class="log" id="csv-out" hidden></pre>
    </div>
    <div class="card stack"><h2>2. Upload images by SKU</h2>
      <p class="hint">Name files after the product SKU: <code>TT1023.jpg</code>, <code>TT1023-2.jpg</code>, <code>TT1023-3.jpg</code>. Up to 60 images per upload. Images are added in number order; the first image becomes the 3D try-on photo if none is set.</p>
      <label>Images<input type="file" id="bulk" accept="image/jpeg,image/png,image/webp" multiple></label>
      <button class="btn" id="do-bulk">Upload images</button>
      <pre class="log" id="bulk-out" hidden></pre>
    </div>
    <div class="card"><h2>Moving products from Facebook</h2><p class="hint">Download the product photos from the Facebook page (Photos → album → download), rename each file with its SKU, list the products in the CSV, import the CSV, then upload the images here.</p></div>`;
  $('#do-csv').addEventListener('click', async (e) => {
    const file = $('#csv').files[0]; if (!file) return toast('Choose a CSV file', true);
    const fd = new FormData(); fd.append('file', file);
    e.target.disabled = true;
    try { const r = await api('/products/import', { method: 'POST', form: fd }); const out = $('#csv-out'); out.hidden = false; out.textContent = `Created: ${r.created}\nUpdated: ${r.updated}\n${r.errors.length ? 'Problems:\n' + r.errors.join('\n') : 'No problems.'}`; catCache = null; }
    catch (err) { toast(err.message, true); } finally { e.target.disabled = false; }
  });
  $('#do-bulk').addEventListener('click', async (e) => {
    const files = [...$('#bulk').files]; if (!files.length) return toast('Choose images', true);
    if (files.length > 60) return toast('Max 60 images per upload', true);
    if (files.some((f) => f.size > MAX_FILE)) return toast(`${files.find((f) => f.size > MAX_FILE).name} is over 25 MB`, true);
    if (batchBytes(files) > MAX_BATCH) return toast('These photos are too large to send at once. Upload them in smaller groups.', true);
    const fd = new FormData(); files.forEach((f) => fd.append('images', f, f.name));
    e.target.disabled = true; e.target.textContent = 'Uploading…';
    try { const r = await api('/products/bulk-images', { method: 'POST', form: fd }); const out = $('#bulk-out'); out.hidden = false; out.textContent = `Attached: ${r.attached}\n${r.errors.length ? 'Problems:\n' + r.errors.join('\n') : 'No problems.'}`; }
    catch (err) { toast(err.message, true); } finally { e.target.disabled = false; e.target.textContent = 'Upload images'; }
  });
}

/* ---------------- Categories ---------------- */
const HOME_CATS = ['dresses', 'tops-blouses', 'party-dresses', 'co-ord-sets', 'kurtas-kurtis'];
async function categories() {
  const [cats, s] = await Promise.all([getCats(true), api('/settings')]);
  const imgs = s.catImages || {};
  const photo = (c) => {
    const own = imgs[c.slug]?.src, builtIn = HOME_CATS.includes(c.slug) ? `/img/categories/cat-${c.slug}.webp?v=5` : '';
    const src = own || builtIn;
    return `<div class="cat-photo">${src ? `<img src="${esc(src)}" alt="" width="48" height="72">` : '<span class="hint">-</span>'}
      <label class="btn small outline"><span>${own ? 'Change' : 'Upload'}</span><input type="file" accept="image/jpeg,image/png,image/webp" data-cat-img hidden></label>
      ${own ? '<button class="btn small outline" type="button" data-cat-img-off>Use built-in</button>' : ''}</div>`;
  };
  view.innerHTML = `<h1>Categories</h1>
    <p class="hint"><b>Homepage photo</b> is the tall picture in the <b>Shop by category</b> panels (Dresses, Tops &amp; Blouses, Party Dresses, Co-ord Sets). Use a portrait photo (about 2:3, e.g. 1200x1800) with the model's head near the top; JPG, PNG or WebP up to 25 MB.</p>
    <form class="tools card" id="cform"><input name="name" placeholder="New category name" required maxlength="60"><input name="sort" type="number" placeholder="Order" value="${cats.length}"><button class="btn">Add</button></form>
    <div class="table-wrap"><table><thead><tr><th>Name</th><th>Order</th><th>Products</th><th>Homepage photo</th><th></th></tr></thead><tbody>
    ${cats.map((c) => `<tr data-id="${c.id}"><td><input data-k="name" value="${esc(c.name)}" maxlength="60"></td><td><input data-k="sort" type="number" class="inline" value="${c.sort}"></td><td>${c.count}</td><td>${photo(c)}</td><td><button class="btn small outline" data-save>Save</button> <button class="btn small danger" data-del>Delete</button></td></tr>`).join('')}
    </tbody></table></div>`;
  for (const inp of $$('[data-cat-img]')) inp.addEventListener('change', async () => {
    const f = inp.files[0]; if (!f) return;
    if (f.size > MAX_FILE) return toast(`${f.name} is over 25 MB`, true);
    const fd = new FormData(); fd.append('image', f);
    inp.closest('label').querySelector('span').textContent = 'Uploading...';
    try { await api(`/categories/${inp.closest('tr').dataset.id}/image`, { method: 'POST', form: fd }); toast('Homepage photo saved'); categories(); }
    catch (e) { toast(e.message, true); categories(); }
  });
  for (const b of $$('[data-cat-img-off]')) b.onclick = async () => {
    if (!confirm('Remove your photo and use the built-in one?')) return;
    try { await api(`/categories/${b.closest('tr').dataset.id}/image`, { method: 'DELETE' }); toast('Removed'); categories(); } catch (e) { toast(e.message, true); }
  };
  $('#cform').addEventListener('submit', async (e) => { e.preventDefault(); try { await api('/categories', { method: 'POST', body: { name: e.target.name.value, sort: +e.target.sort.value } }); toast('Added'); categories(); } catch (err) { toast(err.message, true); } });
  for (const tr of $$('tr[data-id]')) {
    $('[data-save]', tr).onclick = async () => { try { await api(`/categories/${tr.dataset.id}`, { method: 'PUT', body: { name: $('[data-k=name]', tr).value, sort: +$('[data-k=sort]', tr).value } }); toast('Saved'); } catch (e) { toast(e.message, true); } };
    $('[data-del]', tr).onclick = async () => { if (!confirm('Delete this category? Products stay but lose this category.')) return; try { await api(`/categories/${tr.dataset.id}`, { method: 'DELETE' }); categories(); } catch (e) { toast(e.message, true); } };
  }
}

/* ---------------- Customers ---------------- */
async function customersView(q = '') {
  const { customers } = await api(`/customers?q=${encodeURIComponent(q)}`);
  view.innerHTML = `<h1>Customers</h1>
    <p class="hint">Shoppers who created an account. If someone forgets their password, check it is really them (e.g. on WhatsApp from the number on their orders), then send them a reset link. Links work once and expire in 24 hours.</p>
    <form class="tools card" id="cust-search"><input name="q" type="search" placeholder="Search email or name" value="${esc(q)}" maxlength="80"><button class="btn">Search</button></form>
    <div class="table-wrap"><table><thead><tr><th>Email</th><th>Name</th><th>Orders</th><th>Joined</th><th></th></tr></thead><tbody>
    ${customers.length ? customers.map((c) => `<tr><td>${esc(c.email)}</td><td>${esc(c.name)}</td><td>${c.orders}</td><td>${esc(date(c.created_at))}</td><td><button class="btn small outline" data-reset="${esc(c.email)}">Password reset link</button></td></tr>`).join('') : '<tr><td colspan="5" class="empty">No customer accounts yet.</td></tr>'}
    </tbody></table></div>
    <div class="card" id="reset-out" hidden><p><strong>Reset link</strong> — send this to the customer only. It works once, for 24 hours.</p><input id="reset-link" readonly><button class="btn small" id="reset-copy" type="button">Copy</button></div>`;
  $('#cust-search').addEventListener('submit', (e) => { e.preventDefault(); customersView(e.target.q.value.trim()); });
  for (const b of $$('[data-reset]')) b.onclick = async () => {
    if (!confirm(`Create a password reset link for ${b.dataset.reset}?`)) return;
    try {
      const { link } = await api('/customers/reset-link', { method: 'POST', body: { email: b.dataset.reset } });
      $('#reset-out').hidden = false; $('#reset-link').value = link; $('#reset-link').select();
    } catch (e) { toast(e.message, true); }
  };
  $('#reset-copy').onclick = async () => { try { await navigator.clipboard.writeText($('#reset-link').value); toast('Copied'); } catch { $('#reset-link').select(); } };
}

/* ---------------- Settings ---------------- */
/* ---------- Sale lookbook editor (inside Settings) ---------- */
let saleCache = null;
/* Women menu pictures (Settings). Defaults match the storefront's built-in tiles (public/js/common.js). */
const MENU_TILE_DEFAULTS = [
  { src: '/img/menu/new-arrivals.webp?v=3', label: 'New arrivals', link: '/shop?sort=newest' },
  { src: '/img/menu/tops.webp?v=3', label: 'Tops & blouses', link: '/shop?category=tops-blouses' },
  { src: '/img/menu/dresses.webp?v=3', label: 'Dresses', link: '/shop?category=dresses' },
];
function wireMenuTiles(s) {
  const grid = $('#mt-grid'); if (!grid) return;
  let tiles = [0, 1, 2].map((i) => (Array.isArray(s.menuTiles) && s.menuTiles[i]) || null);
  const paint = () => {
    grid.innerHTML = MENU_TILE_DEFAULTS.map((d, i) => {
      const t = tiles[i] || {};
      return `<div class="mt-slot" data-slot="${i}">
        <div class="mt-ph"><img src="${esc(t.src || d.src)}" alt=""></div>
        <div class="mt-head"><b>Picture ${i + 1}</b>${tiles[i] ? '<span class="rt ok">Changed</span>' : '<span class="rt">Original</span>'}</div>
        <label>New picture<input type="file" class="mt-file" accept="image/jpeg,image/png,image/webp"></label>
        <label>Label<input class="mt-label" maxlength="40" value="${esc(t.label || '')}" placeholder="${esc(d.label)}"></label>
        <label>Link<input class="mt-link" maxlength="200" value="${esc(t.link || '')}" placeholder="${esc(d.link)}"></label>
        <div class="tools"><button type="button" class="btn small mt-save">Save</button>${tiles[i] ? '<button type="button" class="btn small outline mt-reset">Reset</button>' : ''}</div>
      </div>`;
    }).join('');
    $$('.mt-slot', grid).forEach((el) => {
      const i = +el.dataset.slot;
      $('.mt-file', el).addEventListener('change', (e) => { const f = e.target.files[0]; if (f) $('.mt-ph img', el).src = URL.createObjectURL(f); });
      $('.mt-save', el).addEventListener('click', async (e) => {
        const f = $('.mt-file', el).files[0];
        if (f && f.size > MAX_FILE) return toast(`${f.name} is over 25 MB`, true);
        const fd = new FormData(); if (f) fd.append('image', f);
        fd.append('label', $('.mt-label', el).value.trim()); fd.append('link', $('.mt-link', el).value.trim());
        e.target.disabled = true; e.target.textContent = f ? 'Uploading…' : 'Saving…';
        try { const r = await api(`/settings/menu-tiles/${i}`, { method: 'POST', form: fd }); tiles = r.menuTiles; toast(`Picture ${i + 1} saved`); paint(); }
        catch (err) { toast(err.message, true); e.target.disabled = false; e.target.textContent = 'Save'; }
      });
      $('.mt-reset', el)?.addEventListener('click', async () => {
        if (!confirm(`Bring back the original picture ${i + 1}?`)) return;
        try { const r = await api(`/settings/menu-tiles/${i}`, { method: 'DELETE' }); tiles = r.menuTiles; toast(`Picture ${i + 1} reset`); paint(); }
        catch (err) { toast(err.message, true); }
      });
    });
  };
  paint();
}

async function wireLooks(s) {
  const looks = Array.isArray(s.looks) ? s.looks : [];
  const list = $('#looks-list'), ed = $('#look-editor');
  const sale = async () => (saleCache ||= (await api('/products?sale=1')).products);
  const byId = new Map((looks.length ? await sale() : []).map((p) => [p.id, p]));
  const thumbOf = (p) => p?.images?.[0]?.thumb || p?.images?.[0]?.src || '';
  list.innerHTML = looks.map((l, i) => {
    const ps = l.productIds.map((id) => byId.get(id));
    const img = l.image?.src || thumbOf(ps.find(Boolean));
    return `<div class="look-row">
      ${img ? `<img src="${esc(img)}" alt="">` : '<span class="look-noimg"></span>'}
      <div><b>Look ${i + 1}${l.title ? ` — ${esc(l.title)}` : ''}</b>
        <small>${ps.map((p, k) => (p ? esc(p.name) : `<span class="warn">item #${l.productIds[k]} is no longer on sale</span>`)).join(' · ')}</small>
        ${l.image ? '' : '<small>No look photo — the first item’s photo is used.</small>'}</div>
      <div class="look-acts">
        <button type="button" class="btn small outline" data-look-move="${i}" data-dir="up" ${i ? '' : 'disabled'} aria-label="Move up">↑</button>
        <button type="button" class="btn small outline" data-look-move="${i}" data-dir="down" ${i < looks.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>
        <button type="button" class="btn small" data-look-edit="${i}">Edit</button>
        <button type="button" class="btn small danger" data-look-del="${i}">Delete</button>
      </div></div>`;
  }).join('');
  $('#look-add').hidden = looks.length >= 8;

  async function openEditor(index) {
    const l = index === null ? { title: '', image: null, productIds: [] } : looks[index];
    ed.hidden = false; ed.innerHTML = '<p class="hint">Loading sale items…</p>';
    const items = await sale();
    const picked = new Set(l.productIds);
    ed.innerHTML = `<h3>${index === null ? 'New look' : `Edit look ${index + 1}`}</h3>
      <div class="grid2"><label>Look title (optional)<input id="look-title" maxlength="80" value="${esc(l.title)}" placeholder="e.g. Weekend brunch"></label>
        <label>Model cut-out${l.image ? ' (choose to replace)' : ''}<input type="file" id="look-file" accept="image/png,image/webp,image/jpeg"><span class="hint">Full-body photo with the background removed (transparent PNG/WebP), about 1200 × 1600 px.</span></label></div>
      ${l.image ? `<div class="look-cur"><img src="${esc(l.image.src)}" alt=""><label class="check"><input type="checkbox" id="look-rm-img"> Take this photo off the look</label></div>` : ''}
      <p class="hint">Choose 1–4 sale items in this look (<span id="look-n">${picked.size}</span> chosen). <b>Tick the item she is wearing first</b>: that is the piece that hangs on the rail while she is on the stage. If that piece is sold out or not on sale, this look is hidden until it is back.</p>
      ${items.length ? `<div class="look-pick">${items.map((p) => `<label class="pick${picked.has(p.id) ? ' on' : ''}"><input type="checkbox" value="${p.id}" ${picked.has(p.id) ? 'checked' : ''}>
        <img src="${esc(thumbOf(p))}" alt=""><span>${esc(p.name)}</span><small>${money(p.price)} <s>${money(p.comparePrice)}</s>${p.active ? '' : ' · hidden'}</small></label>`).join('')}</div>`
        : '<p class="notice">No products are on sale. Edit a product and set a “Compare at” price higher than its price.</p>'}
      <div class="look-cuts-wrap"><h4>Garment cut-outs</h4><p class="hint">Just the clothes, hanging on the rail (and dropping into the bag on <b>Add</b>). They are made <b>automatically</b> from the product photo when the product or this look is saved. Not happy with one? Press <b>Auto cut-out</b> to redo it, or upload another photo — the background and the model are removed automatically. A ready-made transparent PNG/WebP is saved as it is.</p><div id="look-cuts" class="look-cuts"></div></div>
      <div class="tools"><button type="button" class="btn" id="look-save">Save look</button><button type="button" class="btn outline" id="look-cancel">Cancel</button></div>`;
    ed.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const count = () => ed.querySelectorAll('.pick input:checked').length;
    const itemById = new Map(items.map((p) => [p.id, p]));
    let cuts = { ...(s.cutouts || {}) };
    const renderCuts = () => {
      const ids = [...ed.querySelectorAll('.pick input:checked')].map((c) => +c.value);
      $('#look-cuts').innerHTML = ids.length ? ids.map((id) => {
        const p = itemById.get(id), c = cuts[id];
        return `<div class="cut-tile" data-cut="${id}">
          <div class="cut-prev">${c ? `<img src="${esc(c.src)}" alt="">` : p?.tryOnCut ? `<img src="${esc(p.tryOnCut.src)}" alt="">` : '<span>No cut-out yet<br>(made when you save)</span>'}</div>
          <b>${esc(p?.name || `#${id}`)}</b>${!c && p?.tryOnCut ? '<small class="hint">Automatic, from the product photo</small>' : ''}
          ${p?.images?.[0]?.src ? `<button type="button" class="btn small" data-cut-auto="${id}">Auto cut-out</button>` : ''}
          <label class="btn small outline">${c ? 'Replace' : 'Upload photo'}<input type="file" accept="image/png,image/webp,image/jpeg" hidden data-cut-file="${id}"></label>
          ${c ? `<button type="button" class="btn small danger" data-cut-del="${id}">Delete</button>` : ''}
          <small class="cut-status" aria-live="polite"></small>
        </div>`;
      }).join('') : '<p class="hint">Choose items above first.</p>';
      // Any photo works: if it still has its background, the clothes are cut out automatically in this browser.
      const saveCut = async (id, source, tile) => {
        const status = $('.cut-status', tile);
        tile.classList.add('busy');
        try {
          const { autoCutout, hasTransparency } = await import('./cutout.js');
          let file = source;
          if (typeof source === 'string' || !(await hasTransparency(source))) {
            status.textContent = 'Starting…';
            file = await autoCutout(source, ({ stage, pct }) => { status.textContent = `${stage} · ${Math.round(pct * 100)}%`; });
          }
          status.textContent = 'Saving…';
          const fd = new FormData(); fd.append('image', file, 'cutout.webp');
          cuts = (await api(`/settings/cutouts/${id}`, { method: 'POST', form: fd })).cutouts || {}; s.cutouts = cuts;
          toast('Cut-out saved');
        } catch (err) { toast(err.message, true); }
        renderCuts();
      };
      $$('[data-cut-file]', ed).forEach((inp) => {
        inp.onchange = () => {
          const f = inp.files[0]; if (!f) return;
          if (f.size > MAX_FILE) return toast(`${f.name} is over 25 MB`, true);
          saveCut(+inp.dataset.cutFile, f, inp.closest('.cut-tile'));
        };
      });
      $$('[data-cut-auto]', ed).forEach((b) => {
        b.onclick = () => { const id = +b.dataset.cutAuto; saveCut(id, itemById.get(id).images[0].src, b.closest('.cut-tile')); };
      });
      $$('[data-cut-del]', ed).forEach((b) => {
        b.onclick = async () => {
          if (!confirm('Delete this garment cut-out?')) return;
          try { cuts = (await api(`/settings/cutouts/${b.dataset.cutDel}`, { method: 'DELETE' })).cutouts || {}; s.cutouts = cuts; } catch (err) { toast(err.message, true); }
          renderCuts();
        };
      });
    };
    renderCuts();
    // Keep the order items were ticked in (saved order first): the first one is the outfit in the photo.
    let order = l.productIds.filter((id) => picked.has(id));
    ed.querySelectorAll('.pick input').forEach((c) => c.addEventListener('change', () => {
      if (count() > 4) { c.checked = false; toast('Up to 4 items in a look', true); return; }
      order = order.filter((id) => id !== +c.value);
      if (c.checked) order.push(+c.value);
      c.closest('.pick').classList.toggle('on', c.checked);
      $('#look-n').textContent = count();
      renderCuts();
    }));
    $('#look-cancel').onclick = () => { ed.hidden = true; ed.innerHTML = ''; };
    $('#look-save').onclick = async (e) => {
      // Items with no clothes-only picture yet: cut them out of their product photo first.
      const missing = [...ed.querySelectorAll('.pick input:checked')].map((c) => +c.value)
        .filter((id) => !cuts[id] && !itemById.get(id)?.tryOnCut && itemById.get(id)?.images?.[0]?.src);
      if (missing.length) {
        const sb = e.currentTarget; sb.disabled = true;
        const { autoCutout } = await import('./cutout.js');
        for (const [k, id] of missing.entries()) {
          try {
            const blob = await autoCutout(itemById.get(id).images[0].src, ({ stage, pct }) => { sb.textContent = `Cut-out ${k + 1}/${missing.length}: ${stage} · ${Math.round(pct * 100)}%`; });
            const fd = new FormData(); fd.append('image', blob, 'cutout.webp');
            cuts = (await api(`/settings/cutouts/${id}`, { method: 'POST', form: fd })).cutouts || {}; s.cutouts = cuts;
          } catch (err) { toast(`${itemById.get(id).name}: ${err.message}`, true); }
        }
        sb.disabled = false; sb.textContent = 'Save look';
      }
      const checked = new Set([...ed.querySelectorAll('.pick input:checked')].map((c) => +c.value));
      const ids = [...order.filter((id) => checked.has(id)), ...[...checked].filter((id) => !order.includes(id))];
      if (!ids.length) return toast('Choose at least one sale item', true);
      const f = $('#look-file').files[0];
      if (f && f.size > MAX_FILE) return toast(`${f.name} is over 25 MB`, true);
      const fd = new FormData();
      if (index !== null) fd.append('index', index);
      fd.append('title', $('#look-title').value);
      fd.append('productIds', JSON.stringify(ids));
      if (f) fd.append('image', f);
      if ($('#look-rm-img')?.checked) fd.append('removeImage', 'true');
      e.target.disabled = true; e.target.textContent = f ? 'Uploading…' : 'Saving…';
      try { await api('/settings/looks', { method: 'POST', form: fd }); toast('Look saved'); saleCache = null; settings(); }
      catch (err) { toast(err.message, true); e.target.disabled = false; e.target.textContent = 'Save look'; }
    };
  }
  $('#look-add').onclick = () => openEditor(null);
  $$('[data-look-edit]').forEach((b) => { b.onclick = () => openEditor(+b.dataset.lookEdit); });
  $$('[data-look-move]').forEach((b) => {
    b.onclick = async () => {
      try { await api(`/settings/looks/${b.dataset.lookMove}/move`, { method: 'POST', body: { dir: b.dataset.dir } }); settings(); } catch (err) { toast(err.message, true); }
    };
  });
  $$('[data-look-del]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm(`Delete look ${+b.dataset.lookDel + 1}?`)) return;
      try { await api(`/settings/looks/${b.dataset.lookDel}`, { method: 'DELETE' }); toast('Look deleted'); settings(); } catch (err) { toast(err.message, true); }
    };
  });
}

async function settings() {
  const s = await api('/settings');
  const f = (k, label, type = 'text', hint = '') => `<label>${label}<input name="${k}" type="${type}" value="${esc(s[k])}">${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
  view.innerHTML = `<h1>Settings</h1>
  <form id="sform" class="form-grid">
    <div>
      <div class="card stack"><h2>Store</h2>${f('storeName', 'Store name')}${f('tagline', 'Tagline')}</div>
      <div class="card stack"><h2>Sale countdown</h2>
        <p class="hint">A live timer under <b>The Sale Edit</b> on the homepage (days, hours, minutes, seconds). Set when the sale ends, in Sri Lanka time. It disappears by itself when the time is up. Clear the date to hide it.</p>
        <div class="sale-end"><label>Sale ends<input type="datetime-local" name="saleEndsAt" id="sale-end" value="${esc(s.saleEndsAt || '')}"></label>
          <button type="button" class="btn small outline" id="sale-end-clear">Clear</button></div>
        <p class="hint" id="sale-end-left"></p>
      </div>
      <div class="card stack" id="snow-card"><h2>Snow</h2>
        <p class="hint">Soft snow and ice flakes falling slowly over the shop between these days (Sri Lanka time). They never cover buttons or get in the way of clicks, and are turned off for shoppers who switch off animations on their phone.</p>
        <label class="check"><input type="checkbox" id="snow-on" ${s.snow?.on ? 'checked' : ''}> Show snow on the site</label>
        <div class="grid2"><label>First day<input type="date" id="snow-from" value="${esc(s.snow?.from || '')}"></label>
          <label>Last day<input type="date" id="snow-to" value="${esc(s.snow?.to || '')}"></label></div>
        <label class="check"><input type="checkbox" id="snow-yearly" ${s.snow?.yearly ? 'checked' : ''}> Every year on these days</label>
        <label class="check"><input type="checkbox" id="snow-hat" ${s.snow?.hat !== false ? 'checked' : ''}> Santa hat on the TUUTOO logo (same days)</label>
        <div class="ann-colors" role="radiogroup" aria-label="How much snow"><span>How much</span>
          ${[['light', 'A little'], ['medium', 'More']].map(([v, n]) => `<label class="snow-amt"><input type="radio" name="snow-amount" value="${v}" ${(s.snow?.amount || 'light') === v ? 'checked' : ''}> ${n}</label>`).join('')}
        </div>
        <p class="hint" id="snow-state"></p>
      </div>
      <div class="card stack" id="ny-card"><h2>New Year fireworks</h2>
        <p class="hint">A Happy New Year welcome with fireworks, shown once when a shopper opens the site on these days (Sri Lanka time). It never shows on the bag, checkout or order pages, can be skipped at any time, and is calm (no fireworks) for shoppers who switch off animations.</p>
        <label class="check"><input type="checkbox" id="ny-on" ${s.newYear?.on ? 'checked' : ''}> Show the New Year welcome</label>
        <div class="grid2"><label>First day<input type="date" id="ny-from" value="${esc(s.newYear?.from || '')}"></label>
          <label>Last day<input type="date" id="ny-to" value="${esc(s.newYear?.to || '')}"></label></div>
        <label class="check"><input type="checkbox" id="ny-yearly" ${s.newYear?.yearly ? 'checked' : ''}> Every year on these days</label>
        <p class="hint"><a href="/?newyear=preview" target="_blank" rel="noopener">See how it looks ↗</a></p>
        <p class="hint" id="ny-state"></p>
      </div>
      <div class="card stack" id="chat-card"><h2>Shopping assistant chat</h2>
        <p class="hint">A chat button on the shop where customers can ask about products, sizes, prices, delivery and exchanges. It only reads your products and policies: it cannot see orders or customer details, and chats are not saved. It answers in English, Sinhala or Singlish.</p>
        <label class="check"><input type="checkbox" id="chat-on" ${s.chatbot?.on !== false ? 'checked' : ''}> Show the chat assistant</label>
        <p class="hint">${s._chat?.keySet ? 'The AI service is connected.' : 'Not connected yet: the AI key (GROQ_API_KEY) must be added to the server secrets. Until then the chat button stays hidden.'}</p>
      </div>
      <div class="card stack"><h2>Announcement bar</h2>
        <p class="hint">The strip that scrolls across the top of every page. Pick its colour, then add, edit, reorder or delete messages, then press <b>Save settings</b>. Delete them all to hide the strip.</p>
        <div class="ann-colors" role="radiogroup" aria-label="Bar colour"><span>Colour</span>
          ${[['black', 'Black'], ['red', 'Red'], ['yellow', 'Yellow'], ['white', 'White'], ['custom', 'Custom']].map(([v, n]) => `<label class="ann-swatch sw-${v}"><input type="radio" name="announcementColor" value="${v}" ${(s.announcementColor || 'black') === v ? 'checked' : ''}><i aria-hidden="true"></i>${n}</label>`).join('')}
        </div>
        <div class="ann-custom" id="ann-custom" hidden>
          <label class="ann-pick">Background<span><input type="color" name="announcementBg" value="${esc(s.announcementBg || '#0b0b0b')}"><code id="ann-bg-hex"></code></span></label>
          <label class="ann-pick">Text<span><input type="color" name="announcementText" value="${esc(s.announcementText || '#ffffff')}"><code id="ann-fg-hex"></code></span></label>
          <p class="hint ann-contrast" id="ann-contrast"></p>
        </div>
        <div class="ann-preview" id="ann-preview" aria-hidden="true"></div>
        <div class="ann-list" id="ann-list"></div>
        <input type="hidden" name="announcement" id="ann-value">
        <button type="button" class="btn outline small ann-add" id="ann-add">+ Add message</button>
      </div>
      <div class="card stack"><h2>Orders &amp; WhatsApp</h2>
        ${f('orderEmail', 'Order alert email', 'email', s._mail?.ready ? `Every paid order is emailed here with its PDF.${!s.orderEmail && s._mail.alertTo ? ` Empty = ${s._mail.alertTo}.` : ''}` : 'Email (SMTP) is not set up on the server yet, so alerts cannot be sent.')}
        ${f('ownerWhatsapp', 'Owner WhatsApp number', 'tel', 'Sri Lankan mobile, e.g. 0771234567. The chat button on the site and the “Send order on WhatsApp” button open it.')}
        <div class="grid3">${f('exchangeDays', 'Exchange days', 'number')}</div>
        <p class="hint">Delivery fees (standard fee, free delivery and a fee for each district) are on the <a href="#/delivery">Delivery</a> page.</p>
      </div>
      <div class="card stack" id="cmail-card"><h2>Customer emails</h2>
        <p class="next-say">Customers get 2 emails by themselves: a <b>thank-you email</b> when they pay, and a <b>courier email</b> when you hand the order to the courier. Their name, order number and the courier details are filled in automatically, so you don’t need to change anything here.</p>
        ${s._mail?.ready ? '' : '<p class="hint"><b>Email is not set up on the server yet, so these cannot be sent.</b></p>'}
        <details class="more"><summary>Change the wording of these emails (optional)</summary>
        <p class="hint">Keep the words in curly brackets as they are. They are replaced for each order, for example <code>{firstName}</code> becomes the customer’s first name. A line with <code>{trackingNo}</code> or <code>{trackingLink}</code> is left out when there is no tracking number or link.</p>
        <p class="hint">${Object.entries(s._mail?.placeholders || {}).map(([k, v]) => `<code>{${esc(k)}}</code> ${esc(v)}`).join(' · ')}</p>
        ${[['confirmation', 'Thank-you email', 'Sent by itself when the customer’s payment goes through.'], ['shipped', 'Courier email', 'Sent when you move an order to “Handed to courier” and tick “Email the customer”.']].map(([k, title, when]) => `<div class="cmail" data-kind="${k}">
          <h3>${title}</h3><p class="hint">${when}</p>
          ${k === 'confirmation' ? `<label class="check"><input type="checkbox" class="cm-on" ${s.customerMails?.[k]?.on !== false ? 'checked' : ''}> Send this email</label>` : ''}
          <label>Subject<input class="cm-subject" maxlength="160" value="${esc(s.customerMails?.[k]?.subject || '')}"></label>
          <label>Message<textarea class="cm-body" rows="12" maxlength="4000">${esc(s.customerMails?.[k]?.body || '')}</textarea></label>
          <div class="tools"><button type="button" class="btn small outline cm-preview">Preview</button><button type="button" class="btn small outline cm-test">Send a sample to me</button><button type="button" class="btn small outline cm-reset">Back to the original wording</button></div>
          <pre class="log cm-out" hidden></pre>
        </div>`).join('')}
        </details>
        <p class="hint">Customers who reply to these emails reach the <b>Email</b> in Contact below.</p>
      </div>
      <div class="card stack"><h2>Contact &amp; social</h2>
        <div class="grid2">${f('legalName', 'Registered business name', 'text', 'Exactly as on your business registration (shown on Contact, Terms and the footer; PayHere checks this).')}${f('businessReg', 'Business registration (BR) no.')}</div>
        <div class="grid2">${f('contactPhone', 'Phone')}${f('contactEmail', 'Email', 'email')}</div>${f('address', 'Business postal address', 'text', 'Full address, e.g. No. 12, Galle Road, Colombo 03')}
        ${f('facebook', 'Facebook URL', 'url')}${f('instagram', 'Instagram URL', 'url')}${f('tiktok', 'TikTok URL', 'url')}
      </div>
      <button class="btn">Save settings</button>
    </div>
    <div>
      <div class="card stack" id="menu-tiles-card"><h2>Menu pictures (Women menu)</h2>
        <p class="hint">The 3 pictures in the <b>Women</b> menu (and the phone menu). Upload a <b>portrait photo, 4:5 — e.g. 900 × 1125 px</b> (JPG, PNG or WebP, under 25 MB); it’s cropped to fit around the model. Leave a box empty to keep what’s there. <b>Reset</b> brings back the original picture.</p>
        <div class="mt-grid" id="mt-grid"></div>
      </div>
      <div class="card stack"><h2>Homepage top video / slides</h2>
        <p class="hint">Change the big picture at the top of the home page — the built-in video, or your own images and videos.</p>
        <div><a class="btn outline" href="#/hero">Open Homepage hero</a></div>
      </div>
      <div class="card stack"><h2>Homepage banner (full width)</h2>
        <p class="hint">Shown edge to edge under <b>Shop by category</b>, with the whole picture visible. <b>Desktop: 2400 × 900 px</b> (JPG, PNG or WebP, under 25 MB) — keep text and faces inside the middle 2000 × 760 px. <b>Phone (optional): 1080 × 1350 px</b>; without it the desktop image is shown smaller on phones.</p>
        ${s.banner?.src ? `<div class="banner-prev"><img src="${esc(s.banner.src)}" alt=""><small>Desktop · ${s.banner.width}×${s.banner.height}</small>${s.banner.mobileSrc ? `<img class="m" src="${esc(s.banner.mobileSrc)}" alt=""><small>Phone · ${s.banner.mobileWidth}×${s.banner.mobileHeight}</small>` : ''}</div>` : '<p class="hint">No banner yet.</p>'}
        <div class="grid2"><label>Desktop image${s.banner?.src ? ' (choose to replace)' : ''}<input type="file" id="banner-file" accept="image/jpeg,image/png,image/webp"></label>
          <label>Phone image (optional)<input type="file" id="banner-mobile" accept="image/jpeg,image/png,image/webp"></label></div>
        ${s.banner?.mobileSrc ? '<label class="check"><input type="checkbox" id="banner-rm-mobile"> Remove the phone image</label>' : ''}
        <div class="grid2"><label>Link when clicked<input id="banner-link" placeholder="/shop?category=dresses" maxlength="200" value="${esc(s.banner?.link || '')}"></label>
          <label>Image description (for accessibility)<input id="banner-alt" maxlength="160" placeholder="e.g. New season dresses" value="${esc(s.banner?.alt || '')}"></label></div>
        <div class="tools"><button type="button" class="btn" id="banner-save">${s.banner?.src ? 'Update banner' : 'Add banner'}</button>${s.banner?.src ? '<button type="button" class="btn danger" id="banner-del">Remove banner</button>' : ''}</div>
      </div>
      <div class="card stack" id="looks-card"><h2>Sale lookbook (Shop the look)</h2>
        <p class="hint">Shown on the homepage as <b>Shop the look</b>. Only <b>sale items</b> can be added (products whose “Compare at” price is higher than the price); items that go off sale or sell out are hidden automatically. For the look stage upload a <b>model cut-out</b> (background removed). The <b>clothes-only picture on the hanger is made automatically</b> from each sale item's first photo when it goes on sale (it takes about half a minute in this browser); you can still replace it with your own. ${(s.looks || []).length ? '' : '<br><b>No looks yet</b> — until you add one, the homepage groups your newest sale items three to a look.'}</p>
        <div id="looks-list" class="looks-list"></div>
        <div class="tools"><button type="button" class="btn" id="look-add">+ Add look</button></div>
        <div id="look-editor" class="look-editor" hidden></div>
      </div>
      <div class="card stack"><h2>Username &amp; password</h2>
        <p class="hint">Change your sign-in password (with an email OTP) on the Account page.</p>
        <div><a class="btn outline" href="#/account">Open Account &amp; security</a></div>
      </div>
    </div>
  </form>`;
  // Announcement bar editor: one row per message (stored as "A | B | C").
  const ANN_MAX = 8;
  const ann = String(s.announcement || '').split('|').map((m) => m.trim()).filter(Boolean);
  const annSync = () => {
    const clean = ann.map((m) => m.replace(/\|/g, '/').replace(/\s+/g, ' ').trim()).filter(Boolean);
    $('#ann-value').value = clean.join(' | ');
    $('#ann-preview').innerHTML = clean.length ? clean.map((m) => `<span>${esc(m)}</span>`).join('<i>✦</i>') : '<em>Hidden — no messages</em>';
    $('#ann-add').disabled = ann.length >= ANN_MAX;
  };
  const annRender = () => {
    $('#ann-list').innerHTML = ann.map((m, i) => `<div class="ann-row">
      <span class="ann-n">${i + 1}</span>
      <input data-i="${i}" value="${esc(m)}" maxlength="70" placeholder="e.g. NEW ARRIVALS EVERY FRIDAY" aria-label="Message ${i + 1}">
      <button type="button" class="icon-b" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up" title="Move up">↑</button>
      <button type="button" class="icon-b" data-down="${i}" ${i === ann.length - 1 ? 'disabled' : ''} aria-label="Move down" title="Move down">↓</button>
      <button type="button" class="icon-b del" data-del="${i}" aria-label="Delete message ${i + 1}" title="Delete">✕</button>
    </div>`).join('') || '<p class="hint">No messages — the strip is hidden on the site.</p>';
    annSync();
  };
  // Contrast check (WCAG) so custom colours stay readable.
  const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const annColor = () => {
    const form = $('#sform'), v = form.querySelector('input[name=announcementColor]:checked')?.value || 'black';
    const pv = $('#ann-preview'); pv.className = `ann-preview pv-${v}`;
    $('#ann-custom').hidden = v !== 'custom';
    const bg = form.elements.namedItem('announcementBg').value, fg = form.elements.namedItem('announcementText').value;
    $('#ann-bg-hex').textContent = bg.toUpperCase(); $('#ann-fg-hex').textContent = fg.toUpperCase();
    if (v === 'custom') { pv.style.setProperty('--ann-bg', bg); pv.style.setProperty('--ann-fg', fg); }
    const [a, b2] = [lum(bg), lum(fg)].sort((x, y) => y - x), ratio = (a + 0.05) / (b2 + 0.05);
    const msg = $('#ann-contrast');
    msg.textContent = ratio >= 4.5 ? `Easy to read (contrast ${ratio.toFixed(1)} : 1).` : `Hard to read (contrast ${ratio.toFixed(1)} : 1) — pick a lighter or darker text colour.`;
    msg.classList.toggle('warn', ratio < 4.5);
  };
  $('#sform').querySelectorAll('input[name=announcementColor], input[name=announcementBg], input[name=announcementText]').forEach((r) => r.addEventListener('input', annColor));
  $('#ann-list').addEventListener('input', (e) => { const i = e.target.dataset.i; if (i !== undefined) { ann[+i] = e.target.value; annSync(); } });
  $('#ann-list').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const swap = (a, c) => { [ann[a], ann[c]] = [ann[c], ann[a]]; };
    if (b.dataset.up) swap(+b.dataset.up, +b.dataset.up - 1);
    else if (b.dataset.down) swap(+b.dataset.down, +b.dataset.down + 1);
    else if (b.dataset.del) ann.splice(+b.dataset.del, 1);
    annRender();
  });
  $('#ann-add').addEventListener('click', () => {
    if (ann.length >= ANN_MAX) return;
    ann.push(''); annRender();
    const inputs = $('#ann-list').querySelectorAll('input'); inputs[inputs.length - 1]?.focus();
  });
  annRender(); annColor();

  const saleLeft = () => {
    const v = $('#sale-end').value, out = $('#sale-end-left');
    if (!v) { out.textContent = 'No countdown is shown.'; return; }
    const ms = Date.parse(`${v}:00+05:30`) - Date.now();
    if (!(ms > 0)) { out.textContent = 'This time has passed, so the countdown is hidden.'; return; }
    const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
    out.textContent = `Ends in ${d} day${d === 1 ? '' : 's'}, ${h} hr${h === 1 ? '' : 's'}, ${m} min. Press Save settings to apply.`;
  };
  $('#sale-end').addEventListener('input', saleLeft);
  $('#sale-end-clear').addEventListener('click', () => { $('#sale-end').value = ''; saleLeft(); });
  saleLeft();
  const snowVal = () => ({ on: $('#snow-on').checked, from: $('#snow-from').value, to: $('#snow-to').value, yearly: $('#snow-yearly').checked,
    amount: $('#snow-card').querySelector('input[name=snow-amount]:checked')?.value || 'light', hat: $('#snow-hat').checked });
  // Is today (Sri Lanka) inside the chosen days? Shown under each seasonal setting.
  const seasonMsg = (v, off, yes, no) => {
    if (!v.on) return off;
    if (!v.from || !v.to) return 'Choose the first and last day.';
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
    const md = (d) => d.slice(5), [a, b, t] = v.yearly ? [md(v.from), md(v.to), md(today)] : [v.from, v.to, today];
    return `${(a <= b ? a <= t && t <= b : t >= a || t <= b) ? yes : no} Press Save settings to apply.`;
  };
  const snowState = () => { $('#snow-state').textContent = seasonMsg(snowVal(), 'Snow is off.', 'Snowing on the site today.', 'Not snowing today.'); };
  $('#snow-card').addEventListener('input', snowState);
  snowState();
  const nyVal = () => ({ on: $('#ny-on').checked, from: $('#ny-from').value, to: $('#ny-to').value, yearly: $('#ny-yearly').checked });
  const nyState = () => { $('#ny-state').textContent = seasonMsg(nyVal(), 'The New Year welcome is off.', 'Showing the New Year welcome today.', 'Not showing today.'); };
  $('#ny-card').addEventListener('input', nyState);
  nyState();
  const cmailOne = (box) => ({ on: $('.cm-on', box)?.checked ?? true, subject: $('.cm-subject', box).value, body: $('.cm-body', box).value });
  const cmailVal = () => Object.fromEntries($$('.cmail').map((box) => [box.dataset.kind, cmailOne(box)]));
  $$('.cmail').forEach((box) => {
    const kind = box.dataset.kind, out = $('.cm-out', box);
    $('.cm-reset', box).addEventListener('click', () => {
      const d = s._mail?.defaults?.[kind]; if (!d) return;
      $('.cm-subject', box).value = d.subject; $('.cm-body', box).value = d.body;
      toast('Original wording back. Press Save settings to keep it.');
    });
    $('.cm-preview', box).addEventListener('click', async () => {
      try { const r = await api('/settings/customer-mail/preview', { method: 'POST', body: { kind, ...cmailOne(box) } }); out.textContent = `Subject: ${r.subject}\n\n${r.text}`; out.hidden = false; }
      catch (err) { toast(err.message, true); }
    });
    $('.cm-test', box).addEventListener('click', async (e) => {
      e.target.disabled = true;
      try { const r = await api('/settings/customer-mail/preview', { method: 'POST', body: { kind, ...cmailOne(box), send: true } }); toast(`Sample sent to ${r.sentTo}`); }
      catch (err) { toast(err.message, true); }
      e.target.disabled = false;
    });
  });
  $('#sform').addEventListener('submit', async (e) => {
    e.preventDefault();
    annSync();
    const body = Object.fromEntries(new FormData(e.target));
    delete body['snow-amount'];
    body.snow = snowVal();
    body.newYear = nyVal();
    body.chatbot = { on: $('#chat-on').checked };
    body.customerMails = cmailVal();
    try { await api('/settings', { method: 'PUT', body }); toast('Settings saved'); } catch (err) { toast(err.message, true); }
  });
  $('#banner-save').addEventListener('click', async (e) => {
    const fd = new FormData();
    const d = $('#banner-file').files[0], m = $('#banner-mobile').files[0];
    for (const f of [d, m]) if (f && f.size > MAX_FILE) return toast(`${f.name} is over 25 MB`, true);
    if (d) fd.append('image', d); if (m) fd.append('mobileImage', m);
    fd.append('link', $('#banner-link').value); fd.append('alt', $('#banner-alt').value);
    if ($('#banner-rm-mobile')?.checked) fd.append('removeMobile', 'true');
    e.target.disabled = true; e.target.textContent = d || m ? 'Uploading…' : 'Saving…';
    try { await api('/settings/banner', { method: 'POST', form: fd }); toast('Banner saved'); settings(); }
    catch (err) { toast(err.message, true); e.target.disabled = false; e.target.textContent = 'Save banner'; }
  });
  $('#banner-del')?.addEventListener('click', async () => {
    if (!confirm('Remove the homepage banner?')) return;
    try { await api('/settings/banner', { method: 'DELETE' }); toast('Banner removed'); settings(); } catch (err) { toast(err.message, true); }
  });
  wireMenuTiles(s);
  wireLooks(s);
}

/* ---------------- Delivery fees (per district) ---------------- */
// Grouped by province so the owner finds a district fast. Names must match DISTRICTS in lib/orders.js.
const PROVINCES = [
  ['Western', ['Colombo', 'Gampaha', 'Kalutara']],
  ['Central', ['Kandy', 'Matale', 'Nuwara Eliya']],
  ['Southern', ['Galle', 'Matara', 'Hambantota']],
  ['Northern', ['Jaffna', 'Kilinochchi', 'Mannar', 'Vavuniya', 'Mullaitivu']],
  ['Eastern', ['Batticaloa', 'Ampara', 'Trincomalee']],
  ['North Western', ['Kurunegala', 'Puttalam']],
  ['North Central', ['Anuradhapura', 'Polonnaruwa']],
  ['Uva', ['Badulla', 'Monaragala']],
  ['Sabaragamuwa', ['Ratnapura', 'Kegalle']],
];
async function deliveryView() {
  const s = await api('/settings');
  const fees = s.districtFees || {};
  const std = () => Number($('#d-std').value || 0);
  const rs = (n) => `Rs. ${Number(n).toLocaleString('en-US')}`;
  view.innerHTML = `<div class="head"><div><h1>Delivery fees</h1><p class="sub">What customers pay for delivery. Changes go live as soon as you press <b>Save</b>.</p></div>
      <button class="btn" type="button" data-d-save>Save</button></div>
    <div class="card stack">
      <h2>Standard fee &amp; free delivery</h2>
      <div class="grid3">
        <label>Standard delivery fee (Rs.)<input id="d-std" type="number" min="0" max="100000" step="1" value="${esc(s.shippingFee ?? 0)}"><span class="hint">Used for every district below that is left empty.</span></label>
        <label>Free delivery over (Rs.)<input id="d-free" type="number" min="0" max="10000000" step="1" value="${esc(s.freeShippingOver ?? 0)}"><span class="hint">Orders above this pay no delivery. 0 = never free.</span></label>
      </div>
      <p class="d-summary" id="d-summary" aria-live="polite"></p>
    </div>
    <div class="card stack">
      <h2>Fee for each district</h2>
      <p class="hint">Type a fee next to a district to give it its own price. Leave it empty to use the standard fee. The customer sees the fee for their district at checkout.</p>
      <div class="tools d-tools">
        <label class="d-inline">Set every district to Rs.<input id="d-all" type="number" min="0" max="100000" step="1" placeholder="e.g. 450"></label>
        <button class="btn small outline" type="button" id="d-all-go">Apply to all</button>
        <button class="btn small outline" type="button" id="d-clear">Clear all (use standard fee)</button>
      </div>
      <div class="d-grid">${PROVINCES.map(([prov, list]) => `<section class="d-prov">
        <div class="d-prov-head"><h3>${esc(prov)} Province</h3>
          <span class="d-prov-set"><input type="number" min="0" max="100000" step="1" placeholder="Rs." aria-label="Fee for all of ${esc(prov)} Province" data-prov-fee><button class="btn small outline" type="button" data-prov-go>Set all</button></span></div>
        ${list.map((d) => `<label class="d-row"><span class="d-name">${esc(d)}</span>
          <input type="number" min="0" max="100000" step="1" data-district="${esc(d)}" value="${Number.isFinite(fees[d]) ? fees[d] : ''}" aria-label="Delivery fee for ${esc(d)} (Rs.)">
          <span class="d-note" data-note></span></label>`).join('')}
      </section>`).join('')}</div>
    </div>
    <div class="d-savebar"><button class="btn" type="button" data-d-save>Save delivery fees</button></div>`;

  const inputs = $$('[data-district]');
  const refresh = () => {
    const base = std();
    const all = inputs.map((i) => (i.value === '' ? base : Number(i.value)));
    inputs.forEach((i) => { i.parentElement.querySelector('[data-note]').textContent = i.value === '' ? `Standard · ${rs(base)}` : ''; i.placeholder = String(base); });
    const lo = Math.min(...all), hi = Math.max(...all), free = Number($('#d-free').value || 0);
    $('#d-summary').textContent = `Customers pay ${lo === hi ? rs(lo) : `${rs(lo)} – ${rs(hi)}, depending on the district`}.${free ? ` Orders over ${rs(free)} get free delivery.` : ''}`;
  };
  view.addEventListener('input', refresh);
  $('#d-all-go').addEventListener('click', () => {
    const v = $('#d-all').value; if (v === '') return toast('Type a fee first', true);
    inputs.forEach((i) => { i.value = v; }); refresh(); toast('Set for all districts. Press Save to keep it.');
  });
  $('#d-clear').addEventListener('click', () => { inputs.forEach((i) => { i.value = ''; }); refresh(); toast('All districts use the standard fee. Press Save to keep it.'); });
  $$('[data-prov-go]').forEach((b) => b.addEventListener('click', () => {
    const box = b.closest('.d-prov'), v = $('[data-prov-fee]', box).value;
    if (v === '') return toast('Type a fee first', true);
    $$('[data-district]', box).forEach((i) => { i.value = v; }); refresh();
  }));
  $$('[data-d-save]').forEach((b) => b.addEventListener('click', async () => {
    const districtFees = Object.fromEntries(inputs.map((i) => [i.dataset.district, i.value === '' ? '' : Number(i.value)]));
    $$('[data-d-save]').forEach((x) => { x.disabled = true; });
    try {
      await api('/settings', { method: 'PUT', body: { shippingFee: $('#d-std').value || 0, freeShippingOver: $('#d-free').value || 0, districtFees } });
      toast('Delivery fees saved');
    } catch (err) { toast(err.message, true); }
    $$('[data-d-save]').forEach((x) => { x.disabled = false; });
  }));
  refresh();
}

/* ---------------- Account & security ---------------- */
async function accountView() {
  let acc = await api('/account');
  const render = () => {
    view.innerHTML = `<div class="head"><div><h1>Account &amp; security</h1><p class="sub">Signed in as <b>${esc(acc.username)}</b>.</p></div></div>
    <div class="acct-wrap">
      <form class="card stack" id="login-change" novalidate><h2>Change password</h2>
        <p class="hint">${acc.otpTo ? `We’ll email an OTP to <b>${esc(acc.otpTo)}</b> to confirm.` : 'OTP email isn’t set up on the server yet, so this is confirmed with your current password only.'} You’ll be signed out everywhere after the change.</p>
        <label>Current password<input name="current" type="password" autocomplete="current-password" required></label>
        <label>New password <span class="hint">(12+ characters, letters and numbers)</span><input name="password" type="password" autocomplete="new-password" minlength="12"></label>
        <label>Type the new password again<input name="again" type="password" autocomplete="new-password"></label>
        <details class="more" ${acc.pending ? '' : ''}><summary>Change username too</summary>
          <label>Username<input name="username" maxlength="40" autocomplete="username" autocapitalize="none" spellcheck="false" value="${esc(acc.username)}"></label></details>
        <div><button class="btn" id="lc-btn">${acc.otpTo ? 'Send OTP' : 'Save'}</button></div>
      </form>
      <form class="card stack code-card" id="code-form" novalidate hidden>
        <h2>Enter the OTP</h2>
        <p>We sent a 6-digit OTP to <b id="otp-to"></b>. It works for 10 minutes. Not there? Check Spam.</p>
        <div class="code-row"><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456" aria-label="6-digit OTP" required>
          <button class="btn">Confirm</button><button type="button" class="btn outline" id="code-cancel">Cancel</button></div>
      </form>
    </div>`;
    const f = $('#login-change'), cf = $('#code-form');
    const showCode = (to) => { $('#otp-to').textContent = to; f.hidden = true; cf.hidden = false; cf.code.value = ''; cf.code.focus(); };
    if (acc.pending) showCode(acc.pending.sentTo);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw = f.password.value, user = f.username.value.trim().toLowerCase();
      if (!f.current.value) return toast('Enter your current password.', true);
      if (!pw && user === acc.username) return toast('Enter a new password.', true);
      if (pw && pw !== f.again.value) return toast('The two new passwords don’t match.', true);
      const btn = $('#lc-btn'), label = btn.textContent; btn.disabled = true; btn.textContent = 'Please wait…';
      try {
        const r = await api('/account/change', { method: 'POST', body: { current: f.current.value, password: pw, username: user } });
        if (r.needCode) { acc = r.account; showCode(r.sentTo); } else finished(r);
      } catch (err) { toast(err.message, true); }
      btn.disabled = false; btn.textContent = label;
    });
    cf.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { finished(await api('/account/confirm', { method: 'POST', body: { code: cf.code.value } })); }
      catch (err) { toast(err.message, true); if (/Start again/.test(err.message)) { acc = await api('/account'); render(); } }
    });
    $('#code-cancel').onclick = async () => { acc = await api('/account/cancel', { method: 'POST' }); render(); };
  };
  function finished(r) {
    if (r.signedOut) { toast('Password changed. Please sign in with the new password.'); csrf = ''; showLogin(); return; }
    acc = r.account;
    toast('Username changed. Use it next time you sign in.');
    $('#who').textContent = acc.username; const av = $('.avatar'); if (av) av.textContent = acc.username.charAt(0);
    render();
  }
  render();
}

/* ---------------- Sale: discount many products by % ---------------- */
// Same maths as the server (routes/admin.js salePrice) so the preview matches what gets saved.
/* ---------------- Homepage hero (top of the home page) ---------------- */
// Upload with a progress bar (videos can be tens of MB). Same CSRF/sign-in rules as api().
function uploadForm(path, fd, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/admin' + path);
    x.setRequestHeader('X-CSRF-Token', csrf);
    x.responseType = 'json';
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    x.onload = () => {
      if (x.status === 401) { showLogin(); return reject(new Error('Please sign in.')); }
      if (x.status >= 200 && x.status < 300) resolve(x.response);
      else reject(new Error(x.response?.error || `Error ${x.status}`));
    };
    x.onerror = () => reject(new Error('Upload failed — check the connection and try again.'));
    x.send(fd);
  });
}

// Reads a chosen video in the browser: size, length, and its first frame as the cover still.
function videoInfo(file) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    let settled = false;
    const done = (fn, arg) => { if (settled) return; settled = true; clearTimeout(t); URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); fn(arg); };
    const t = setTimeout(() => done(reject, new Error(`Couldn’t read ${file.name}. Export it as MP4 (H.264) and try again.`)), 20000);
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onerror = () => done(reject, new Error(`This browser can’t play ${file.name}, so shoppers’ phones may not either. Export it as MP4 (H.264) and try again.`));
    v.onloadedmetadata = () => {
      if (!v.videoWidth) return done(reject, new Error(`${file.name} has no picture track.`));
      v.currentTime = Math.min(0.3, (v.duration || 1) / 2);
    };
    v.onseeked = () => {
      const scale = Math.min(1, 1920 / v.videoWidth);
      const c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      c.toBlob((b) => done(resolve, { width: v.videoWidth, height: v.videoHeight, duration: v.duration, poster: b }), 'image/jpeg', 0.86);
    };
    v.src = url;
  });
}

async function heroView() {
  let st = await api('/hero');
  let editing = null; // slide being edited, or {} for a new one
  const MB = (b) => `${(b / 1048576).toFixed(1)} MB`;
  const thumb = (s) => (s.type === 'image' ? s.desktop.src : s.desktop.poster) || '';
  const render = () => {
    const n = st.slides.length;
    view.innerHTML = `<div class="head"><div><h1>Homepage hero</h1><p class="sub">The big picture at the very top of the home page. Show the built-in video, or your own images and videos as slides.</p></div>
      <div class="tools"><a class="btn outline" href="/" target="_blank" rel="noopener">View website</a></div></div>
    <div class="card stack"><h2>What to show</h2>
      <div class="hero-modes" role="radiogroup" aria-label="What to show">
        <label class="hero-mode"><input type="radio" name="hmode" value="video" ${st.mode === 'video' ? 'checked' : ''}><img src="/media/hero-poster.webp?v=10" alt=""><span><b>Built-in video</b><small>The video made for the launch.</small></span></label>
        <label class="hero-mode${n ? '' : ' off'}"><input type="radio" name="hmode" value="slides" ${st.mode === 'slides' ? 'checked' : ''} ${n ? '' : 'disabled'}>${n && thumb(st.slides[0]) ? `<img src="${esc(thumb(st.slides[0]))}" alt="">` : '<span class="hm-empty">No slides yet</span>'}<span><b>My slides (${n})</b><small>${n ? 'Your images and videos below, one after another.' : 'Add a slide below first.'}</small></span></label>
      </div>
    </div>
    <div class="card stack"><div class="hero-sl-head"><h2>Slides</h2><span class="hint">${n} of ${st.maxSlides}</span></div>
      <p class="hint">Images stay on screen for 6 seconds; a video plays to its end, then the next slide comes. Use ↑ ↓ to change the order. ${n && st.mode !== 'slides' ? '<b>These are hidden until you choose “My slides” above.</b>' : ''}</p>
      <div class="hero-slides">${st.slides.map((s, i) => `<div class="hero-sl">
        <div class="hero-sl-media">${thumb(s) ? `<img src="${esc(thumb(s))}" alt="">` : ''}${s.type === 'video' ? '<span class="hero-sl-play" aria-hidden="true">▶</span>' : ''}</div>
        <div class="hero-sl-info"><strong>${esc(s.title || (s.type === 'video' ? 'Video' : 'Image'))}</strong>
          <div class="row-tags"><span class="rt">${s.type === 'video' ? 'Video' : 'Image'}</span><span class="rt${s.mobile ? ' ok' : ''}">${s.mobile ? 'Phone version ✓' : 'No phone version'}</span></div>
          <small>${s.link ? `Opens ${esc(s.link)}` : 'No link'}</small></div>
        <div class="hero-sl-btns">
          <button type="button" class="btn small outline" data-up="${i}" ${i ? '' : 'disabled'} aria-label="Move up">↑</button>
          <button type="button" class="btn small outline" data-down="${i}" ${i < n - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>
          <button type="button" class="btn small outline" data-edit="${esc(s.id)}">Edit</button>
          <button type="button" class="btn small danger" data-del="${esc(s.id)}">Remove</button>
        </div></div>`).join('') || '<p class="empty">No slides yet.</p>'}</div>
      ${!editing && n < st.maxSlides ? '<div class="tools"><button type="button" class="btn" id="hs-new">+ Add slide</button></div>' : ''}
      <form id="hs-form" class="hero-form stack" ${editing ? '' : 'hidden'} novalidate></form>
    </div>`;
    wire();
    if (editing) form();
  };

  const form = () => {
    const s = editing, isEdit = !!s.id;
    const f = $('#hs-form');
    let type = s.type || 'image';
    const paint = () => {
      const vid = type === 'video';
      f.innerHTML = `<h3>${isEdit ? 'Edit slide' : 'New slide'}</h3>
        <div class="seg" role="tablist" aria-label="Slide type">${[['image', 'Image'], ['video', 'Video']].map(([k, l]) => `<button type="button" role="tab" data-type="${k}" aria-selected="${type === k}">${l}</button>`).join('')}</div>
        <p class="hint">${vid
          ? `<b>Computer: MP4 (H.264), 1920 × 1080 (16:9).</b> <b>Phone (optional): 1080 × 1920 (9:16).</b> Up to ${st.maxVideoMB} MB each — under 15 MB loads much faster on phones. Short clips (5–20 s) work best. Videos play muted; shoppers can tap the sound button.`
          : '<b>Computer: 2400 × 1350 px (16:9)</b>, JPG, PNG or WebP, under 25 MB. <b>Phone (optional): 1080 × 1920 px (9:16).</b>'}
          Keep faces and text near the middle. ${isEdit && s.type === type ? 'Leave a file empty to keep the current one.' : ''}</p>
        <div class="grid2">
          <label>${vid ? 'Computer video' : 'Computer image'}${isEdit && s.type === type ? ' (choose to replace)' : ''}<input type="file" id="hs-d" accept="${vid ? 'video/mp4,video/webm,video/quicktime' : 'image/jpeg,image/png,image/webp'}"></label>
          <label>${vid ? 'Phone video' : 'Phone image'} (optional)<input type="file" id="hs-m" accept="${vid ? 'video/mp4,video/webm,video/quicktime' : 'image/jpeg,image/png,image/webp'}"></label>
        </div>
        <div class="hero-prev"><div id="hs-pd">${isEdit && s.type === type ? prevHtml(s.desktop, type) : ''}</div><div id="hs-pm" class="ph">${isEdit && s.type === type && s.mobile ? prevHtml(s.mobile, type) : ''}</div></div>
        ${isEdit && s.type === type && s.mobile ? '<label class="check"><input type="checkbox" id="hs-rm"> Remove the phone version</label>' : ''}
        <p class="hint">Phones show the phone versions full-screen only when <b>every</b> slide has one; otherwise all slides show their computer version in a wide frame.</p>
        <div class="grid2"><label>Title (optional)<input id="hs-title" maxlength="80" value="${esc(s.title || '')}" placeholder="e.g. New season dresses"></label>
          <label>Subtitle (optional)<input id="hs-sub" maxlength="140" value="${esc(s.subtitle || '')}"></label></div>
        <p class="hint">With a title, it’s written over the slide with a <b>Shop now</b> button. Leave it empty if your picture already has text on it — then the whole slide is the link.</p>
        <div class="grid2"><label>Link when clicked<input id="hs-link" maxlength="200" value="${esc(s.link || '')}" placeholder="/shop?category=dresses"></label>
          <label>Description (for accessibility)<input id="hs-alt" maxlength="160" value="${esc(s.alt || '')}" placeholder="e.g. Models in new summer dresses"></label></div>
        <div class="hero-progress" id="hs-prog" hidden><span></span></div>
        <p class="hint" id="hs-msg" role="status"></p>
        <div class="tools"><button class="btn" id="hs-save">${isEdit ? 'Save slide' : 'Add slide'}</button><button type="button" class="btn outline" id="hs-cancel">Cancel</button></div>`;
      $$('[data-type]', f).forEach((b) => b.addEventListener('click', () => { if (type !== b.dataset.type) { type = b.dataset.type; paint(); } }));
      for (const [inp, box] of [['#hs-d', '#hs-pd'], ['#hs-m', '#hs-pm']]) $(inp, f).addEventListener('change', (e) => {
        const file = e.target.files[0]; const el = $(box, f);
        if (!file) { el.innerHTML = ''; return; }
        const url = URL.createObjectURL(file);
        el.innerHTML = vid ? `<video src="${url}" muted playsinline loop autoplay></video><small>${esc(file.name)} · ${MB(file.size)}</small>` : `<img src="${url}" alt=""><small>${esc(file.name)} · ${MB(file.size)}</small>`;
        const tooBig = vid ? file.size > st.maxVideoMB * 1048576 : file.size > 10 * 1048576;
        $('#hs-msg', f).textContent = tooBig ? `${file.name} is over ${vid ? st.maxVideoMB : 10} MB.` : vid && file.size > 15 * 1048576 ? `${file.name} is ${MB(file.size)} — it will work, but under 15 MB loads faster on phones.` : '';
      });
      $('#hs-cancel', f).addEventListener('click', () => { editing = null; render(); });
      f.onsubmit = async (e) => {
        e.preventDefault();
        const msg = $('#hs-msg', f), btn = $('#hs-save', f), prog = $('#hs-prog', f);
        const d = $('#hs-d', f).files[0], m = $('#hs-m', f).files[0];
        if (!d && !(isEdit && s.type === type)) { msg.textContent = `Choose the ${vid ? 'video' : 'image'} for computers.`; return; }
        const max = vid ? st.maxVideoMB * 1048576 : 10 * 1048576;
        for (const file of [d, m]) if (file && file.size > max) { msg.textContent = `${file.name} is over ${vid ? st.maxVideoMB : 10} MB.`; return; }
        const fd = new FormData();
        fd.append('type', type);
        btn.disabled = true;
        try {
          for (const [file, key, pkey] of [[d, 'media', 'poster'], [m, 'mobileMedia', 'mobilePoster']]) {
            if (!file) continue;
            fd.append(key, file);
            if (vid) {
              msg.textContent = `Checking ${file.name}…`;
              const info = await videoInfo(file);
              if (info.poster) fd.append(pkey, info.poster, 'cover.jpg');
              fd.append(`${key}Width`, info.width); fd.append(`${key}Height`, info.height);
            }
          }
          for (const [k, id] of [['title', '#hs-title'], ['subtitle', '#hs-sub'], ['link', '#hs-link'], ['alt', '#hs-alt']]) fd.append(k, $(id, f).value.trim());
          if ($('#hs-rm', f)?.checked) fd.append('removeMobile', 'true');
          const big = (d?.size || 0) + (m?.size || 0) > 512 * 1024;
          prog.hidden = !big; msg.textContent = big ? 'Uploading…' : 'Saving…';
          st = await uploadForm(isEdit ? `/hero/slides/${encodeURIComponent(s.id)}` : '/hero/slides', fd, (p) => {
            prog.firstElementChild.style.width = `${Math.round(p * 100)}%`;
            msg.textContent = p < 1 ? `Uploading… ${Math.round(p * 100)}%` : 'Processing…';
          });
          editing = null;
          toast(isEdit ? 'Slide saved' : st.mode === 'slides' ? 'Slide added' : 'Slide added — choose “My slides” at the top to show it');
          render();
        } catch (err) { msg.textContent = err.message; btn.disabled = false; prog.hidden = true; }
      };
    };
    paint();
    f.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const prevHtml = (m, type) => (type === 'video'
    ? `<video src="${esc(m.src)}" ${m.poster ? `poster="${esc(m.poster)}"` : ''} muted playsinline loop autoplay></video><small>Current</small>`
    : `<img src="${esc(m.src)}" alt=""><small>Current</small>`);

  const wire = () => {
    $$('[name=hmode]').forEach((r) => r.addEventListener('change', async () => {
      try { st = await api('/hero/mode', { method: 'PUT', body: { mode: r.value } }); toast(st.mode === 'slides' ? 'Your slides are now on the home page' : 'The built-in video is back on the home page'); }
      catch (err) { toast(err.message, true); }
      render();
    }));
    $('#hs-new')?.addEventListener('click', () => { editing = {}; render(); });
    $$('[data-edit]').forEach((b) => b.addEventListener('click', () => { editing = st.slides.find((x) => x.id === b.dataset.edit) || null; render(); }));
    $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const last = st.slides.length === 1 && st.mode === 'slides';
      if (!confirm(last ? 'Remove the last slide? The built-in video will show again.' : 'Remove this slide?')) return;
      try { st = await api(`/hero/slides/${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' }); toast('Slide removed'); if (editing?.id === b.dataset.del) editing = null; render(); }
      catch (err) { toast(err.message, true); }
    }));
    const move = async (i, j) => {
      const ids = st.slides.map((x) => x.id); [ids[i], ids[j]] = [ids[j], ids[i]];
      try { st = await api('/hero/order', { method: 'PUT', body: { ids } }); render(); } catch (err) { toast(err.message, true); }
    };
    $$('[data-up]').forEach((b) => b.addEventListener('click', () => move(+b.dataset.up, +b.dataset.up - 1)));
    $$('[data-down]').forEach((b) => b.addEventListener('click', () => move(+b.dataset.down, +b.dataset.down + 1)));
  };
  render();
}

function salePriceOf(original, percent, roundTo) {
  const step = roundTo * 100;
  const price = Math.round((original * (100 - percent)) / 100 / step) * step;
  return price >= 100 && price < original ? price : null;
}
const rs = (c) => 'Rs. ' + (c / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
async function saleView() {
  const cats = await getCats(true);
  const st = { category: '', q: '', show: 'all', percent: '', roundTo: 10, rows: [], picked: new Set() };
  view.innerHTML = `<div class="head"><div><h1>Sale</h1><p class="sub">Choose clothes, set a discount %, and apply. The old price shows crossed out on the website and the item joins the Sale Edit.</p></div></div>
  <div class="card sale-filters">
    <div class="tools">
      <select id="sf-cat" aria-label="Category"><option value="">All categories</option>${cats.map((c) => `<option value="${esc(c.slug)}">${esc(c.name)} (${c.count})</option>`).join('')}</select>
      <input id="sf-q" type="search" placeholder="Search name or SKU" maxlength="80">
      <div class="seg" role="tablist" aria-label="Show">${[['all', 'All'], ['on', 'On sale'], ['off', 'Not on sale']].map(([k, l]) => `<button type="button" role="tab" data-show="${k}" aria-selected="${k === 'all'}">${l}</button>`).join('')}</div>
    </div>
  </div>
  <div class="sale-bar card">
    <div class="sale-pct">
      <label>Discount %<input id="sf-pct" type="number" min="1" max="90" step="1" inputmode="numeric" placeholder="e.g. 20"></label>
      <div class="sale-quick">${[10, 15, 20, 25, 30, 40, 50].map((n) => `<button type="button" class="pol-chip" data-pct="${n}">${n}%</button>`).join('')}</div>
      <label>Round price to<select id="sf-round"><option value="1">Rs. 1</option><option value="10" selected>Rs. 10</option><option value="50">Rs. 50</option><option value="100">Rs. 100</option></select></label>
    </div>
    <div class="sale-acts">
      <span class="sale-count" id="sf-count">0 selected</span>
      <button class="btn" id="sf-apply" type="button" disabled>Apply sale</button>
      <button class="btn outline" id="sf-remove" type="button" disabled>Remove sale</button>
    </div>
    <p class="hint" id="sf-status"></p>
  </div>
  <div id="sf-list"><p class="empty">Loading…</p></div>`;
  const pct = () => { const n = Number($('#sf-pct').value); return Number.isInteger(n) && n >= 1 && n <= 90 ? n : 0; };
  const visible = () => st.rows.filter((p) => st.show === 'all' || (st.show === 'on' ? p.comparePrice : !p.comparePrice));
  const renderList = () => {
    const rows = visible(), P = pct();
    const allOn = rows.length && rows.every((p) => st.picked.has(p.id));
    $('#sf-list').innerHTML = rows.length ? `<div class="table-wrap"><table class="sale-table"><thead><tr>
      <th><input type="checkbox" id="sf-all" aria-label="Select all shown" ${allOn ? 'checked' : ''}></th><th></th><th>Product</th><th>Price now</th><th>Original</th><th>New price</th></tr></thead><tbody>
      ${rows.map((p) => {
        const orig = p.comparePrice || p.price, off = p.comparePrice ? Math.round((1 - p.price / p.comparePrice) * 100) : 0;
        const np = st.picked.has(p.id) && P ? salePriceOf(orig, P, st.roundTo) : null;
        return `<tr class="${st.picked.has(p.id) ? 'picked' : ''}" data-id="${p.id}">
        <td><input type="checkbox" data-pick="${p.id}" ${st.picked.has(p.id) ? 'checked' : ''} aria-label="Select ${esc(p.name)}"></td>
        <td>${p.thumb ? `<img class="thumb" src="${esc(p.thumb)}" alt="" loading="lazy">` : '<div class="thumb"></div>'}</td>
        <td><strong>${esc(p.name)}</strong>${p.active ? '' : ' <span class="rt">Hidden</span>'}<br><small>${esc(p.sku || '—')} · ${esc(p.category || 'No category')}</small></td>
        <td>${rs(p.price)}${off ? ` <span class="rt sale">${off}% off</span>` : ''}</td>
        <td>${p.comparePrice ? `<s>${rs(p.comparePrice)}</s>` : '<span class="muted">—</span>'}</td>
        <td>${np ? `<b>${rs(np)}</b> <span class="muted">(${P}% off ${rs(orig)})</span>` : st.picked.has(p.id) && P ? '<span class="warn">too small</span>' : '<span class="muted">—</span>'}</td></tr>`;
      }).join('')}</tbody></table></div>` : '<p class="empty">No products here.</p>';
    $('#sf-all')?.addEventListener('change', (e) => { rows.forEach((p) => (e.target.checked ? st.picked.add(p.id) : st.picked.delete(p.id))); renderList(); });
    $$('[data-pick]').forEach((c) => c.addEventListener('change', () => { const id = +c.dataset.pick; c.checked ? st.picked.add(id) : st.picked.delete(id); renderList(); }));
    bar();
  };
  const bar = () => {
    const n = st.picked.size, P = pct(), onSale = st.rows.filter((p) => st.picked.has(p.id) && p.comparePrice).length;
    $('#sf-count').textContent = `${n} selected`;
    $('#sf-apply').disabled = !n || !P;
    $('#sf-apply').textContent = P && n ? `Apply ${P}% to ${n} item${n > 1 ? 's' : ''}` : 'Apply sale';
    $('#sf-remove').disabled = !onSale;
    $('#sf-remove').textContent = onSale ? `Remove sale from ${onSale}` : 'Remove sale';
  };
  const load = async () => {
    $('#sf-list').innerHTML = '<p class="empty">Loading…</p>';
    const r = await api(`/sale/products?category=${encodeURIComponent(st.category)}&q=${encodeURIComponent(st.q)}`);
    st.rows = r.products;
    const ids = new Set(st.rows.map((p) => p.id));
    for (const id of [...st.picked]) if (!ids.has(id)) st.picked.delete(id);
    renderList();
  };
  $('#sf-cat').addEventListener('change', (e) => { st.category = e.target.value; st.picked.clear(); load(); });
  let qt = 0;
  $('#sf-q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { st.q = e.target.value.trim(); load(); }, 300); });
  $$('[data-show]').forEach((b) => b.addEventListener('click', () => { st.show = b.dataset.show; $$('[data-show]').forEach((x) => x.setAttribute('aria-selected', String(x === b))); renderList(); }));
  $('#sf-pct').addEventListener('input', renderList);
  $$('[data-pct]').forEach((b) => b.addEventListener('click', () => { $('#sf-pct').value = b.dataset.pct; renderList(); }));
  $('#sf-round').addEventListener('change', (e) => { st.roundTo = Number(e.target.value); renderList(); });
  const status = (t) => { $('#sf-status').textContent = t; };
  $('#sf-apply').addEventListener('click', async () => {
    const P = pct(), ids = [...st.picked];
    if (!P || !ids.length) return;
    if (!confirm(`Put ${ids.length} item${ids.length > 1 ? 's' : ''} on ${P}% sale? Prices change on the website straight away.`)) return;
    $('#sf-apply').disabled = true;
    try {
      const r = await api('/sale/apply', { method: 'POST', body: { ids, percent: P, roundTo: st.roundTo } });
      toast(`${r.changed} item${r.changed === 1 ? '' : 's'} now on ${P}% sale${r.skipped ? ` · ${r.skipped} skipped (price too small)` : ''}.`);
      saleCache = null; st.picked.clear();
      await load();
      // Clothes-only pictures for the homepage sale rail (made in this browser, one by one).
      const need = r.products.filter((p) => !p.railCut && !p.tryOnCut && p.images?.[0]?.src);
      for (let i = 0; i < need.length; i++) await ensureRailCut(need[i], (t) => status(`Item ${i + 1}/${need.length} — ${t}`));
      status(need.length ? 'Sale rail pictures ready.' : '');
    } catch (e) { toast(e.message, true); bar(); }
  });
  $('#sf-remove').addEventListener('click', async () => {
    const ids = st.rows.filter((p) => st.picked.has(p.id) && p.comparePrice).map((p) => p.id);
    if (!ids.length) return;
    if (!confirm(`Take ${ids.length} item${ids.length > 1 ? 's' : ''} off sale? The original price comes back.`)) return;
    try {
      const r = await api('/sale/remove', { method: 'POST', body: { ids } });
      toast(`${r.changed} item${r.changed === 1 ? '' : 's'} back to full price.`);
      saleCache = null; st.picked.clear(); await load();
    } catch (e) { toast(e.message, true); }
  });
  await load();
}

/* ---------------- Policies (Terms, Privacy, Refund, Delivery) ---------------- */
let policyDirty = false;
window.addEventListener('beforeunload', (e) => { if (policyDirty && location.hash.startsWith('#/policies')) { e.preventDefault(); e.returnValue = ''; } });
async function policiesView(arg) {
  const data = await api('/policies');
  const list = data.policies;
  let cur = list.find((p) => p.key === arg) || list[0];
  policyDirty = false;
  const prettyDay = (ymd) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  view.innerHTML = `<div class="head"><div><h1>Policies</h1><p class="sub">Edit the Terms, Privacy, Refund and Delivery pages. Changes go live as soon as you save.</p></div></div>
  <div class="seg pol-tabs" role="tablist">${list.map((p) => `<button type="button" role="tab" data-pol="${esc(p.key)}">${esc(p.title)}</button>`).join('')}</div>
  <div class="pol-wrap">
    <div class="card stack pol-edit">
      <div class="pol-bar"><h2 id="pol-title"></h2><span class="pol-meta" id="pol-meta"></span></div>
      <textarea id="pol-text" spellcheck="true" maxlength="${data.maxChars}" aria-label="Policy text"></textarea>
      <div class="pol-count hint" id="pol-count"></div>
      <div class="pol-actions">
        <button class="btn" id="pol-save" type="button">Save</button>
        <a class="btn outline" id="pol-view" target="_blank" rel="noopener">View page ↗</a>
        <button class="btn outline" id="pol-reset" type="button">Reset to default</button>
      </div>
    </div>
    <div class="pol-side">
      <div class="card pol-help">
        <h2>How to write</h2>
        <table class="pol-syntax">
          <tr><td><code>## Delivery</code></td><td>Heading</td></tr>
          <tr><td><code>- Free delivery</code></td><td>Bullet point</td></tr>
          <tr><td>Empty line</td><td>New paragraph</td></tr>
          <tr><td><code>**word**</code></td><td><b>Bold</b></td></tr>
          <tr><td><code>[Refund policy](/refund-policy)</code></td><td>Link</td></tr>
        </table>
        <p class="hint">These fill in automatically from Settings. Click one to insert it:</p>
        <div class="pol-chips">${data.placeholders.map((h) => `<button type="button" class="pol-chip" data-ph="{${esc(h.key)}}" title="${esc(h.label)}">{${esc(h.key)}}</button>`).join('')}</div>
        <p class="hint">Lines with <code>{legalName}</code> or <code>{businessReg}</code> stay hidden until you fill them in Settings.</p>
      </div>
      <div class="card pol-prev-card"><h2>Preview</h2><article class="pol-preview" id="pol-preview"></article></div>
    </div>
  </div>`;
  const ta = $('#pol-text');
  const meta = () => {
    $('#pol-meta').textContent = `${cur.isDefault ? 'Original text' : 'Edited'} · Last updated ${prettyDay(cur.updatedAt)}${policyDirty ? ' · Unsaved changes' : ''}`;
    $('#pol-meta').classList.toggle('dirty', policyDirty);
    $('#pol-count').textContent = `${ta.value.length.toLocaleString('en-US')} / ${data.maxChars.toLocaleString('en-US')} characters`;
    $('#pol-reset').disabled = cur.isDefault && !policyDirty;
  };
  let pt = 0, seq = 0;
  const preview = () => {
    clearTimeout(pt);
    pt = setTimeout(async () => {
      const n = ++seq;
      if (!ta.value.trim()) { $('#pol-preview').innerHTML = '<p class="hint">Nothing to show.</p>'; return; }
      try {
        // Server output: every character escaped, only h2/p/ul/li/strong/a/br produced.
        const r = await api('/policies/preview', { method: 'POST', body: { text: ta.value } });
        if (n === seq) $('#pol-preview').innerHTML = r.html;
      } catch (e) { if (n === seq) $('#pol-preview').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
    }, 350);
  };
  const show = (p) => {
    cur = p; policyDirty = false;
    $$('[data-pol]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.pol === p.key)));
    $('#pol-title').textContent = p.title;
    $('#pol-view').href = p.page;
    ta.value = p.text;
    history.replaceState(null, '', `#/policies/${p.key}`);
    meta(); preview();
  };
  $$('[data-pol]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.pol === cur.key) return;
    if (policyDirty && !confirm('You have unsaved changes. Leave without saving?')) return;
    show(list.find((p) => p.key === b.dataset.pol));
  }));
  ta.addEventListener('input', () => { policyDirty = true; meta(); preview(); });
  $$('[data-ph]').forEach((b) => b.addEventListener('click', () => {
    const a = ta.selectionStart, z = ta.selectionEnd;
    ta.setRangeText(b.dataset.ph, a, z, 'end'); ta.focus();
    ta.dispatchEvent(new Event('input'));
  }));
  $('#pol-save').addEventListener('click', async () => {
    if (!ta.value.trim()) return toast('The policy can’t be empty.', true);
    const btn = $('#pol-save'); btn.disabled = true; btn.textContent = 'Saving…';
    try {
      const saved = await api(`/policies/${cur.key}`, { method: 'PUT', body: { text: ta.value } });
      list[list.findIndex((p) => p.key === saved.key)] = saved;
      show(saved); toast(`${saved.title} saved — live on the website now.`);
    } catch (e) { toast(e.message, true); }
    btn.disabled = false; btn.textContent = 'Save';
  });
  $('#pol-reset').addEventListener('click', async () => {
    if (!confirm(`Bring back the original ${cur.title} text? Your edits to this page will be lost.`)) return;
    try {
      const saved = await api(`/policies/${cur.key}`, { method: 'DELETE' });
      list[list.findIndex((p) => p.key === saved.key)] = saved;
      show(saved); toast(`${saved.title} reset to the original text.`);
    } catch (e) { toast(e.message, true); }
  });
  show(cur);
}

/* ---------------- Boot ---------------- */
if (resetToken) {
  $('#app').hidden = true; $('#login-view').hidden = false; showCard('#reset-form'); $('#reset-form [name=password]').focus();
} else fetch('/api/admin/me', { credentials: 'same-origin' }).then(async (r) => {
  if (!r.ok) return showLogin();
  const d = await r.json(); csrf = d.csrf; start(d.username);
}).catch(showLogin);

/* ---------------- Gift packs ----------------
   Clothes from the shop (the customer chooses each one's size) + extras with their own photo
   (a card, chocolates…), one display photo for the whole pack, and one price. */
async function giftPacksView() {
  const { packs } = await api('/gift-packs');
  view.innerHTML = `<div class="head"><h1>Gift packs</h1><div class="tools"><a class="btn outline" href="/gift-packs" target="_blank">View in store ↗</a><a class="btn" href="#/gift-packs/new">+ Add gift pack</a></div></div>
    <p class="hint">A gift pack is a few of your clothes sold together with extras like a greeting card. Customers see the pack’s photo first, open it to see each item, choose sizes and order it for one price.</p>
    ${packs.length ? `<div class="gp-admin-list">${packs.map((k) => `<a class="gp-admin-row" href="#/gift-packs/${k.id}">
      ${k.cover ? `<img src="${esc(k.cover.thumb || k.cover.src)}" alt="">` : '<span class="look-noimg"></span>'}
      <div><b>${esc(k.name)}</b><small>${k.items.length} item${k.items.length === 1 ? '' : 's'} · ${esc(k.items.map((i) => (i.type === 'extra' ? i.name : i.product?.name || 'deleted item')).join(' · '))}</small>
        ${k.problems.length ? `<small class="warn">Not shown in the shop: ${esc(k.problems.join(', '))}</small>` : ''}</div>
      <div class="gp-admin-meta"><b>${money(k.price)}</b>${k.active ? (k.problems.length ? pill('off', 'Hidden — check items') : pill('on', 'In shop')) : pill('off', 'Hidden')}</div>
    </a>`).join('')}</div>` : '<div class="card empty-card"><p>No gift packs yet.</p><a class="btn" href="#/gift-packs/new">+ Add your first gift pack</a></div>'}
    <form class="card stack gp-text" id="gp-text" novalidate><h2>Page text</h2>
      <p class="hint">The words customers see on the gift pack pages. They are the same for every pack.</p>
      <label>Page name *<input name="title" maxlength="80" required><span class="hint">Used in the browser tab and the “Home / Gift Packs” link on each pack.</span></label>
      <input type="hidden" name="eyebrow"><input type="hidden" name="intro">
      <label>Line under the price<input name="onePrice" maxlength="200"><span class="hint">On each pack, under the price. Leave empty to hide it.</span></label>
      <div><b class="gp-text-lbl">Points under the buttons</b><span class="hint">Short lines with a yellow mark, e.g. delivery or exchange. Up to 6. Type {exchangeDays} to show the exchange days from Settings.</span></div>
      <div id="gp-points" class="gp-points-ed"></div>
      <div class="tools"><button type="button" class="btn outline small" id="gp-pt-add">+ Add point</button></div>
      <div class="tools"><button class="btn" type="submit">Save page text</button><button type="button" class="btn outline" id="gp-text-reset">Use the original text</button></div>
    </form>`;
  const form = $('#gp-text');
  let points = [];
  const fill = (t) => {
    for (const k of ['eyebrow', 'title', 'intro', 'onePrice']) form.elements[k].value = t[k] || '';
    points = [...(t.points || [])];
    drawPoints();
  };
  function drawPoints() {
    $('#gp-points').innerHTML = points.length ? points.map((t, n) => `<div class="gp-pt-row"><span class="gp-pt-dot"></span><input data-pt="${n}" maxlength="160" value="${esc(t)}" aria-label="Point ${n + 1}"><button type="button" class="btn small outline" data-pt-rm="${n}" aria-label="Remove point">Remove</button></div>`).join('') : '<p class="hint">No points — nothing is shown under the buttons.</p>';
    $('#gp-pt-add').disabled = points.length >= 6;
    $$('#gp-points [data-pt]').forEach((i) => i.addEventListener('input', () => { points[+i.dataset.pt] = i.value; }));
    $$('#gp-points [data-pt-rm]').forEach((b) => b.addEventListener('click', () => { points.splice(+b.dataset.ptRm, 1); drawPoints(); }));
  }
  $('#gp-pt-add').addEventListener('click', () => { if (points.length < 6) { points.push(''); drawPoints(); $(`#gp-points [data-pt="${points.length - 1}"]`).focus(); } });
  try { fill((await api('/gift-packs/page')).text); } catch (e) { toast(e.message, true); }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = { points: points.map((x) => x.trim()).filter(Boolean) };
    for (const k of ['eyebrow', 'title', 'intro', 'onePrice']) body[k] = form.elements[k].value;
    try { fill((await api('/gift-packs/page', { method: 'PUT', body })).text); toast('Page text saved'); } catch (err) { toast(err.message, true); }
  });
  $('#gp-text-reset').addEventListener('click', async () => {
    if (!confirm('Put back the original gift pack page text?')) return;
    try { fill((await api('/gift-packs/page', { method: 'PUT', body: { reset: true } })).text); toast('Original text back'); } catch (err) { toast(err.message, true); }
  });
}

async function giftPackForm(arg) {
  const isNew = arg === 'new';
  const [pack, { products: all }] = await Promise.all([isNew ? null : api(`/gift-packs/${encodeURIComponent(arg)}`), api('/gift-packs/products')]);
  const byId = new Map(all.map((p) => [p.id, p]));
  // Items being edited: {type:'product', productId} | {type:'extra', name, image?, file?: File, preview?}
  let items = (pack?.items || []).map((i) => (i.type === 'extra' ? { type: 'extra', name: i.name, image: i.image } : { type: 'product', productId: i.productId }));
  let cover = null, coverPreview = pack?.cover?.thumb || pack?.cover?.src || '';
  view.innerHTML = `<div class="head"><h1>${isNew ? 'New gift pack' : 'Edit gift pack'}</h1><div class="tools">
      ${!isNew && pack.active && !pack.problems.length ? `<a class="btn outline" href="/gift-packs/${encodeURIComponent(pack.slug)}" target="_blank">View in store ↗</a>` : ''}
      ${!isNew ? '<button class="btn danger" id="gp-del" type="button">Delete</button>' : ''}</div></div>
    ${pack?.problems?.length ? `<p class="notice warn">Customers can’t see this pack right now: ${esc(pack.problems.join(', '))}. Change or remove that item.</p>` : ''}
    <form id="gp-form" class="form-grid" novalidate>
      <div>
        <div class="card stack"><h2>Pack details</h2>
          <label>Pack name *<input name="name" required maxlength="120" value="${esc(pack?.name)}" placeholder="e.g. Birthday Surprise Pack"></label>
          <label>Description<textarea name="description" rows="4" maxlength="3000" placeholder="Who it’s for, how it’s wrapped…">${esc(pack?.description)}</textarea></label>
          <div class="grid2"><label>Pack price (Rs.) *<input name="price" type="number" min="1" step="0.01" required value="${pack ? pack.price / 100 : ''}"><span class="hint">One price for everything in the pack.</span></label>
            <label>Worth (Rs.)<input name="comparePrice" type="number" min="0" step="0.01" value="${pack?.comparePrice ? pack.comparePrice / 100 : ''}"><span class="hint">Optional. Shown crossed out, e.g. the items’ total.</span></label></div>
          <label class="check"><input type="checkbox" name="active" ${!pack || pack.active ? 'checked' : ''}> Show in the shop</label>
        </div>
        <div class="card stack"><h2>What’s inside</h2>
          <p class="hint">Add clothes from your shop (customers choose each one’s size) and extras like a greeting card or chocolates (add a photo of each). Use ↑ ↓ to set the order.</p>
          <div id="gp-items" class="gp-ed-items"></div>
          <div class="tools"><button type="button" class="btn outline" id="gp-add-clothes">+ Add clothes</button><button type="button" class="btn outline" id="gp-add-extra">+ Add extra (card, gift…)</button></div>
          <div id="gp-picker" class="gp-picker" hidden>
            <div class="gp-picker-head"><input id="gp-q" type="search" placeholder="Search your clothes by name or SKU"><button type="button" class="btn small outline" id="gp-picker-close">Done</button></div>
            <div class="look-pick" id="gp-pick"></div>
          </div>
        </div>
      </div>
      <div>
        <div class="card stack"><h2>Display photo *</h2>
          <p class="hint">The photo customers see first: the whole pack together (portrait 4:5 looks best, at least 300 px).</p>
          <div class="gp-cover">${coverPreview ? `<img id="gp-cover-img" src="${esc(coverPreview)}" alt="">` : '<span class="gp-cover-empty" id="gp-cover-img">No photo yet</span>'}</div>
          <label class="btn outline">${coverPreview ? 'Change photo' : 'Choose photo'}<input type="file" id="gp-cover-file" accept="image/jpeg,image/png,image/webp" hidden></label>
        </div>
        <div class="card stack"><button class="btn block" type="submit" id="gp-save">${isNew ? 'Create gift pack' : 'Save changes'}</button><a class="btn outline block" href="#/gift-packs">Cancel</a><p class="hint" id="gp-msg" aria-live="polite"></p></div>
      </div>
    </form>`;

  const thumb = (p) => p?.thumb || '';
  function renderItems() {
    $('#gp-items').innerHTML = items.length ? items.map((it, n) => {
      const up = `<button type="button" class="btn small outline" data-mv="${n}" data-d="-1" ${n ? '' : 'disabled'} aria-label="Move up">↑</button><button type="button" class="btn small outline" data-mv="${n}" data-d="1" ${n < items.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>`;
      if (it.type === 'product') {
        const p = byId.get(it.productId);
        return `<div class="gp-ed-row">${p?.thumb ? `<img src="${esc(thumb(p))}" alt="">` : '<span class="look-noimg"></span>'}
          <div><span class="rt">Clothes</span> <b>${esc(p?.name || 'Deleted item')}</b><small>${p ? `${esc(p.sku || '')}${p.sizes.length ? ` · Sizes ${esc(p.sizes.join(', '))}` : ' · One size'}${p.active ? '' : ' · <span class="warn">hidden</span>'}${p.stock > 0 ? '' : ' · <span class="warn">sold out</span>'}` : '<span class="warn">Remove this item</span>'}</small></div>
          <div class="gp-ed-acts">${up}<button type="button" class="btn small danger" data-rm="${n}">Remove</button></div></div>`;
      }
      const src = it.preview || it.image?.thumb || it.image?.src || '';
      return `<div class="gp-ed-row extra">${src ? `<img src="${esc(src)}" alt="">` : '<span class="look-noimg"></span>'}
        <div><span class="rt best">Extra</span><input class="gp-ed-name" data-name="${n}" maxlength="60" value="${esc(it.name)}" placeholder="e.g. Greeting card">
          <label class="link-like">${src ? 'Change photo' : 'Add photo *'}<input type="file" accept="image/jpeg,image/png,image/webp" hidden data-file="${n}"></label></div>
        <div class="gp-ed-acts">${up}<button type="button" class="btn small danger" data-rm="${n}">Remove</button></div></div>`;
    }).join('') : '<p class="hint">Nothing added yet.</p>';
    $$('[data-mv]').forEach((b) => b.onclick = () => { const i = +b.dataset.mv, j = i + +b.dataset.d; [items[i], items[j]] = [items[j], items[i]]; renderItems(); });
    $$('[data-rm]').forEach((b) => b.onclick = () => { items.splice(+b.dataset.rm, 1); renderItems(); renderPick(); });
    $$('[data-name]').forEach((inp) => inp.oninput = () => { items[+inp.dataset.name].name = inp.value; });
    $$('[data-file]').forEach((inp) => inp.onchange = () => {
      const f = inp.files[0]; if (!f) return;
      if (f.size > MAX_FILE) return toast(`${f.name} is over 25 MB`, true);
      const it = items[+inp.dataset.file]; it.file = f; if (it.preview) URL.revokeObjectURL(it.preview); it.preview = URL.createObjectURL(f); renderItems();
    });
    $('#gp-add-extra').disabled = $('#gp-add-clothes').disabled = items.length >= 12;
  }
  function renderPick() {
    const q = ($('#gp-q')?.value || '').trim().toLowerCase(), chosen = new Set(items.filter((i) => i.type === 'product').map((i) => i.productId));
    const list = all.filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).slice(0, 120);
    $('#gp-pick').innerHTML = list.length ? list.map((p) => `<label class="pick${chosen.has(p.id) ? ' on' : ''}"><input type="checkbox" value="${p.id}" ${chosen.has(p.id) ? 'checked' : ''}>
      ${p.thumb ? `<img src="${esc(p.thumb)}" alt="">` : '<img alt="">'}<span>${esc(p.name)}</span><small>${p.active ? '' : 'Hidden · '}${p.stock > 0 ? `${p.stock} in stock` : 'Sold out'}</small></label>`).join('') : '<p class="hint">No clothes match.</p>';
    $$('#gp-pick input').forEach((c) => c.onchange = () => {
      const id = +c.value;
      if (c.checked) { if (items.length >= 12) { c.checked = false; return toast('A pack can have up to 12 items.', true); } items.push({ type: 'product', productId: id }); }
      else items = items.filter((i) => !(i.type === 'product' && i.productId === id));
      c.closest('.pick').classList.toggle('on', c.checked); renderItems();
    });
  }
  renderItems();
  $('#gp-add-clothes').onclick = () => { $('#gp-picker').hidden = false; renderPick(); $('#gp-q').focus(); };
  $('#gp-picker-close').onclick = () => { $('#gp-picker').hidden = true; };
  $('#gp-q').oninput = renderPick;
  $('#gp-add-extra').onclick = () => { items.push({ type: 'extra', name: '' }); renderItems(); $(`[data-name="${items.length - 1}"]`)?.focus(); };
  $('#gp-cover-file').onchange = (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > MAX_FILE) return toast(`${f.name} is over 25 MB`, true);
    cover = f; const url = URL.createObjectURL(f);
    $('#gp-cover-img').outerHTML = `<img id="gp-cover-img" src="${esc(url)}" alt="">`;
  };
  $('#gp-del')?.addEventListener('click', async () => {
    if (!confirm(`Delete “${pack.name}”? This can’t be undone.`)) return;
    try { await api(`/gift-packs/${pack.id}`, { method: 'DELETE' }); toast('Gift pack deleted'); location.hash = '#/gift-packs'; }
    catch (e) { toast(e.message, true); }
  });
  $('#gp-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, msg = $('#gp-msg');
    const fail = (m) => { msg.textContent = m; toast(m, true); };
    if (!f.name.value.trim()) return fail('Enter the pack name.');
    if (!(+f.price.value >= 1)) return fail('Enter the pack price.');
    if (!items.some((i) => i.type === 'product')) return fail('Add at least one item of clothing.');
    const noName = items.find((i) => i.type === 'extra' && !i.name.trim());
    if (noName) return fail('Give every extra a name (e.g. Greeting card).');
    const noPhoto = items.find((i) => i.type === 'extra' && !i.file && !i.image);
    if (noPhoto) return fail(`Add a photo for “${noPhoto.name}”.`);
    if (!cover && !pack?.cover) return fail('Add the pack’s display photo.');
    const fd = new FormData();
    fd.append('name', f.name.value.trim()); fd.append('description', f.description.value.trim());
    fd.append('price', f.price.value); fd.append('comparePrice', f.comparePrice.value); fd.append('active', f.active.checked ? '1' : '0');
    let k = 0;
    fd.append('items', JSON.stringify(items.map((i) => {
      if (i.type === 'product') return { type: 'product', productId: i.productId };
      if (i.file) { const key = `x${k++}`; fd.append(key, i.file, i.file.name); return { type: 'extra', name: i.name.trim(), file: key }; }
      return { type: 'extra', name: i.name.trim(), keep: i.image?.src };
    })));
    if (cover) fd.append('cover', cover, cover.name);
    const btn = $('#gp-save'); btn.disabled = true; msg.textContent = 'Saving…';
    try {
      const saved = await api(isNew ? '/gift-packs' : `/gift-packs/${pack.id}`, { method: 'POST', form: fd });
      toast(isNew ? 'Gift pack created' : 'Saved');
      if (isNew) location.hash = `#/gift-packs/${saved.id}`; else giftPackForm(String(saved.id));
    } catch (err) { fail(err.message); btn.disabled = false; }
  });
}
