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

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOGO = path.join(HERE, '..', 'public', 'img', 'logo-512.png');
const SCRIPT_FONT = path.join(HERE, 'fonts', 'GreatVibes-Regular.ttf'); // SIL Open Font License (fonts/GreatVibes-OFL.txt)

/** The logo for the black header: black strokes turn white and the white background turns transparent. */
let logoPromise;
function logoOnDark() {
  logoPromise ??= (async () => {
    const { data, info } = await sharp(LOGO).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (Math.max(r, g, b) - Math.min(r, g, b) < 60) { // black / grey / white → white with matching opacity
        const lum = 0.3 * r + 0.59 * g + 0.11 * b;
        data[i] = data[i + 1] = data[i + 2] = 255;
        data[i + 3] = Math.max(0, Math.min(255, Math.round(255 - lum)));
      }
    }
    return sharp(data, { raw: info }).png().toBuffer();
  })().catch(() => null);
  return logoPromise;
}

/** Product thumbnail as PNG (PDFKit can't read WebP). Only files inside the uploads folder are read. */
async function thumb(src) {
  if (typeof src !== 'string' || !src.startsWith('/uploads/')) return null;
  const root = path.resolve(config.uploadDir);
  const file = path.resolve(root, src.slice('/uploads/'.length));
  if (!file.startsWith(root + path.sep)) return null;
  try {
    return await sharp(file).resize(84, 105, { fit: 'cover' }).flatten({ background: '#ffffff' }).png().toBuffer();
  } catch { return null; }
}

const C = {
  black: '#151413', cream: '#f8f4ec', panel: '#efe6d7', ink: '#1d1b19', text: '#3d3832', muted: '#857b72',
  line: '#e2d8c9', gold: '#c49a45', goldText: '#a87d2c', goldLight: '#e3c277', onDark: '#d8d0c4',
  good: '#2f7a43', warn: '#9a6b00', bad: '#a8322a',
};

/** Render an order summary PDF and resolve with a Buffer. */
export async function orderPdf(order) {
  const s = getSettings();
  const [thumbs, logo] = await Promise.all([Promise.all(order.items.map((it) => thumb(it.image))), logoOnDark()]);

  return new Promise((resolve, reject) => {
    const M = 46;
    const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false, bufferPages: true, info: { Title: `Order ${order.order_no}`, Author: s.storeName } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    let script = 'Helvetica-Oblique';
    try { doc.registerFont('Script', SCRIPT_FONT); script = 'Script'; } catch { /* plain fallback */ }

    doc.on('pageAdded', () => doc.rect(0, 0, doc.page.width, doc.page.height).fill(C.cream));
    const addPage = () => doc.addPage({ size: 'A4', margin: 0 });
    addPage();

    const PW = doc.page.width, PH = doc.page.height, W = PW - M * 2, R = M + W;
    const BOTTOM = PH - 128;
    const created = new Date(order.created_at.replace(' ', 'T') + 'Z');
    const date = created.toLocaleDateString('en-GB', { timeZone: 'Asia/Colombo', day: 'numeric', month: 'long', year: 'numeric' });
    const time = created.toLocaleTimeString('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit' });
    const site = (config.baseUrl || '').replace(/^https?:\/\//, '');
    const gold = (x1, y1, x2, y2) => doc.linearGradient(x1, y1, x2, y2).stop(0, '#a77b2f').stop(0.5, C.goldLight).stop(1, '#a77b2f');
    const label = (t, x, y, o = {}) => doc.font('Helvetica-Bold').fontSize(8).fillColor(C.goldText).text(t.toUpperCase(), x, y, { characterSpacing: 1.2, lineBreak: false, ...o });

    /* ---------- Header ---------- */
    const bigHeader = () => {
      doc.moveTo(0, 0).lineTo(PW, 0).lineTo(PW, 52)
        .bezierCurveTo(PW * 0.78, 50, PW * 0.64, 78, PW * 0.55, 128)
        .bezierCurveTo(PW * 0.46, 178, PW * 0.3, 196, 0, 192).closePath().fill(C.black);
      doc.moveTo(0, 199).bezierCurveTo(PW * 0.31, 204, PW * 0.48, 186, PW * 0.565, 134)
        .bezierCurveTo(PW * 0.65, 84, PW * 0.79, 60, PW, 62).lineWidth(3).strokeColor(gold(0, 199, PW, 62)).stroke();
      if (logo) doc.image(logo, M - 4, 26, { width: 62 });
      doc.font('Helvetica-Bold').fontSize(21).fillColor(gold(M, 0, M + 240, 0)).text(s.storeName.toUpperCase(), M, 98, { characterSpacing: 3.5, lineBreak: false });
      if (s.tagline) doc.font('Helvetica').fontSize(7.5).fillColor(C.onDark).text(s.tagline.toUpperCase(), M, 126, { characterSpacing: 2.2, lineBreak: false });
    };
    const smallHeader = () => {
      doc.moveTo(0, 0).lineTo(PW, 0).lineTo(PW, 34).bezierCurveTo(PW * 0.6, 34, PW * 0.4, 66, 0, 62).closePath().fill(C.black);
      doc.moveTo(0, 68).bezierCurveTo(PW * 0.4, 72, PW * 0.6, 40, PW, 40).lineWidth(2).strokeColor(gold(0, 68, PW, 40)).stroke();
      if (logo) doc.image(logo, M - 2, 10, { width: 30 });
      doc.font('Helvetica-Bold').fontSize(11).fillColor(C.goldLight).text(s.storeName.toUpperCase(), M + 34, 22, { characterSpacing: 2.5, lineBreak: false });
      doc.font('Helvetica').fontSize(8.5).fillColor(C.muted).text(`Order ${order.order_no}  ·  continued`, R - 220, 74, { width: 220, align: 'right', lineBreak: false });
      return 100;
    };

    bigHeader();

    /* ---------- Title + order facts (right) ---------- */
    doc.font('Helvetica-Bold').fontSize(28).fillColor(C.ink).text('ORDER', R - 260, 94, { width: 260, align: 'right', characterSpacing: 2, lineBreak: false });
    const ps = order.payment_status;
    const payColor = ps === 'paid' ? C.good : ps === 'failed' || ps === 'cancelled' ? C.bad : C.warn;
    const facts = [['Order no', order.order_no], ['Date', date], ['Time', time], ['Payment', PAY_STATUS[ps] || ps, payColor]];
    const fx = R - 200;
    facts.forEach(([k, v, color], i) => {
      const fy = 146 + i * 17;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(C.ink).text(k.toUpperCase(), fx, fy, { characterSpacing: 0.8, lineBreak: false });
      doc.font('Helvetica').fontSize(8.5).fillColor(C.muted).text(':', fx + 74, fy, { lineBreak: false });
      doc.font(color ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.8).fillColor(color || C.text).text(v, fx + 86, fy - 0.5, { width: 114, lineBreak: false });
    });

    /* ---------- Deliver to (left) ---------- */
    const c = order.customer;
    let y = 222;
    label('Deliver to:', M, y);
    doc.font('Helvetica-Bold').fontSize(11.5).fillColor(C.ink).text(`${c.firstName} ${c.lastName}`.trim(), M, y + 16, { width: 260 });
    doc.font('Helvetica').fontSize(9).fillColor(C.text).text([
      c.address,
      [c.city, c.district && c.district.toLowerCase() !== String(c.city || '').toLowerCase() ? c.district : ''].filter(Boolean).join(', '),
      c.phone, c.email,
    ].filter(Boolean).join('\n'), M, doc.y + 4, { width: 260, lineGap: 3 });
    y = Math.max(doc.y, 146 + facts.length * 17) + 26;

    /* ---------- Items table ---------- */
    const sep = [M + 42, M + 252, M + 302, M + 342, M + 424];
    const col = { no: M + 13, desc: M + 52, size: sep[1] + 10, qty: sep[2], price: sep[4] - 10, amount: R - 14 };
    const HEAD = 30;
    let segTop = y;
    const tableHead = () => {
      segTop = y;
      doc.roundedRect(M + 4, y + 4, W - 8, HEAD, 6).fill(C.black);
      const ty = y + 4 + 11;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(C.goldLight);
      doc.text('NO.', col.no, ty, { lineBreak: false }).text('DESCRIPTION', col.desc, ty, { lineBreak: false })
        .text('SIZE', col.size, ty, { lineBreak: false }).text('QTY', col.qty, ty, { width: sep[3] - sep[2], align: 'center', lineBreak: false })
        .text('UNIT PRICE', sep[3], ty, { width: col.price - sep[3], align: 'right', lineBreak: false })
        .text('AMOUNT', sep[4], ty, { width: col.amount - sep[4], align: 'right', lineBreak: false });
      y += HEAD + 8;
    };
    const closeFrame = () => doc.roundedRect(M, segTop, W, y - segTop, 8).lineWidth(0.9).strokeColor(C.gold).stroke();
    const newPage = () => { closeFrame(); addPage(); y = smallHeader(); tableHead(); };
    tableHead();

    order.items.forEach((it, i) => {
      const lines = [];
      if (it.sku) lines.push(it.sku);
      if (it.color) lines.push(`Colour: ${it.color}`);
      if (it.fabric) lines.push(`Fabric: ${it.fabric.name} (made to order)`);
      if (it.custom) {
        lines.push(`Custom measurements (cm) — ${it.custom.source === '3d-avatar' ? 'from 3D avatar, reviewed by customer' : 'entered by customer'}:`);
        lines.push(Object.entries(it.custom.measurements || {}).map(([k, v]) => `${MEASUREMENT_LABELS[k] || k} ${v}`).join(' · '));
        if (it.custom.note) lines.push(`Customer note: ${it.custom.note}`);
      }
      if (it.pack) {
        lines.push('Gift pack — pack these together:');
        for (const x of it.pack.items) lines.push(`•  ${x.name}${x.sku ? ' (' + x.sku + ')' : ''} — Size ${x.size}${x.color ? ' · ' + x.color : ''}${it.qty > 1 ? ' ×' + it.qty : ''}`);
        for (const e of it.pack.extras || []) lines.push(`•  ${e}`);
      }
      const tw = thumbs[i] ? 34 : 0;
      const dw = sep[1] - col.desc - 8 - tw;
      doc.font('Helvetica-Bold').fontSize(9.5);
      let h = doc.heightOfString(it.name, { width: dw });
      doc.font('Helvetica').fontSize(8);
      if (lines.length) h += 3 + doc.heightOfString(lines.join('\n'), { width: dw, lineGap: 1.5 });
      const rowH = Math.max(h, thumbs[i] ? 38 : 0) + 18;
      if (y + rowH > BOTTOM) newPage();

      const top = y, mid = top + 9;
      if (y > segTop + HEAD + 8) doc.moveTo(M + 1, top).lineTo(R - 1, top).lineWidth(0.5).strokeColor(C.line).stroke();
      for (const x of sep) doc.moveTo(x, top).lineTo(x, top + rowH).lineWidth(0.5).strokeColor(C.line).stroke();
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.ink).text(String(i + 1).padStart(2, '0'), col.no, mid, { lineBreak: false });
      if (thumbs[i]) doc.image(thumbs[i], col.desc, top + 9, { width: 28, height: 35 });
      const dx = col.desc + tw;
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.ink).text(it.name, dx, mid, { width: dw });
      if (lines.length) doc.font('Helvetica').fontSize(8).fillColor(C.muted).text(lines.join('\n'), dx, doc.y + 3, { width: dw, lineGap: 1.5 });
      doc.font('Helvetica').fontSize(9.5).fillColor(C.text)
        .text(String(it.size || '—'), col.size, mid, { width: sep[2] - col.size - 4, lineBreak: false })
        .text(String(it.qty), col.qty, mid, { width: sep[3] - sep[2], align: 'center', lineBreak: false })
        .text(formatLKR(it.price), sep[3], mid, { width: col.price - sep[3], align: 'right', lineBreak: false });
      doc.font('Helvetica-Bold').fillColor(C.ink).text(formatLKR(it.price * it.qty), sep[4], mid, { width: col.amount - sep[4], align: 'right', lineBreak: false });
      y = top + rowH;
    });
    y += 4;
    closeFrame();
    y += 26;

    /* ---------- Payment information (left) + totals (right) ---------- */
    if (y + 150 > BOTTOM) { addPage(); y = smallHeader(); }
    const top = y;
    label('Payment information', M, y);
    const info = [
      ['Method', METHOD[order.payment_method] || String(order.payment_method || '').toUpperCase()],
      ['Payment', PAY_STATUS[ps] || ps],
      ['Order status', order.status === 'paid' ? 'Confirmed' : STATUS[order.status] || order.status],
      ...(order.payment_ref ? [['Reference', String(order.payment_ref)]] : []),
    ];
    info.forEach(([k, v], i) => {
      const iy = y + 18 + i * 15;
      doc.font('Helvetica').fontSize(8.8).fillColor(C.text).text(k, M, iy, { lineBreak: false });
      doc.text(':', M + 84, iy, { lineBreak: false });
      doc.text(v, M + 96, iy, { width: 170, lineBreak: false });
    });
    let ly = y + 18 + info.length * 15 + 16;
    if (order.notes) {
      label('Notes', M, ly);
      doc.font('Helvetica').fontSize(8.8).fillColor(C.text).text(order.notes, M, ly + 15, { width: 250, lineGap: 2 });
      ly = doc.y + 6;
    }

    const bw = 228, bx = R - bw;
    const count = order.items.reduce((n, it) => n + (Number(it.qty) || 0), 0);
    const rows = [[`Subtotal (${count} item${count === 1 ? '' : 's'})`, formatLKR(order.subtotal)], ['Delivery', order.shipping ? formatLKR(order.shipping) : 'Free']];
    const panelH = 20 + rows.length * 20;
    doc.roundedRect(bx, top, bw, panelH + 40, 8).fill(C.panel);
    rows.forEach(([k, v], i) => {
      const ry = top + 16 + i * 20;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(C.ink).text(k.toUpperCase(), bx + 16, ry, { characterSpacing: 0.8, lineBreak: false });
      doc.font('Helvetica').fontSize(9.3).fillColor(C.text).text(v, bx + 110, ry - 1, { width: bw - 126, align: 'right', lineBreak: false });
    });
    const ty = top + panelH;
    doc.roundedRect(bx, ty, bw, 40, 8).fill(C.black);
    doc.rect(bx, ty, bw, 10).fill(C.black); // square top corners where it meets the panel
    doc.font('Helvetica-Bold').fontSize(11).fillColor(C.goldLight).text('TOTAL', bx + 16, ty + 15, { characterSpacing: 1.2, lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(15).fillColor(C.goldLight).text(formatLKR(order.total), bx + 80, ty + 12, { width: bw - 96, align: 'right', lineBreak: false });

    const thankY = ty + 54;
    doc.font(script).fontSize(30).fillColor(C.gold).text('Thank you', bx, thankY, { width: bw, align: 'center', lineBreak: false });
    doc.font('Helvetica').fontSize(6.8).fillColor(C.muted).text('FOR SHOPPING WITH US', bx, thankY + 38, { width: bw, align: 'center', characterSpacing: 2, lineBreak: false });

    if (order.items.some((it) => it.custom)) {
      const ny = Math.max(ly, thankY + 58) + 8;
      doc.font('Helvetica').fontSize(7.5).fillColor(C.muted)
        .text('Custom measurements come from the customer (3D avatar estimate reviewed by the customer, or manual entry). Please confirm with the customer before cutting fabric if any value looks unusual.', M, ny, { width: W });
    }

    /* ---------- Footer on every page ---------- */
    const icon = (kind, x, y0) => {
      doc.save().lineWidth(0.9).strokeColor(C.goldLight);
      if (kind === 'phone') { doc.roundedRect(x + 2, y0 - 1, 6.5, 11, 1.6).stroke(); doc.circle(x + 5.25, y0 + 8, 0.7).fill(C.goldLight); }
      if (kind === 'mail') { doc.rect(x, y0 + 0.5, 10.5, 7.5).stroke(); doc.moveTo(x, y0 + 0.5).lineTo(x + 5.25, y0 + 5).lineTo(x + 10.5, y0 + 0.5).stroke(); }
      if (kind === 'web') { doc.circle(x + 5.25, y0 + 4.5, 5).stroke(); doc.ellipse(x + 5.25, y0 + 4.5, 2.2, 5).stroke(); doc.moveTo(x + 0.3, y0 + 4.5).lineTo(x + 10.2, y0 + 4.5).stroke(); }
      doc.restore();
    };
    const range = doc.bufferedPageRange();
    for (let p = range.start; p < range.start + range.count; p++) {
      doc.switchToPage(p);
      doc.moveTo(0, PH).lineTo(0, PH - 74).bezierCurveTo(PW * 0.32, PH - 104, PW * 0.62, PH - 58, PW, PH - 98).lineTo(PW, PH).closePath().fill(C.black);
      doc.moveTo(0, PH - 82).bezierCurveTo(PW * 0.32, PH - 112, PW * 0.62, PH - 66, PW, PH - 106).lineWidth(2.5).strokeColor(gold(0, 0, PW, 0)).stroke();
      const contacts = [['phone', s.contactPhone], ['mail', s.contactEmail], ['web', site]].filter(([, v]) => v);
      contacts.forEach(([k, v], i) => {
        const cy = PH - 56 + i * 15;
        icon(k, M, cy);
        doc.font('Helvetica').fontSize(8.5).fillColor('#ffffff').text(v, M + 18, cy, { lineBreak: false });
      });
      doc.font('Helvetica-Bold').fontSize(9).fillColor(C.goldLight).text(s.storeName, R - 220, PH - 52, { width: 220, align: 'right', lineBreak: false });
      if (s.tagline) doc.font('Helvetica').fontSize(8).fillColor(C.onDark).text(s.tagline, R - 220, PH - 38, { width: 220, align: 'right', lineBreak: false });
      doc.font('Helvetica').fontSize(7.5).fillColor(C.muted).text(`Page ${p - range.start + 1} of ${range.count}`, R - 220, PH - 24, { width: 220, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}
