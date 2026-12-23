// Emails to the customer about their order: a thank-you when the payment goes through, and a
// "handed to the courier" note with the courier name and tracking number. The owner can edit the
// subject and wording of each in Admin → Settings → Customer emails; {placeholders} are filled in per order.
import { config } from './config.js';
import { db, getSettings } from './db.js';
import { bad, formatLKR, json } from './util.js';
import { mailReady, sendMail } from './mail.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const oneLine = (s) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim();

export const CUSTOMER_MAIL_KINDS = ['confirmation', 'shipped'];

export const DEFAULT_CUSTOMER_MAILS = {
  confirmation: {
    on: true,
    subject: 'Thank you for your order {orderNo}',
    body: `Hi {firstName},

Thank you for shopping with {storeName}! We have received your order {orderNo} and your payment of {total}.

Our team is now preparing your order with care. We will email you again as soon as it is handed over to our courier, with the tracking details.

If you have any questions, simply reply to this email or message us on WhatsApp at {phone}.

With love,
{storeName}`,
  },
  shipped: {
    on: true,
    subject: 'Your order {orderNo} is on its way',
    body: `Hi {firstName},

Good news! Your order {orderNo} has been packed and handed over to {courier}.

Tracking number: {trackingNo}
Track your parcel: {trackingLink}

The courier will contact you on your mobile number before delivery. Please keep your phone close by.

Thank you for shopping with us. We hope you love your new pieces!

With love,
{storeName}`,
  },
};

export const PLACEHOLDERS = {
  firstName: 'Customer’s first name',
  lastName: 'Customer’s last name',
  orderNo: 'Order number',
  total: 'Order total',
  courier: 'Courier company',
  trackingNo: 'Tracking number',
  trackingLink: 'Tracking link',
  storeName: 'Store name',
  phone: 'Shop phone / WhatsApp',
  email: 'Shop email',
};
// A line that uses one of these is left out when that value is empty (e.g. no tracking link).
const DROP_LINE_WHEN_EMPTY = ['courier', 'trackingNo', 'trackingLink'];

/** The owner's saved wording, with the default for anything not saved. */
export function customerMails(s = getSettings()) {
  const saved = s.customerMails || {};
  return Object.fromEntries(CUSTOMER_MAIL_KINDS.map((k) => {
    const d = DEFAULT_CUSTOMER_MAILS[k], v = saved[k] || {};
    return [k, { on: v.on ?? d.on, subject: v.subject || d.subject, body: v.body || d.body }];
  }));
}

/** Validate an admin edit of the templates. Empty subject/body means "use the default". */
export function cleanCustomerMails(input) {
  const out = {};
  for (const k of CUSTOMER_MAIL_KINDS) {
    const v = input?.[k];
    if (!v || typeof v !== 'object') continue;
    const subject = oneLine(v.subject).slice(0, 160);
    const body = String(v.body ?? '').replace(/\r\n?/g, '\n').trim();
    if (body.length > 4000) throw bad('An email message is too long (4000 characters at most).');
    out[k] = { on: v.on !== false, subject: subject === DEFAULT_CUSTOMER_MAILS[k].subject ? '' : subject, body: body === DEFAULT_CUSTOMER_MAILS[k].body ? '' : body };
  }
  return out;
}

export const orderPageLink = (o) => `${config.baseUrl.replace(/\/$/, '')}/order.html?no=${encodeURIComponent(o.order_no)}&t=${encodeURIComponent(o.access_token)}`;

function values(order, s) {
  const c = order.customer || {};
  return {
    firstName: oneLine(c.firstName) || 'there',
    lastName: oneLine(c.lastName),
    orderNo: order.order_no,
    total: formatLKR(order.total),
    courier: oneLine(order.courier),
    trackingNo: oneLine(order.tracking_no),
    trackingLink: oneLine(order.tracking_url),
    storeName: s.storeName || 'Tuutoo Clothing',
    phone: s.contactPhone || '',
    email: s.contactEmail || '',
  };
}

function fill(template, v) {
  const lines = String(template).split('\n').filter((line) => !DROP_LINE_WHEN_EMPTY.some((k) => line.includes(`{${k}}`) && !v[k]));
  return lines.join('\n').replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
}

function itemLine(i) {
  const bits = [i.name];
  if (i.color) bits.push(i.color);
  if (i.fabric?.name) bits.push(`Fabric: ${i.fabric.name}`);
  if (i.size) bits.push(`Size ${i.size}`);
  return `${bits.join(' · ')} × ${i.qty}`;
}

/** Build one customer email for an order. `tpl` lets the admin preview unsaved wording. */
export function renderCustomerMail(kind, order, tpl) {
  const s = getSettings();
  const t = tpl || customerMails(s)[kind];
  const v = values(order, s);
  const subject = oneLine(fill(t.subject, v)).slice(0, 180);
  const body = fill(t.body, v).trim();
  const c = order.customer || {};
  const address = [c.address, c.city, c.district, c.postalCode].filter(Boolean).join(', ');
  const link = orderPageLink(order);
  const items = (order.items || []).map(itemLine);

  const summary = kind === 'confirmation'
    ? ['', `Order ${order.order_no}`, ...items.map((l) => `- ${l}`), `Delivery: ${order.shipping ? formatLKR(order.shipping) : 'Free'}`, `Total: ${formatLKR(order.total)}`, `Deliver to: ${address}`]
    : [];
  const text = [body, ...summary, '', `View your order: ${link}`].join('\n');

  const para = (p) => `<p style="font-size:15px;line-height:1.6;margin:0 0 14px">${esc(p).replace(/\n/g, '<br>').replace(/(https:\/\/[^\s<]+)/g, '<a href="$1" style="color:#141414">$1</a>')}</p>`;
  const track = kind === 'shipped' && v.courier
    ? `<table style="font-size:14px;border-collapse:collapse;background:#f6f6f3;width:100%;margin:6px 0 18px"><tr><td style="padding:12px 16px">
        <div style="color:#7a7a76;font-size:11px;letter-spacing:.18em">COURIER</div><div style="font-size:16px;font-weight:700;margin:2px 0 8px">${esc(v.courier)}</div>
        ${v.trackingNo ? `<div style="color:#7a7a76;font-size:11px;letter-spacing:.18em">TRACKING NUMBER</div><div style="font-size:18px;font-weight:700;letter-spacing:.06em">${esc(v.trackingNo)}</div>` : ''}
      </td></tr></table>`
    : '';
  const orderBox = kind === 'confirmation'
    ? `<table style="font-size:14px;border-collapse:collapse;width:100%;border-top:1px solid #e4e4df;margin:8px 0 18px">
        <tr><td colspan="2" style="padding:12px 0 6px;font-weight:700">Order ${esc(order.order_no)}</td></tr>
        ${items.map((l) => `<tr><td colspan="2" style="padding:3px 0;color:#333">${esc(l)}</td></tr>`).join('')}
        <tr><td style="padding:8px 0 2px;color:#7a7a76">Delivery</td><td style="padding:8px 0 2px;text-align:right">${esc(order.shipping ? formatLKR(order.shipping) : 'Free')}</td></tr>
        <tr><td style="padding:2px 0;font-weight:700">Total</td><td style="padding:2px 0;text-align:right;font-weight:700">${esc(formatLKR(order.total))}</td></tr>
        <tr><td colspan="2" style="padding:10px 0 0;color:#7a7a76">Deliver to: ${esc(address)}</td></tr>
      </table>`
    : '';
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#141414">
  <p style="font-size:20px;font-weight:700;letter-spacing:.14em;margin:0 0 4px">TUUTOO</p>
  <p style="font-size:11px;letter-spacing:.22em;color:#7a7a76;margin:0 0 24px">CLOTHING</p>
  ${track}
  ${body.split(/\n{2,}/).map(para).join('')}
  ${orderBox}
  <p style="margin:22px 0"><a href="${esc(link)}" style="background:#141414;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:14px">View your order</a></p>
</div>`;
  return { subject, text, html };
}

/** Send one customer email and remember the result on the order. Returns a short status string. */
export async function sendCustomerMail(kind, order, { force = false } = {}) {
  const t = customerMails()[kind];
  let status;
  if (!t) status = 'unknown email';
  else if (!t.on && !force) status = 'turned off in Settings';
  else if (!mailReady()) status = 'email not set up';
  else if (!order.customer?.email) status = 'no customer email';
  else {
    const { subject, text, html } = renderCustomerMail(kind, order);
    const replyTo = getSettings().contactEmail || undefined;
    try {
      await sendMail({ to: order.customer.email, subject, text, html, replyTo });
      status = `sent ${new Date().toISOString()}`;
    } catch (e) {
      console.error('[customer mail]', e.message);
      status = `failed: ${e.message}`.slice(0, 300);
    }
  }
  const log = { ...json(db.prepare('SELECT customer_mail FROM orders WHERE order_no = ?').get(order.order_no)?.customer_mail, {}), [kind]: status };
  db.prepare('UPDATE orders SET customer_mail = ? WHERE order_no = ?').run(JSON.stringify(log), order.order_no);
  return status;
}
