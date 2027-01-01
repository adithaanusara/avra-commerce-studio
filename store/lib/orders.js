import fs from 'node:fs';
import path from 'node:path';
import { db, getSettings, tx } from './db.js';
import { config } from './config.js';
import { bad, str, int, json, randomToken, normalizeSriLankaPhone } from './util.js';
import { orderPdf } from './pdf.js';
import { productColors, productFabrics } from './products.js';
import { packOrderLine } from './giftpacks.js';
import { emailOrderAlert } from './order-mail.js';
import { sendCustomerMail } from './customer-mail.js';

// Later columns: owner alert result, courier details, and the customer emails sent ({kind: status}).
{
  const have = new Set(db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name));
  for (const [col, type] of [['alert_status', 'TEXT'], ['courier', 'TEXT'], ['tracking_no', 'TEXT'], ['tracking_url', 'TEXT'], ['shipped_at', 'TEXT'], ['customer_mail', 'TEXT']]) {
    if (!have.has(col)) db.exec(`ALTER TABLE orders ADD COLUMN ${col} ${type}`);
  }
}

// Order stages after payment, in order. "paid" = new order waiting to be prepared.
export const ORDER_STATUSES = ['pending_payment', 'paid', 'processing', 'ready', 'shipped', 'delivered', 'cancelled', 'failed'];
export const FULFILMENT_STATUSES = ['processing', 'ready', 'shipped', 'delivered'];

// Allowed custom measurement keys and plausible ranges (cm).
export const MEASUREMENT_RANGES = {
  height: [120, 230], bust: [60, 160], chest: [60, 160], waist: [45, 150], hips: [65, 170],
  shoulder: [28, 60], arm: [35, 90], inseam: [45, 115], length: [40, 170], sleeve: [0, 90],
};

/** Delivery fee in cents for an order going to `district` (Admin → Delivery). Free over the free-delivery
 *  amount; a district without its own fee (or no district) pays the standard fee. */
export function deliveryFee(district, subtotal, s = getSettings()) {
  if (s.freeShippingOver > 0 && subtotal >= s.freeShippingOver * 100) return 0;
  const own = s.districtFees?.[district];
  return Math.round(Number(Number.isFinite(own) ? own : s.shippingFee || 0) * 100);
}
/** Lowest and highest delivery fee in LKR across all districts (for "Rs. 350 – 450" wording). */
export function feeRange(s = getSettings()) {
  const fees = DISTRICTS.map((d) => (Number.isFinite(s.districtFees?.[d]) ? s.districtFees[d] : Number(s.shippingFee || 0)));
  return { min: Math.min(...fees), max: Math.max(...fees) };
}

export const DISTRICTS = ['Ampara', 'Anuradhapura', 'Badulla', 'Batticaloa', 'Colombo', 'Galle', 'Gampaha', 'Hambantota', 'Jaffna', 'Kalutara', 'Kandy', 'Kegalle', 'Kilinochchi', 'Kurunegala', 'Mannar', 'Matale', 'Matara', 'Monaragala', 'Mullaitivu', 'Nuwara Eliya', 'Polonnaruwa', 'Puttalam', 'Ratnapura', 'Trincomalee', 'Vavuniya'];

function parseCustom(c) {
  if (!c) return null;
  if (typeof c !== 'object') throw bad('Invalid custom measurements.');
  const source = c.source === '3d-avatar' ? '3d-avatar' : 'manual';
  const m = {};
  for (const [k, v] of Object.entries(c.measurements || {})) {
    if (!(k in MEASUREMENT_RANGES)) continue;
    if (v === '' || v == null) continue;
    const n = Math.round(Number(v) * 10) / 10;
    const [lo, hi] = MEASUREMENT_RANGES[k];
    if (!Number.isFinite(n) || n < lo || n > hi) throw bad(`Custom ${k} must be between ${lo} and ${hi} cm.`);
    m[k] = n;
  }
  const need = ['waist', 'hips'];
  if (!(m.bust || m.chest) || need.some((k) => !m[k])) throw bad('Custom size needs at least bust, waist and hip measurements.');
  return { source, measurements: m, note: str(c.note, { max: 300, name: 'Measurement note' }) };
}

function parseCustomer(c = {}) {
  const email = str(c.email, { max: 120, required: true, name: 'Email' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw bad('Enter a valid email address.');
  const phone = normalizeSriLankaPhone(c.phone);
  if (!phone) throw bad('Enter a valid Sri Lankan mobile number (e.g. 0771234567).');
  const district = str(c.district, { max: 40, name: 'District' });
  if (district && !DISTRICTS.includes(district)) throw bad('Choose a valid district.');
  return {
    firstName: str(c.firstName, { max: 60, required: true, name: 'First name' }),
    lastName: str(c.lastName, { max: 60, required: true, name: 'Last name' }),
    email,
    phone: '0' + phone.slice(2),
    address: str(c.address, { max: 250, required: true, name: 'Address' }),
    city: str(c.city, { max: 60, required: true, name: 'City' }),
    district,
    postalCode: str(c.postalCode, { max: 10, name: 'Postal code' }),
  };
}

function newOrderNo() {
  const d = new Date();
  const ymd = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = '';
  for (const b of randomToken(8)) r += alphabet[b.charCodeAt(0) % alphabet.length];
  return `TT${ymd}-${r.slice(0, 5)}`;
}

/** Validates input against the DB (never trusts client prices) and stores an order. */
export function createOrder(body, enabledMethods) {
  const method = str(body.paymentMethod, { max: 20, required: true, name: 'Payment method' });
  if (!enabledMethods.includes(method)) throw bad('That payment method is not available.');
  const customer = parseCustomer(body.customer);
  const notes = str(body.notes, { max: 500, name: 'Order note' });
  if (!Array.isArray(body.items) || body.items.length === 0) throw bad('Your cart is empty.');
  if (body.items.length > 30) throw bad('Too many items in one order.');

  const getProduct = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1');
  const items = [];
  const wanted = new Map();
  const getStock = db.prepare('SELECT stock FROM products WHERE id = ?');
  for (const raw of body.items) {
    if (raw && raw.packId != null) {
      // Gift pack: checked piece by piece; each piece of clothing uses up stock like a normal item.
      const line = packOrderLine(raw, { str, int, bad });
      for (const it of line.pack.items) {
        wanted.set(it.productId, (wanted.get(it.productId) || 0) + line.qty);
        const left = getStock.get(it.productId)?.stock ?? 0;
        if (wanted.get(it.productId) > left) throw bad(`Only ${left} left of ${it.name}${left ? '' : ' (in ' + line.name + ')'}.`);
      }
      items.push(line);
      continue;
    }
    const p = getProduct.get(int(raw.productId, { min: 1, name: 'Product' }));
    if (!p) throw bad('A product in your cart is no longer available. Please review your cart.');
    const qty = int(raw.qty, { min: 1, max: 20, name: 'Quantity' });
    const custom = raw.custom ? parseCustom(raw.custom) : null;
    let size;
    if (custom) {
      if (!p.customizable) throw bad(`${p.name} cannot be custom sized.`);
      size = 'Custom';
    } else {
      size = str(raw.size, { max: 20, required: true, name: 'Size' });
      const sizes = json(p.sizes, []);
      if (sizes.length && !sizes.includes(size)) throw bad(`Size ${size} is not available for ${p.name}.`);
    }
    // A fabric choice means the piece is made to order in that cloth: no ready-made stock used.
    let fabric = null;
    if (raw.fabric != null && raw.fabric !== '') {
      const f = productFabrics(p).find((x) => x.id === String(raw.fabric));
      if (!f) throw bad(`That fabric is no longer offered for ${p.name}. Please choose again.`);
      fabric = { id: f.id, name: f.name, thumb: f.thumb, src: f.src };
    }
    const made = !!(custom || fabric);
    if (!made) {
      wanted.set(p.id, (wanted.get(p.id) || 0) + qty);
      if (wanted.get(p.id) > p.stock) throw bad(`Only ${p.stock} left of ${p.name}.`);
    }
    const photos = json(p.images, []);
    const colors = productColors(photos).map((c) => c.name);
    let color = null;
    if (colors.length) {
      color = str(raw.color, { max: 40, name: 'Colour' }) || null;
      if (!color || !colors.includes(color)) throw bad(`Choose a colour for ${p.name}.`);
    }
    const img = (color && photos.find((im) => im.color === color)) || photos[0];
    items.push({ productId: p.id, sku: p.sku, name: p.name, price: p.price, qty, size, ...(color ? { color } : {}), ...(fabric ? { fabric } : {}), custom, image: img?.thumb || img?.src || null });
  }
  const s = getSettings();
  const subtotal = items.reduce((a, i) => a + i.price * i.qty, 0);
  const shipping = deliveryFee(customer.district, subtotal, s);
  const total = subtotal + shipping;
  if (total < 100) throw bad('Order total is too low.');

  const order_no = newOrderNo();
  const access_token = randomToken(24);
  db.prepare(`INSERT INTO orders (order_no, access_token, payment_method, customer, items, subtotal, shipping, total, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(order_no, access_token, method, JSON.stringify(customer), JSON.stringify(items), subtotal, shipping, total, notes);
  return getOrder(order_no);
}

export function hydrate(row) {
  if (!row) return null;
  return { ...row, customer: json(row.customer, {}), items: json(row.items, []) };
}

export const getOrder = (orderNo) => hydrate(db.prepare('SELECT * FROM orders WHERE order_no = ?').get(String(orderNo || '')));

/** Customer-safe view of an order. */
export function publicOrder(o) {
  return {
    orderNo: o.order_no, status: o.status, paymentStatus: o.payment_status, paymentMethod: o.payment_method,
    items: o.items.map(({ name, price, qty, size, color, fabric, custom, image, pack }) => ({ name, price, qty, size, ...(color ? { color } : {}), ...(fabric ? { fabric: { name: fabric.name, thumb: fabric.thumb } } : {}), custom: !!custom, image,
      ...(pack ? { pack: { items: pack.items.map(({ name: n, size: sz, color: c }) => ({ name: n, size: sz, ...(c ? { color: c } : {}) })), extras: pack.extras } } : {}) })),
    subtotal: o.subtotal, shipping: o.shipping, total: o.total, createdAt: o.created_at,
    customer: { firstName: o.customer.firstName, city: o.customer.city },
    ...(['shipped', 'delivered'].includes(o.status) && o.courier ? { courier: o.courier, trackingNo: o.tracking_no || '', trackingUrl: o.tracking_url || '' } : {}),
  };
}

/**
 * Apply a verified gateway result. Idempotent: a repeated "paid" callback will
 * not decrement stock or email the owner or customer twice.
 */
export async function applyPayment(orderNo, status, ref) {
  const result = tx(() => {
    const o = getOrder(orderNo);
    if (!o) return null;
    if (o.payment_status === 'paid' && status !== 'chargedback') return { order: o, changed: false };
    let orderStatus = o.status;
    if (status === 'paid') orderStatus = ['pending_payment', 'failed', 'cancelled'].includes(o.status) ? 'paid' : o.status;
    else if (status === 'cancelled' || status === 'failed') orderStatus = o.payment_status === 'paid' ? o.status : status;
    else if (status === 'chargedback') orderStatus = 'cancelled';
    db.prepare(`UPDATE orders SET payment_status = ?, status = ?, payment_ref = COALESCE(?, payment_ref), updated_at = datetime('now') WHERE id = ?`)
      .run(status, orderStatus, ref || null, o.id);
    if (status === 'paid' && !o.stock_applied) {
      const dec = db.prepare('UPDATE products SET stock = MAX(stock - ?, 0) WHERE id = ?');
      for (const it of o.items) {
        if (it.pack) { for (const x of it.pack.items) dec.run(it.qty, x.productId); }
        else if (!it.custom && !it.fabric && it.productId) dec.run(it.qty, it.productId);
      }
      db.prepare('UPDATE orders SET stock_applied = 1 WHERE id = ?').run(o.id);
    }
    return { order: getOrder(orderNo), changed: status === 'paid' };
  });
  if (result?.changed) {
    notifyOwner(result.order).catch((e) => console.error('[notify]', e));
    sendCustomerMail('confirmation', result.order).catch((e) => console.error('[customer mail]', e));
  }
  return result?.order || null;
}

export async function invoiceFor(order) {
  const buf = await orderPdf(order);
  fs.mkdirSync(config.invoiceDir, { recursive: true });
  fs.writeFileSync(path.join(config.invoiceDir, `${order.order_no}.pdf`), buf, { mode: 0o600 });
  return buf;
}

/** Make the PDF and email it to the owner; the result is shown on the order in the admin. */
export async function notifyOwner(order) {
  const buf = await invoiceFor(order);
  const status = await emailOrderAlert(order, buf);
  db.prepare('UPDATE orders SET alert_status = ? WHERE order_no = ?').run(status, order.order_no);
  return status;
}

