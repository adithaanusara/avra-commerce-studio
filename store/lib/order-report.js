import { db } from './db.js';
import { json, bad } from './util.js';
import { buildXlsx } from './xlsx.js';

/*
 * Excel report of the orders in one day, month, year or all time (Sri Lanka time).
 * Sheets: Summary (per hour / day / month), Orders (one row each), Items (one row per piece), Products (sold).
 * Orders that never reached payment (abandoned at the payment page) are left out.
 * Sales counts only paid orders that were not cancelled.
 */
const SL = 330 * 60 * 1000; // UTC+5:30
const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const STATUS = {
  paid: 'New (paid)', processing: 'Being prepared', ready: 'Ready to ship', shipped: 'With courier', delivered: 'Delivered',
  cancelled: 'Cancelled', failed: 'Payment failed', pending_payment: 'Waiting for payment',
};
const METHOD = { payhere: 'PayHere (card)', koko: 'Koko (instalments)' };
const rs = (cents) => Math.round(Number(cents) || 0) / 100;
const utc = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
const local = (createdAt) => new Date(new Date(String(createdAt).replace(' ', 'T') + 'Z').getTime() + SL);
const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const hm = (d) => `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
const counts = (o) => o.payment_status === 'paid' && o.status !== 'cancelled';

/** { from, to } in UTC for the period, its title, and how the Summary sheet groups the orders. */
export function reportRange(period, value) {
  const v = String(value || '');
  if (period === 'day') {
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) throw bad('Choose a day.');
    const start = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    if (ymd(new Date(start)) !== v) throw bad('Choose a valid day.');
    return { from: utc(start - SL), to: utc(start + 864e5 - SL), title: `Orders on ${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}`, file: v, group: 'hour' };
  }
  if (period === 'month') {
    const m = v.match(/^(\d{4})-(\d{2})$/);
    if (!m || +m[2] < 1 || +m[2] > 12) throw bad('Choose a month.');
    const start = Date.UTC(+m[1], +m[2] - 1, 1), end = Date.UTC(+m[1], +m[2], 1);
    return { from: utc(start - SL), to: utc(end - SL), title: `Orders in ${MONTHS[+m[2] - 1]} ${m[1]}`, file: v, group: 'day', start, end };
  }
  if (period === 'year') {
    if (!/^\d{4}$/.test(v) || +v < 2020 || +v > 2100) throw bad('Choose a year.');
    const start = Date.UTC(+v, 0, 1), end = Date.UTC(+v + 1, 0, 1);
    return { from: utc(start - SL), to: utc(end - SL), title: `Orders in ${v}`, file: v, group: 'month', start, end };
  }
  if (period === 'all') return { from: '0000-01-01 00:00:00', to: '9999-12-31 23:59:59', title: 'All orders', file: 'all-time', group: 'month' };
  throw bad('Choose daily, monthly, yearly or all time.');
}

function itemDetails(it) {
  const bits = [];
  if (it.fabric?.name) bits.push(`Fabric: ${it.fabric.name}`);
  if (it.custom?.measurements) {
    const m = Object.entries(it.custom.measurements).map(([k, val]) => `${k} ${val}`).join(', ');
    bits.push(`Custom size (${it.custom.source === '3d-avatar' ? '3D avatar' : 'typed in'}): ${m} cm`);
  }
  if (it.pack) {
    const pieces = (it.pack.items || []).map((p) => `${p.name}${p.size ? ` (${p.size}${p.color ? `, ${p.color}` : ''})` : ''}`);
    const extras = (it.pack.extras || []).map((e) => (typeof e === 'string' ? e : e?.name)).filter(Boolean);
    bits.push(`Gift pack: ${[...pieces, ...extras].join('; ')}`);
  }
  return bits.join(' | ');
}

export function orderReport(period, value) {
  const range = reportRange(period, value);
  const orders = db.prepare(`SELECT * FROM orders WHERE status != 'pending_payment' AND created_at >= ? AND created_at < ? ORDER BY created_at, id`)
    .all(range.from, range.to).map((o) => ({ ...o, customer: json(o.customer, {}), items: json(o.items, []), at: local(o.created_at) }));

  /* ---- Orders ---- */
  const H = (labels) => labels.map((v) => ({ v, s: 'head' }));
  const orderRows = [[{ v: range.title, s: 'title' }], [`${orders.length} orders · made ${ymd(new Date(Date.now() + SL))} (Sri Lanka time) · amounts in Rs.`], [],
    H(['Order no', 'Date', 'Time', 'Status', 'Payment', 'Method', 'Payment ref', 'Customer', 'Phone', 'Email', 'Address', 'City', 'District', 'Postal code',
      'Items', 'Pieces', 'Subtotal', 'Delivery', 'Total', 'Courier', 'Tracking no', 'Notes'])];
  for (const o of orders) {
    const c = o.customer;
    orderRows.push([o.order_no, ymd(o.at), hm(o.at), STATUS[o.status] || o.status, o.payment_status, METHOD[o.payment_method] || o.payment_method, o.payment_ref || '',
      [c.firstName, c.lastName].filter(Boolean).join(' '), c.phone || '', c.email || '', c.address || '', c.city || '', c.district || '', c.postalCode || '',
      o.items.map((it) => `${it.name}${it.size ? ` (${it.size})` : ''} x${it.qty}`).join('; '),
      { v: o.items.reduce((s, it) => s + (Number(it.qty) || 0), 0), s: 'int' },
      { v: rs(o.subtotal), s: 'money' }, { v: rs(o.shipping), s: 'money' }, { v: rs(o.total), s: 'money' },
      o.courier || '', o.tracking_no || '', o.notes || '']);
  }

  /* ---- Items ---- */
  const itemRows = [H(['Order no', 'Date', 'Status', 'Customer', 'SKU', 'Product', 'Colour', 'Size', 'Qty', 'Unit price', 'Line total', 'Details'])];
  const products = new Map();
  for (const o of orders) for (const it of o.items) {
    const qty = Number(it.qty) || 0, line = (Number(it.price) || 0) * qty;
    itemRows.push([o.order_no, ymd(o.at), STATUS[o.status] || o.status, [o.customer.firstName, o.customer.lastName].filter(Boolean).join(' '), it.sku || '', it.name || '',
      it.color || '', it.custom ? 'Custom' : it.pack ? 'Gift pack' : it.size || '', { v: qty, s: 'int' }, { v: rs(it.price), s: 'money' }, { v: rs(line), s: 'money' }, itemDetails(it)]);
    if (counts(o)) {
      const key = it.sku || it.name;
      const p = products.get(key) || { sku: it.sku || '', name: it.name || '', qty: 0, sales: 0, orders: new Set() };
      p.qty += qty; p.sales += line; p.orders.add(o.order_no); products.set(key, p);
    }
  }

  /* ---- Summary ---- */
  const buckets = new Map();
  const keyOf = (d) => (range.group === 'hour' ? `${pad(d.getUTCHours())}:00` : range.group === 'day' ? ymd(d) : `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`);
  const blank = () => ({ orders: 0, pieces: 0, sales: 0, delivery: 0, total: 0, cancelled: 0, failed: 0 });
  // Every day of the month / month of the year is listed, even with no orders.
  if (range.group === 'day') for (let t = range.start; t < range.end; t += 864e5) buckets.set(ymd(new Date(t)), blank());
  if (range.group === 'month' && range.start) for (let mo = 0; mo < 12; mo++) buckets.set(`${new Date(range.start).getUTCFullYear()}-${pad(mo + 1)}`, blank());
  for (const o of orders) {
    const b = buckets.get(keyOf(o.at)) || blank();
    if (counts(o)) {
      b.orders += 1; b.pieces += o.items.reduce((s, it) => s + (Number(it.qty) || 0), 0);
      b.sales += o.subtotal; b.delivery += o.shipping; b.total += o.total;
    } else if (o.status === 'cancelled') b.cancelled += 1;
    else if (o.status === 'failed' || o.payment_status === 'failed') b.failed += 1;
    buckets.set(keyOf(o.at), b);
  }
  const label = (k) => {
    if (range.group === 'month') { const [y, m] = k.split('-'); return `${MONTHS[+m - 1]} ${y}`; }
    if (range.group === 'day') { const d = new Date(k + 'T00:00:00Z'); return `${k} (${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]})`; }
    return k;
  };
  const sum = blank();
  const summaryRows = [[{ v: range.title, s: 'title' }], ['Sales = paid orders that were not cancelled. Amounts in Rs. PayHere / Koko fees are not taken off.'], [],
    H([range.group === 'hour' ? 'Hour' : range.group === 'day' ? 'Day' : 'Month', 'Paid orders', 'Pieces sold', 'Sales (items)', 'Delivery', 'Total received', 'Cancelled', 'Payment failed'])];
  for (const [k, b] of [...buckets.entries()].sort(([a], [z]) => a.localeCompare(z))) {
    if (range.group === 'hour' && !b.orders && !b.cancelled && !b.failed) continue;
    for (const f of Object.keys(sum)) sum[f] += b[f];
    summaryRows.push([label(k), { v: b.orders, s: 'int' }, { v: b.pieces, s: 'int' }, { v: rs(b.sales), s: 'money' }, { v: rs(b.delivery), s: 'money' }, { v: rs(b.total), s: 'money' }, { v: b.cancelled, s: 'int' }, { v: b.failed, s: 'int' }]);
  }
  const summaryDataEnd = summaryRows.length; // filter/sort the period rows only, never the totals
  summaryRows.push([{ v: 'Total', s: 'bold' }, { v: sum.orders, s: 'boldInt' }, { v: sum.pieces, s: 'boldInt' }, { v: rs(sum.sales), s: 'boldMoney' }, { v: rs(sum.delivery), s: 'boldMoney' }, { v: rs(sum.total), s: 'boldMoney' }, { v: sum.cancelled, s: 'boldInt' }, { v: sum.failed, s: 'boldInt' }]);
  summaryRows.push([], [{ v: 'Average order', s: 'bold' }, '', '', '', '', { v: sum.orders ? Math.round(sum.total / sum.orders) / 100 : 0, s: 'boldMoney' }]);

  /* ---- Products ---- */
  const productRows = [H(['SKU', 'Product', 'Pieces sold', 'Orders', 'Sales'])];
  for (const p of [...products.values()].sort((a, b) => b.qty - a.qty || b.sales - a.sales)) {
    productRows.push([p.sku, p.name, { v: p.qty, s: 'int' }, { v: p.orders.size, s: 'int' }, { v: rs(p.sales), s: 'money' }]);
  }

  const file = buildXlsx([
    { name: 'Summary', rows: summaryRows, header: 3, filterTo: summaryDataEnd, widths: [20, 12, 12, 15, 13, 15, 11, 14] },
    { name: 'Orders', rows: orderRows, header: 3, widths: [17, 11, 7, 15, 9, 17, 16, 22, 14, 26, 36, 14, 13, 11, 44, 7, 12, 11, 12, 14, 16, 30] },
    { name: 'Items', rows: itemRows, header: 0, widths: [17, 11, 15, 22, 10, 34, 12, 10, 6, 12, 12, 60] },
    { name: 'Products', rows: productRows, header: 0, widths: [12, 38, 12, 9, 14] },
  ]);
  return { file, filename: `tuutoo-orders-${range.file}.xlsx`, count: orders.length };
}
