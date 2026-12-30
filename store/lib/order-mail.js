// Emails the shop owner when an order is paid, with the order PDF attached.
// Goes to Settings → "Order alert email", or ADMIN_EMAIL when that is empty.
import { config } from './config.js';
import { getSettings } from './db.js';
import { formatLKR } from './util.js';
import { mailReady, sendMail } from './mail.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Keep header lines clean: no line breaks from customer input in the subject.
const oneLine = (s) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim();

export const orderAlertTo = () => (getSettings().orderEmail || config.mail.adminEmail || '').trim();

function itemLine(i) {
  const bits = [i.name];
  if (i.color) bits.push(i.color);
  if (i.fabric?.name) bits.push(`Fabric: ${i.fabric.name}`);
  if (i.size) bits.push(`Size ${i.size}`);
  if (i.custom) bits.push('Custom measurements');
  return `${bits.join(' · ')} × ${i.qty} — ${formatLKR(i.price * i.qty)}`;
}

export function orderAlertMail(order) {
  const c = order.customer || {};
  const name = oneLine(`${c.firstName || ''} ${c.lastName || ''}`);
  const address = [c.address, c.city, c.district, c.postalCode].filter(Boolean).join(', ');
  const link = `${config.baseUrl.replace(/\/$/, '')}${config.adminPath}/#/orders/${encodeURIComponent(order.order_no)}`;
  const items = order.items.map(itemLine);
  const totals = [
    `Subtotal: ${formatLKR(order.subtotal)}`,
    `Delivery: ${order.shipping ? formatLKR(order.shipping) : 'Free'}`,
    `Total: ${formatLKR(order.total)} (paid by ${order.payment_method})`,
  ];
  const subject = oneLine(`New order ${order.order_no} — ${formatLKR(order.total)} — ${name}`).slice(0, 180);
  const text = [
    `New paid order ${order.order_no}`, '',
    `Customer: ${name}`, `Phone: ${c.phone || ''}`, `Email: ${c.email || ''}`, `Address: ${address}`, '',
    'Items:', ...items.map((l) => `- ${l}`), '', ...totals,
    ...(order.notes ? ['', `Customer note: ${order.notes}`] : []),
    '', `Open in admin: ${link}`, 'The order PDF is attached.', '', '— TUUTOO Clothing',
  ].join('\n');
  const row = (k, v) => `<tr><td style="padding:4px 12px 4px 0;color:#7a7a76;vertical-align:top">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#141414">
  <p style="font-size:20px;font-weight:700;letter-spacing:.14em;margin:0 0 4px">TUUTOO</p>
  <p style="font-size:11px;letter-spacing:.22em;color:#7a7a76;margin:0 0 24px">CLOTHING · NEW ORDER</p>
  <h1 style="font-size:20px;margin:0 0 6px">Order ${esc(order.order_no)}</h1>
  <p style="font-size:24px;font-weight:700;background:#fff6d6;border-left:4px solid #ffcc2c;padding:10px 16px;margin:12px 0 20px">${esc(formatLKR(order.total))} paid</p>
  <table style="font-size:14px;border-collapse:collapse;margin-bottom:18px">${row('Customer', name)}${row('Phone', c.phone)}${row('Email', c.email)}${row('Address', address)}</table>
  <h2 style="font-size:15px;margin:0 0 8px">Items</h2>
  <ul style="font-size:14px;line-height:1.6;padding-left:18px;margin:0 0 14px">${items.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
  <p style="font-size:14px;line-height:1.6;margin:0 0 14px">${totals.map(esc).join('<br>')}</p>
  ${order.notes ? `<p style="font-size:14px;margin:0 0 14px"><strong>Customer note:</strong> ${esc(order.notes)}</p>` : ''}
  <p style="margin:22px 0"><a href="${esc(link)}" style="background:#141414;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-size:14px">Open order in admin</a></p>
  <p style="font-size:12px;color:#7a7a76">The order PDF is attached.</p>
</div>`;
  return { subject, text, html };
}

/** Send the alert. Returns a short status string saved on the order. */
export async function emailOrderAlert(order, pdfBuffer) {
  const to = orderAlertTo();
  if (!mailReady()) return 'email not set up';
  if (!to) return 'no order alert email in Settings';
  const { subject, text, html } = orderAlertMail(order);
  try {
    await sendMail({ to, subject, text, html, attachments: [{ filename: `Order-${order.order_no}.pdf`, content: pdfBuffer, contentType: 'application/pdf' }] });
    return `sent ${new Date().toISOString()}`;
  } catch (e) {
    console.error('[order mail]', e.message);
    return `failed: ${e.message}`.slice(0, 300);
  }
}
