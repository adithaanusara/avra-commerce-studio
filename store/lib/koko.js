// Koko (Buy Now Pay Later, Sri Lanka) merchant integration.
// Flow mirrors Koko's official WooCommerce/custom API plugin: the browser POSTs a
// signed form to Koko's orderCreate endpoint; Koko later POSTs the result to our
// response URL, signed with Koko's private key, which we verify with Koko's public key.
// IMPORTANT: confirm field names/endpoints against the merchant pack Koko sends you
// during onboarding, and test end-to-end in their sandbox before going live.
import crypto from 'node:crypto';
import { config } from './config.js';
import { gatewayAmount } from './util.js';

const CURRENCY = 'LKR';

export function buildCheckout(order) {
  const k = config.koko;
  const base = config.baseUrl;
  const q = `no=${encodeURIComponent(order.order_no)}&t=${encodeURIComponent(order.access_token)}`;
  const f = {
    _mId: k.merchantId,
    api_key: k.apiKey,
    _returnUrl: `${base}/order.html?${q}`,
    _cancelUrl: `${base}/order.html?${q}&cancelled=1`,
    _responseUrl: `${base}/api/payments/koko/notify`,
    _amount: gatewayAmount(order.total),
    _currency: CURRENCY,
    _reference: order.order_no,
    _orderId: order.order_no,
    _pluginName: k.pluginName,
    _pluginVersion: k.pluginVersion,
    _description: `Tuutoo order ${order.order_no}`,
    _firstName: order.customer.firstName,
    _lastName: order.customer.lastName,
    _email: order.customer.email,
  };
  const dataString = f._mId + f._amount + f._currency + f._pluginName + f._pluginVersion + f._returnUrl +
    f._cancelUrl + f._orderId + f._reference + f._firstName + f._lastName + f._email + f._description +
    f.api_key + f._responseUrl;
  const signature = crypto.sign('sha256', Buffer.from(dataString), k.privateKey).toString('base64');
  return { action: k.checkoutUrl, fields: { ...f, dataString, signature } };
}

export function verifyNotify(body, order) {
  const { orderId, trnId, status, signature } = body || {};
  if (!orderId || !trnId || !status || !signature) return { ok: false, reason: 'missing fields' };
  let valid = false;
  try {
    valid = crypto.verify('sha256', Buffer.from(String(orderId) + trnId + status), config.koko.publicKey, Buffer.from(String(signature), 'base64'));
  } catch { valid = false; }
  if (!valid) return { ok: false, reason: 'bad signature' };
  if (!order) return { ok: false, reason: 'unknown order' };
  const s = String(status).toUpperCase();
  return { ok: true, status: s === 'SUCCESS' ? 'paid' : s === 'CANCELLED' ? 'cancelled' : 'failed', trnId: String(trnId) };
}
