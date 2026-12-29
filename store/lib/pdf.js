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

const C = { ink: '#1d1b19', muted: '#7d746d', soft: '#a39a93', accent: '#9b6b57', line: '#e9e2dc', fill: '#f7f3ef', card: '#fbf9f7' };
const BADGE = { good: ['#e7f4ea', '#2f7a43'], warn: ['#fdf3dc', '#9a6b00'], bad: ['#fbe7e5', '#a8322a'], plain: ['#f1ede9', '#5c544e'] };

/** Render an order summary PDF and resolve with a Buffer. */
export async function orderPdf(order) {
  const s = getSettings();
  const thumbs = await Promise.all(order.items.map((it) => thumb(it.image)));

  return new Promise((resolve, reject) => {
    const M = 42;
    const doc = new PDFDocument({ size: 'A4', margin: M, bufferPages: true, info: { Title: `Order ${order.order_no}`, Author: s.storeName } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const PW = doc.page.width, PH = doc.page.height, W = PW - M * 2, R = M + W;
    const BOTTOM = PH - 70;
    const created = new Date(order.created_at.replace(' ', 'T') + 'Z');
    const date = created.toLocaleDateString('en-GB', { timeZone: 'Asia/Colombo', day: 'numeric', month: 'short', year: 'numeric' });
    const time = created.toLocaleTimeString('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit' });
    const site = (config.baseUrl || '').replace(/^https?:\/\//, '');

    /* ---------- Header ---------- */
    const lg = logo();
    let tx = M;
    if (lg) { doc.image(lg, M, M - 4, { width: 46 }); tx = M + 58; }
    doc.font('Helvetica-Bold').fontSize(19).fillColor(C.ink).text(s.storeName.toUpperCase(), tx, M + 2, { characterSpacing: 2.2, lineBreak: false });
    doc.font('Helvetica').fontSize(8.5).fillColor(C.muted);
    const contact = [s.address, [s.contactPhone, s.contactEmail].filter(Boolean).join('   ·   '), site].filter(Boolean);
    doc.text(contact.join('\n'), tx, M + 26, { width: 300, lineGap: 1.5 });

    doc.font('Helvetica-Bold').fontSize(8).fillColor(C.accent).text('ORDER', R - 200, M + 2, { width: 200, align: 'right', characterSpacing: 2 });
    doc.font('Helvetica-Bold').fontSize(16).fillColor(C.ink).text(order.order_no, R - 200, M + 14, { width: 200, align: 'right' });
    doc.font('Helvetica').fontSize(9).fillColor(C.muted).text(`${date}  ·  ${time}`, R - 200, M + 35, { width: 200, align: 'right' });

    let y = Math.max(doc.y, M + 66) + 12;
    doc.moveTo(M, y).lineTo(R, y).lineWidth(1.2).strokeColor(C.accent).stroke();
    y += 16;

    /* ---------- Status badges ---------- */
    const ps = order.payment_status;
    const tone = ps === 'paid' ? 'good' : ps === 'failed' || ps === 'cancelled' ? 'bad' : 'warn';
    const ot = order.status === 'cancelled' || order.status === 'failed' ? 'bad' : order.status === 'pending_payment' ? 'warn' : 'plain';
    const badges = [
      ['PAYMENT', PAY_STATUS[ps] || ps, tone],
      ['ORDER STATUS', order.status === 'paid' ? 'Confirmed' : STATUS[order.status] || order.status, ot],
      ['METHOD', METHOD[order.payment_method] || String(order.payment_method || '').toUpperCase(), 'plain'],
      ...(order.payment_ref ? [['REFERENCE', String(order.payment_ref), 'plain']] : []),
    ];
    const gap = 8, bw = (W - gap * (badges.length - 1)) / badges.length;
    badges.forEach(([label, val, t], i) => {
      const x = M + i * (bw + gap);
      const [bg, fg] = BADGE[t];
      doc.roundedRect(x, y, bw, 38, 6).fill(bg);
      doc.font('Helvetica-Bold').fontSize(6.8).fillColor(C.muted).text(label, x + 10, y + 8, { width: bw - 20, characterSpacing: 1.2, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(10).fillColor(fg).text(val, x + 10, y + 20, { width: bw - 20, lineBreak: false, ellipsis: true });
    });
    y += 38 + 16;

    /* ---------- Customer cards ---------- */
    const c = order.customer;
    const cw = (W - 12) / 2;
    const addr = [c.address, [c.city, c.district].filter(Boolean).join(', ') + (c.postalCode ? ' ' + c.postalCode : '')].filter(Boolean).join('\n');
    const card = (x, title, lines) => {
      doc.font('Helvetica-Bold').fontSize(10.5);
      const h1 = doc.heightOfString(lines[0], { width: cw - 24 });
      doc.font('Helvetica').fontSize(9.5);
      const h2 = doc.heightOfString(lines.slice(1).join('\n') || ' ', { width: cw - 24, lineGap: 2 });
      return { x, title, lines, h: 34 + h1 + h2 + 12 };
    };
    const cards = [
      card(M, 'DELIVER TO', [`${c.firstName} ${c.lastName}`.trim(), addr]),
      card(M + cw + 12, 'CONTACT', [c.phone || '', c.email || '']),
    ];
    const ch = Math.max(...cards.map((k) => k.h));
    for (const k of cards) {
      doc.roundedRect(k.x, y, cw, ch, 6).fillAndStroke(C.card, C.line);
      doc.font('Helvetica-Bold').fontSize(6.8).fillColor(C.accent).text(k.title, k.x + 12, y + 11, { characterSpacing: 1.4 });
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(C.ink).text(k.lines[0], k.x + 12, y + 25, { width: cw - 24 });
      doc.font('Helvetica').fontSize(9.5).fillColor(C.muted).text(k.lines.slice(1).join('\n'), k.x + 12, doc.y + 2, { width: cw - 24, lineGap: 2 });
    }
    y += ch + 12;

    if (order.notes) {
      doc.font('Helvetica').fontSize(9.5);
      const nh = doc.heightOfString(order.notes, { width: W - 90 }) + 18;
      doc.roundedRect(M, y, W, nh, 6).fill('#fdf6ec');
      doc.font('Helvetica-Bold').fontSize(6.8).fillColor(C.accent).text('CUSTOMER NOTE', M + 12, y + 10.5, { characterSpacing: 1.2 });
      doc.font('Helvetica').fontSize(9.5).fillColor(C.ink).text(order.notes, M + 90, y + 9, { width: W - 102 });
      y += nh + 12;
    }
    y += 6;

    /* ---------- Items ---------- */
    const col = { img: M + 8, item: M + 56, size: M + 285, qty: M + 340, price: M + 368, total: M + 440 };
    const header = () => {
      doc.roundedRect(M, y, W, 24, 5).fill(C.fill);
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.muted);
      const ty = y + 8.5;
      doc.text('ITEM', col.item, ty, { characterSpacing: 1 }).text('SIZE', col.size, ty, { characterSpacing: 1 }).text('QTY', col.qty, ty, { characterSpacing: 1 })
        .text('PRICE', col.price, ty, { width: 62, align: 'right', characterSpacing: 1 })
        .text('TOTAL', col.total, ty, { width: R - 8 - col.total, align: 'right', characterSpacing: 1 });
      y += 24 + 10;
    };
    const newPage = () => { doc.addPage(); y = M; header(); };
    header();

    order.items.forEach((it, i) => {
      const extra = [];
      if (it.sku) extra.push(it.sku);
      if (it.color) extra.push(`Colour: ${it.color}`);
      if (it.fabric) extra.push(`Fabric: ${it.fabric.name} (made to order)`);
      doc.font('Helvetica-Bold').fontSize(10);
      const nameH = doc.heightOfString(it.name, { width: col.size - col.item - 12 });
      const rowH = Math.max(thumbs[i] ? 60 : 0, nameH + extra.length * 12 + 4);
      if (y + rowH > BOTTOM - 20) newPage();

      const top = y;
      if (thumbs[i]) {
        doc.save().roundedRect(col.img, top, 40, 50, 4).clip().image(thumbs[i], col.img, top, { width: 40, height: 50 }).restore();
        doc.roundedRect(col.img, top, 40, 50, 4).lineWidth(0.5).strokeColor(C.line).stroke();
      }
      doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(it.name, col.item, top + 2, { width: col.size - col.item - 12 });
      doc.font('Helvetica').fontSize(8.5).fillColor(C.muted);
      for (const e of extra) doc.text(e, col.item, doc.y + 1.5, { width: col.size - col.item - 12 });
      const after = doc.y;
      doc.font('Helvetica').fontSize(10).fillColor(C.ink)
        .text(String(it.size || '—'), col.size, top + 2, { width: 55 })
        .text(String(it.qty), col.qty, top + 2, { width: 30 })
        .text(formatLKR(it.price).replace('Rs. ', ''), col.price, top + 2, { width: 62, align: 'right' });
      doc.font('Helvetica-Bold').text(formatLKR(it.price * it.qty).replace('Rs. ', ''), col.total, top + 2, { width: R - 8 - col.total, align: 'right' });
      y = Math.max(after, top + (thumbs[i] ? 50 : 0)) + 8;

      const box = (title, lines) => {
        doc.font('Helvetica').fontSize(8.8);
        const h = doc.heightOfString(lines.join('\n'), { width: W - col.item + M - 28, lineGap: 2 }) + 28;
        if (y + h > BOTTOM) newPage();
        doc.roundedRect(col.item, y, R - col.item, h, 5).fill('#fbf3ee');
        doc.font('Helvetica-Bold').fontSize(7).fillColor(C.accent).text(title, col.item + 10, y + 9, { characterSpacing: 1.1 });
        doc.font('Helvetica').fontSize(8.8).fillColor(C.ink).text(lines.join('\n'), col.item + 10, y + 21, { width: R - col.item - 20, lineGap: 2 });
        y += h + 8;
      };
      if (it.custom) {
        const m = Object.entries(it.custom.measurements || {}).map(([k, v]) => `${MEASUREMENT_LABELS[k] || k}: ${v}`).join('   ·   ');
        box(`CUSTOM MEASUREMENTS (CM) — ${it.custom.source === '3d-avatar' ? 'FROM 3D AVATAR, REVIEWED BY CUSTOMER' : 'ENTERED BY CUSTOMER'}`,
          [m, ...(it.custom.note ? [`Customer note: ${it.custom.note}`] : [])]);
      }
      if (it.pack) {
        box('GIFT PACK — PACK THESE TOGETHER', [
          ...it.pack.items.map((x) => `•  ${x.name}${x.sku ? '  (' + x.sku + ')' : ''}  —  Size ${x.size}${x.color ? '  ·  ' + x.color : ''}${it.qty > 1 ? '  ×' + it.qty : ''}`),
          ...(it.pack.extras || []).map((e) => `•  ${e}`),
        ]);
      }
      doc.moveTo(M, y).lineTo(R, y).lineWidth(0.6).strokeColor(C.line).stroke();
      y += 10;
    });

    /* ---------- Totals ---------- */
    const tw = 230, tx0 = R - tw;
    if (y + 110 > BOTTOM) { doc.addPage(); y = M; }
    y += 4;
    const trow = (label, val) => {
      doc.font('Helvetica').fontSize(9.5).fillColor(C.muted).text(label, tx0 + 14, y, { width: 110 });
      doc.font('Helvetica').fontSize(9.5).fillColor(C.ink).text(val, tx0 + 124, y, { width: tw - 138, align: 'right' });
      y += 17;
    };
    const count = order.items.reduce((n, it) => n + (Number(it.qty) || 0), 0);
    trow(`Subtotal (${count} item${count === 1 ? '' : 's'})`, formatLKR(order.subtotal));
    trow('Delivery', order.shipping ? formatLKR(order.shipping) : 'Free');
    y += 4;
    doc.roundedRect(tx0, y, tw, 36, 6).fill(C.ink);
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#d9cfc7').text('TOTAL', tx0 + 14, y + 14, { characterSpacing: 1.5 });
    doc.font('Helvetica-Bold').fontSize(14).fillColor('#ffffff').text(formatLKR(order.total), tx0 + 70, y + 11, { width: tw - 84, align: 'right' });
    y += 36;

    if (order.items.some((it) => it.custom)) {
      y += 22;
      doc.font('Helvetica').fontSize(7.8).fillColor(C.soft)
        .text('Custom measurements come from the customer (3D avatar estimate reviewed by the customer, or manual entry). Please confirm with the customer before cutting fabric if any value looks unusual.', M, y, { width: W });
    }

    /* ---------- Footer on every page ---------- */
    const range = doc.bufferedPageRange();
    for (let p = range.start; p < range.start + range.count; p++) {
      doc.switchToPage(p);
      doc.page.margins.bottom = 0; // writing below the margin must not start a new page
      const fy = PH - 46;
      doc.moveTo(M, fy).lineTo(R, fy).lineWidth(0.6).strokeColor(C.line).stroke();
      doc.font('Helvetica').fontSize(8).fillColor(C.muted)
        .text(`Thank you for shopping with ${s.storeName}${site ? '  ·  ' + site : ''}`, M, fy + 10, { width: W - 80, lineBreak: false });
      doc.text(`Page ${p - range.start + 1} of ${range.count}`, R - 80, fy + 10, { width: 80, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}
