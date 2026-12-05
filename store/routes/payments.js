import { Router } from 'express';
import { db } from '../lib/db.js';
import { config } from '../lib/config.js';
import { applyPayment, getOrder } from '../lib/orders.js';
import * as payhere from '../lib/payhere.js';
import * as koko from '../lib/koko.js';

export const router = Router();

function log(provider, orderNo, verified, body) {
  // Gateway callbacks contain no card numbers; we still keep only the fields we need.
  const keep = ['merchant_id', 'order_id', 'payment_id', 'payhere_amount', 'payhere_currency', 'status_code', 'status_message', 'method', 'orderId', 'trnId', 'status', 'reason'];
  const slim = Object.fromEntries(Object.entries(body || {}).filter(([k]) => keep.includes(k)));
  db.prepare('INSERT INTO payment_events (order_no, provider, verified, payload) VALUES (?, ?, ?, ?)')
    .run(orderNo ? String(orderNo).slice(0, 40) : null, provider, verified ? 1 : 0, JSON.stringify(slim));
}

// PayHere server-to-server notification (application/x-www-form-urlencoded).
router.post('/payhere/notify', async (req, res) => {
  if (!config.payhere.enabled) return res.sendStatus(404);
  const body = req.body || {};
  const order = getOrder(body.order_id);
  const v = payhere.verifyNotify(body, order);
  log('payhere', body.order_id, v.ok, { ...body, reason: v.reason });
  if (!v.ok || order.payment_method !== 'payhere') return res.sendStatus(400);
  await applyPayment(order.order_no, v.status, body.payment_id ? String(body.payment_id).slice(0, 60) : null);
  res.sendStatus(200);
});

// Koko response callback.
router.post('/koko/notify', async (req, res) => {
  if (!config.koko.enabled) return res.sendStatus(404);
  const body = req.body || {};
  const order = getOrder(body.orderId);
  const v = koko.verifyNotify(body, order);
  log('koko', body.orderId, v.ok, { ...body, reason: v.reason });
  if (!v.ok || order.payment_method !== 'koko') return res.sendStatus(400);
  await applyPayment(order.order_no, v.status, v.trnId.slice(0, 60));
  res.sendStatus(200);
});
