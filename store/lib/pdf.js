import PDFDocument from 'pdfkit';
import { formatLKR } from './util.js';
import { getSettings } from './db.js';

export const MEASUREMENT_LABELS = {
  height: 'Height', bust: 'Bust', chest: 'Bust / chest', waist: 'Waist', hips: 'Hips',
  shoulder: 'Shoulder width', arm: 'Arm length', inseam: 'Inseam', length: 'Dress length', sleeve: 'Sleeve length',
};

const STATUS = {
  pending_payment: 'Awaiting payment', paid: 'Paid', processing: 'Preparing', ready: 'Ready to ship', shipped: 'With courier',
  delivered: 'Delivered', cancelled: 'Cancelled', failed: 'Payment failed',
};

/** Render an order summary PDF and resolve with a Buffer. */
export function orderPdf(order) {
  const s = getSettings();
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 46, info: { Title: `Order ${order.order_no}`, Author: s.storeName } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const ink = '#1f1a17', muted = '#7a6f68', accent = '#9b6b57', line = '#e6ddd6';
    const W = doc.page.width - 92;

    doc.fillColor(ink).font('Helvetica-Bold').fontSize(20).text(s.storeName.toUpperCase(), { characterSpacing: 2 });
    doc.font('Helvetica').fontSize(9).fillColor(muted).text([s.address, s.contactPhone, s.contactEmail].filter(Boolean).join('  ·  '));
    doc.moveDown(1.2);
    doc.font('Helvetica-Bold').fontSize(14).fillColor(accent).text(`New order  ${order.order_no}`);
    doc.font('Helvetica').fontSize(10).fillColor(ink)
      .text(`Date: ${new Date(order.created_at.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { timeZone: 'Asia/Colombo' })}`)
      .text(`Status: ${STATUS[order.status] || order.status}   ·   Payment: ${order.payment_method.toUpperCase()} (${order.payment_status})${order.payment_ref ? '   ·   Ref: ' + order.payment_ref : ''}`);
    doc.moveDown();

    const c = order.customer;
    doc.font('Helvetica-Bold').fontSize(11).text('Customer');
    doc.font('Helvetica').fontSize(10)
      .text(`${c.firstName} ${c.lastName}`)
      .text(`Phone: ${c.phone}    Email: ${c.email}`)
      .text(`${c.address}, ${c.city}${c.district ? ', ' + c.district : ''}${c.postalCode ? ' ' + c.postalCode : ''}`);
    if (order.notes) doc.moveDown(0.3).fillColor(muted).text(`Note: ${order.notes}`).fillColor(ink);
    doc.moveDown();

    // Items table
    const col = { item: 46, size: 300, qty: 390, price: 430, total: 490 };
    const header = () => {
      const y = doc.y;
      doc.font('Helvetica-Bold').fontSize(9).fillColor(muted);
      doc.text('ITEM', col.item, y).text('SIZE', col.size, y).text('QTY', col.qty, y)
        .text('PRICE', col.price, y, { width: 55, align: 'right' }).text('TOTAL', col.total, y, { width: 60, align: 'right' });
      doc.moveTo(46, doc.y + 4).lineTo(46 + W, doc.y + 4).strokeColor(line).stroke();
      doc.moveDown(0.6);
    };
    header();
    for (const it of order.items) {
      if (doc.y > doc.page.height - 160) { doc.addPage(); header(); }
      const y = doc.y;
      doc.font('Helvetica').fontSize(10).fillColor(ink);
      doc.text(`${it.name}${it.sku ? '  (' + it.sku + ')' : ''}${it.color ? '\nColour: ' + it.color : ''}${it.fabric ? '\nFabric: ' + it.fabric.name + ' (made to order)' : ''}`, col.item, y, { width: 245 });
      const afterName = doc.y;
      doc.text(it.size, col.size, y, { width: 85 }).text(String(it.qty), col.qty, y)
        .text(formatLKR(it.price).replace('Rs. ', ''), col.price, y, { width: 55, align: 'right' })
        .text(formatLKR(it.price * it.qty).replace('Rs. ', ''), col.total, y, { width: 60, align: 'right' });
      doc.y = Math.max(afterName, doc.y);
      if (it.custom) {
        doc.moveDown(0.2).font('Helvetica-Bold').fontSize(9).fillColor(accent)
          .text(`CUSTOM MEASUREMENTS (cm) — ${it.custom.source === '3d-avatar' ? 'from 3D avatar, reviewed by customer' : 'entered by customer'}`, col.item);
        const m = Object.entries(it.custom.measurements).map(([k, v]) => `${MEASUREMENT_LABELS[k] || k}: ${v}`).join('   ·   ');
        doc.font('Helvetica').fontSize(9).fillColor(ink).text(m, col.item, doc.y, { width: W });
        if (it.custom.note) doc.fillColor(muted).text(`Customer note: ${it.custom.note}`, col.item, doc.y, { width: W });
      }
      if (it.pack) {
        doc.moveDown(0.2).font('Helvetica-Bold').fontSize(9).fillColor(accent).text('GIFT PACK — PACK THESE TOGETHER', col.item);
        doc.font('Helvetica').fontSize(9).fillColor(ink);
        for (const x of it.pack.items) doc.text(`•  ${x.name}${x.sku ? '  (' + x.sku + ')' : ''}  —  Size ${x.size}${x.color ? '  ·  ' + x.color : ''}${it.qty > 1 ? '  ×' + it.qty : ''}`, col.item + 6, doc.y, { width: W - 6 });
        for (const e of it.pack.extras || []) doc.text(`•  ${e}`, col.item + 6, doc.y, { width: W - 6 });
      }
      doc.moveDown(0.5);
      doc.moveTo(46, doc.y).lineTo(46 + W, doc.y).strokeColor(line).stroke();
      doc.moveDown(0.5);
    }

    const row = (label, val, bold = false) => {
      const y = doc.y;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 12 : 10).fillColor(ink)
        .text(label, 330, y, { width: 120 }).text(val, 430, y, { width: 120, align: 'right' });
      doc.moveDown(0.3);
    };
    doc.moveDown(0.4);
    row('Subtotal', formatLKR(order.subtotal));
    row('Delivery', order.shipping ? formatLKR(order.shipping) : 'Free');
    row('Total', formatLKR(order.total), true);

    doc.moveDown(2).font('Helvetica').fontSize(8).fillColor(muted)
      .text('Custom measurements come from the customer (3D avatar estimate reviewed by the customer, or manual entry). Please confirm with the customer before cutting fabric if any value looks unusual.', 46, doc.y, { width: W });
    doc.end();
  });
}
