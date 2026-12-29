import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { formatLKR } from './util.js';
import { getSettings } from './db.js';
import { config } from './config.js';

export const MEASUREMENT_LABELS = {
  height: 'Height', bust: 'Bust', chest: 'Bust / chest', waist: 'Waist', hips: 'Hips',
  shoulder: 'Shoulder width', arm: 'Arm length', inseam: 'Inseam', length: 'Dress length', sleeve: 'Sleeve length',
};

const STATUS = {
  pending_payment: 'Awaiting payment', paid: 'Paid', processing: 'Preparing', ready: 'Ready to ship', shipped: 'With courier',
  delivered: 'Delivered', cancelled: 'Cancelled', failed: 'Payment failed',
};
const PAY_STATUS = { paid: 'Paid', pending: 'Awaiting payment', failed: 'Failed', cancelled: 'Cancelled', refunded: 'Refunded' };
const METHOD = { payhere: 'PayHere', koko: 'Koko', cod: 'Cash on delivery', bank: 'Bank transfer' };

const LOGO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'img', 'logo-512.png');
let logoBuf;
function logo() {
  if (logoBuf === undefined) { try { logoBuf = fs.readFileSync(LOGO); } catch { logoBuf = null; } }
  return logoBuf;
}

/** Product thumbnail as PNG (PDFKit can't read WebP). Only files inside the uploads folder are read. */
async function thumb(src) {
  if (typeof src !== 'string' || !src.startsWith('/uploads/')) return null;
  const root = path.resolve(config.uploadDir);
  const file = path.resolve(root, src.slice('/uploads/'.length));
  if (!file.startsWith(root + path.sep)) return null;
  try {
    return await sharp(file).resize(96, 120, { fit: 'cover' }).flatten({ background: '#ffffff' }).png().toBuffer();
  } catch { return null; }
}

const C = { ink: '#1d1b19', text: '#3b3631', muted: '#857b73', line: '#e4ddd6', rule: '#1d1b19', accent: '#9b6b57', good: '#2f7a43', warn: '#9a6b00', bad: '#a8322a' };

/** Render an order summary PDF and resolve with a Buffer. */
export async function orderPdf(order) {
  const s = getSettings();
  const thumbs = await Promise.all(order.items.map((it) => thumb(it.image)));

  return new Promise((resolve, reject) => {
    const M = 48;
    const doc = new PDFDocument({ size: 'A4', margins: { top: 40, bottom: 40, left: M, right: M }, bufferPages: true, info: { Title: `Order ${order.order_no}`, Author: s.storeName } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const PW = doc.page.width, PH = doc.page.height, W = PW - M * 2, R = M + W;
    const FOOT = PH - 58;              // footer rule
    const BOTTOM = FOOT - 24;          // content must stay above this
    const created = new Date(order.created_at.replace(' ', 'T') + 'Z');
    const date = created.toLocaleDateString('en-GB', { timeZone: 'Asia/Colombo', day: 'numeric', month: 'long', year: 'numeric' });
    const time = created.toLocaleTimeString('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit' });
    const site = (config.baseUrl || '').replace(/^https?:\/\//, '');
    const label = (t, x, y, o = {}) => doc.font('Helvetica-Bold').fontSize(7).fillColor(C.muted).text(t.toUpperCase(), x, y, { characterSpacing: 1.3, ...o });

    /* ---------- Header (every page) ---------- */
    const header = (full) => {
      const top = 40;
      const lg = logo();
      let tx = M;
      if (lg) { doc.image(lg, M, top - 2, { width: full ? 40 : 26 }); tx = M + (full ? 52 : 36); }
      doc.font('Helvetica-Bold').fontSize(full ? 17 : 12).fillColor(C.ink).text(s.storeName.toUpperCase(), tx, top + (full ? 4 : 7), { characterSpacing: 2, lineBreak: false });
      if (full && s.tagline) doc.font('Helvetica').fontSize(8).fillColor(C.muted).text(s.tagline, tx, top + 25, { characterSpacing: 0.4, lineBreak: false });
      const lines = [s.contactPhone, s.contactEmail, site].filter(Boolean);
      doc.font('Helvetica').fontSize(8.5).fillColor(C.text);
      if (full) lines.forEach((l, i) => doc.text(l, R - 220, top + 2 + i * 12, { width: 220, align: 'right', lineBreak: false }));
      else doc.text(`Order ${order.order_no}`, R - 220, top + 9, { width: 220, align: 'right', lineBreak: false });
      const y = top + (full ? 48 : 36);
      doc.moveTo(M, y).lineTo(R, y).lineWidth(0.8).strokeColor(C.rule).stroke();
      return y + (full ? 26 : 20);
    };

    let y = header(true);

    /* ---------- Title + order facts ---------- */
    doc.font('Helvetica-Bold').fontSize(22).fillColor(C.ink).text('Order', M, y);
    doc.font('Helvetica').fontSize(10).fillColor(C.muted).text(order.order_no, M, y + 28);

    const ps = order.payment_status;
    const payColor = ps === 'paid' ? C.good : ps === 'failed' || ps === 'cancelled' ? C.bad : C.warn;
    const facts = [
      ['Date', `${date}, ${time}`],
      ['Payment', PAY_STATUS[ps] || ps, payColor],
      ['Status', order.status === 'paid' ? 'Confirmed' : STATUS[order.status] || order.status],
      ['Method', METHOD[order.payment_method] || String(order.payment_method || '').toUpperCase()],
      ...(order.payment_ref ? [['Reference', String(order.payment_ref)]] : []),
    ];
    const fx = R - 230;
    facts.forEach(([k, v, color], i) => {
      const fy = y + 2 + i * 15;
      doc.font('Helvetica').fontSize(9).fillColor(C.muted).text(k, fx, fy, { width: 80, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(9).fillColor(color || C.ink).text(v, fx + 80, fy, { width: 150, align: 'right', lineBreak: false });
    });
    y = Math.max(y + 52, y + 2 + facts.length * 15) + 22;

    /* ---------- Customer ---------- */
    const c = order.customer;
    const half = (W - 30) / 2;
    label('Deliver to', M, y);
    label('Contact', M + half + 30, y);
    y += 14;
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor(C.ink).text(`${c.firstName} ${c.lastName}`.trim(), M, y, { width: half });
    doc.font('Helvetica').fontSize(9.5).fillColor(C.text)
      .text([c.address, [c.city, c.district].filter(Boolean).join(', ') + (c.postalCode ? ' ' + c.postalCode : '')].filter(Boolean).join('\n'), M, doc.y + 3, { width: half, lineGap: 2 });
    const leftEnd = doc.y;
    doc.font('Helvetica').fontSize(9.5).fillColor(C.text).text([c.phone, c.email].filter(Boolean).join('\n'), M + half + 30, y, { width: half, lineGap: 2 });
    y = Math.max(leftEnd, doc.y);

    if (order.notes) {
      y += 14;
      label('Customer note', M, y);
      doc.font('Helvetica-Oblique').fontSize(9.5).fillColor(C.text).text(order.notes, M, y + 13, { width: W });
      y = doc.y;
    }
    y += 26;

    /* ---------- Items ---------- */
    const col = { img: M, item: M + 48, size: M + 270, qty: M + 330, price: M + 365, total: M + 432 };
    const tableHead = () => {
      doc.moveTo(M, y).lineTo(R, y).lineWidth(0.8).strokeColor(C.rule).stroke();
      const ty = y + 8;
      label('Item', col.item, ty); label('Size', col.size, ty); label('Qty', col.qty, ty);
      label('Price', col.price, ty, { width: 62, align: 'right' });
      label('Total', col.total, ty, { width: R - col.total, align: 'right' });
      y += 24;
      doc.moveTo(M, y).lineTo(R, y).lineWidth(0.5).strokeColor(C.line).stroke();
      y += 12;
    };
    const newPage = () => { doc.addPage(); y = header(false); tableHead(); };
    tableHead();

    order.items.forEach((it, i) => {
      const extra = [];
      if (it.sku) extra.push(it.sku);
      if (it.color) extra.push(`Colour: ${it.color}`);
      if (it.fabric) extra.push(`Fabric: ${it.fabric.name} (made to order)`);
      const nw = col.size - col.item - 14;
      doc.font('Helvetica-Bold').fontSize(9.8);
      const rowH = Math.max(thumbs[i] ? 48 : 0, doc.heightOfString(it.name, { width: nw }) + extra.length * 12);
      if (y + rowH > BOTTOM) newPage();

      const top = y;
      if (thumbs[i]) doc.image(thumbs[i], col.img, top, { width: 36, height: 45 });
      doc.font('Helvetica-Bold').fontSize(9.8).fillColor(C.ink).text(it.name, col.item, top + 1, { width: nw });
      doc.font('Helvetica').fontSize(8.5).fillColor(C.muted);
      for (const e of extra) doc.text(e, col.item, doc.y + 1.5, { width: nw });
      const after = doc.y;
      doc.font('Helvetica').fontSize(9.8).fillColor(C.ink)
        .text(String(it.size || '—'), col.size, top + 1, { width: 55 })
        .text(String(it.qty), col.qty, top + 1, { width: 30 })
        .text(formatLKR(it.price).replace('Rs. ', ''), col.price, top + 1, { width: 62, align: 'right' })
        .text(formatLKR(it.price * it.qty).replace('Rs. ', ''), col.total, top + 1, { width: R - col.total, align: 'right' });
      y = Math.max(after, top + (thumbs[i] ? 45 : 0)) + 10;

      const detail = (title, lines) => {
        doc.font('Helvetica').fontSize(8.6);
        const h = doc.heightOfString(lines.join('\n'), { width: R - col.item - 12, lineGap: 2 }) + 14;
        if (y + h > BOTTOM) newPage();
        doc.moveTo(col.item, y).lineTo(col.item, y + h - 2).lineWidth(1.5).strokeColor(C.accent).stroke();
        doc.font('Helvetica-Bold').fontSize(7).fillColor(C.accent).text(title, col.item + 10, y, { characterSpacing: 1.1 });
        doc.font('Helvetica').fontSize(8.6).fillColor(C.text).text(lines.join('\n'), col.item + 10, y + 12, { width: R - col.item - 12, lineGap: 2 });
        y = doc.y + 10;
      };
      if (it.custom) {
        const m = Object.entries(it.custom.measurements || {}).map(([k, v]) => `${MEASUREMENT_LABELS[k] || k}: ${v}`).join('   ·   ');
        detail(`CUSTOM MEASUREMENTS (CM) — ${it.custom.source === '3d-avatar' ? 'FROM 3D AVATAR, REVIEWED BY CUSTOMER' : 'ENTERED BY CUSTOMER'}`,
          [m, ...(it.custom.note ? [`Customer note: ${it.custom.note}`] : [])]);
      }
      if (it.pack) {
        detail('GIFT PACK — PACK THESE TOGETHER', [
          ...it.pack.items.map((x) => `•  ${x.name}${x.sku ? '  (' + x.sku + ')' : ''}  —  Size ${x.size}${x.color ? '  ·  ' + x.color : ''}${it.qty > 1 ? '  ×' + it.qty : ''}`),
          ...(it.pack.extras || []).map((e) => `•  ${e}`),
        ]);
      }
      doc.moveTo(M, y).lineTo(R, y).lineWidth(0.5).strokeColor(C.line).stroke();
      y += 12;
    });

    /* ---------- Totals ---------- */
    if (y + 90 > BOTTOM) { doc.addPage(); y = header(false); }
    const tx0 = R - 220;
    const count = order.items.reduce((n, it) => n + (Number(it.qty) || 0), 0);
    const trow = (k, v) => {
      doc.font('Helvetica').fontSize(9.5).fillColor(C.muted).text(k, tx0, y, { width: 120, lineBreak: false });
      doc.font('Helvetica').fontSize(9.5).fillColor(C.ink).text(v, tx0 + 110, y, { width: 110, align: 'right', lineBreak: false });
      y += 17;
    };
    y += 2;
    trow(`Subtotal (${count} item${count === 1 ? '' : 's'})`, formatLKR(order.subtotal));
    trow('Delivery', order.shipping ? formatLKR(order.shipping) : 'Free');
    y += 3;
    doc.moveTo(tx0, y).lineTo(R, y).lineWidth(0.8).strokeColor(C.rule).stroke();
    y += 10;
    doc.font('Helvetica-Bold').fontSize(11).fillColor(C.ink).text('Total', tx0, y + 2, { lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(14).text(formatLKR(order.total), tx0 + 80, y, { width: 140, align: 'right', lineBreak: false });
    y += 22;
    doc.moveTo(tx0, y).lineTo(R, y).lineWidth(0.8).strokeColor(C.rule).stroke();

    if (order.items.some((it) => it.custom)) {
      y += 26;
      if (y + 30 > BOTTOM) { doc.addPage(); y = header(false); }
      doc.font('Helvetica').fontSize(7.8).fillColor(C.muted)
        .text('Custom measurements come from the customer (3D avatar estimate reviewed by the customer, or manual entry). Please confirm with the customer before cutting fabric if any value looks unusual.', M, y, { width: W });
    }

    /* ---------- Footer (every page) ---------- */
    const range = doc.bufferedPageRange();
    for (let p = range.start; p < range.start + range.count; p++) {
      doc.switchToPage(p);
      doc.page.margins.bottom = 0; // writing below the margin must not start a new page
      doc.moveTo(M, FOOT).lineTo(R, FOOT).lineWidth(0.8).strokeColor(C.rule).stroke();
      doc.font('Helvetica-Bold').fontSize(8).fillColor(C.ink).text(s.storeName, M, FOOT + 10, { lineBreak: false });
      doc.font('Helvetica').fontSize(8).fillColor(C.muted)
        .text('Thank you for your order', M, FOOT + 22, { lineBreak: false })
        .text(site, M, FOOT + 10, { width: W, align: 'center', lineBreak: false })
        .text(`Page ${p - range.start + 1} of ${range.count}`, R - 100, FOOT + 10, { width: 100, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}
