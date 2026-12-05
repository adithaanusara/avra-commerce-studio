// PayHere Checkout API integration.
// Docs: https://support.payhere.lk/api-&-mobile-sdk/checkout-api
// The merchant secret never leaves the server. Payment success is ONLY trusted
// from the server-to-server notify callback after md5sig verification.
import { config } from './config.js';
import { gatewayAmount, md5Upper, safeEqual } from './util.js';

const CURRENCY = 'LKR';

export function checkoutHash({ merchantId, orderId, amount, currency, secret }) {
  return md5Upper(merchantId + orderId + amount + currency + md5Upper(secret));
}

export function notifySignature({ merchantId, orderId, amount, currency, statusCode, secret }) {
  return md5Upper(merchantId + orderId + amount + currency + statusCode + md5Upper(secret));
}

/** Fields for the browser to POST to PayHere's hosted checkout page. */
export function buildCheckout(order) {
  const c = config.payhere;
  const cust = order.customer;
  const amount = gatewayAmount(order.total);
  const base = config.baseUrl;
  const fields = {
    merchant_id: c.merchantId,
    return_url: `${base}/order.html?no=${encodeURIComponent(order.order_no)}&t=${encodeURIComponent(order.access_token)}`,
    cancel_url: `${base}/order.html?no=${encodeURIComponent(order.order_no)}&t=${encodeURIComponent(order.access_token)}&cancelled=1`,
    notify_url: `${base}/api/payments/payhere/notify`,
    order_id: order.order_no,
    items: `Order ${order.order_no}`,
    currency: CURRENCY,
    amount,
    first_name: cust.firstName,
    last_name: cust.lastName,
    email: cust.email,
    phone: cust.phone,
    address: cust.address,
    city: cust.city,
    country: 'Sri Lanka',
    hash: checkoutHash({ merchantId: c.merchantId, orderId: order.order_no, amount, currency: CURRENCY, secret: c.merchantSecret }),
  };
  return { action: c.checkoutUrl, fields };
}

/**
 * Verify a notify POST body. Returns {ok, reason, status} where status is one of
 * paid | pending | cancelled | failed | chargedback.
 */
export function verifyNotify(body, order) {
  const c = config.payhere;
  const { merchant_id, order_id, payhere_amount, payhere_currency, status_code, md5sig } = body || {};
  if (!merchant_id || !order_id || !payhere_amount || !payhere_currency || status_code == null || !md5sig) {
    return { ok: false, reason: 'missing fields' };
  }
  if (!safeEqual(merchant_id, c.merchantId)) return { ok: false, reason: 'merchant mismatch' };
  const expected = notifySignature({
    merchantId: merchant_id, orderId: order_id, amount: payhere_amount,
    currency: payhere_currency, statusCode: status_code, secret: c.merchantSecret,
  });
  if (!safeEqual(String(md5sig).toUpperCase(), expected)) return { ok: false, reason: 'bad signature' };
  if (!order) return { ok: false, reason: 'unknown order' };
  if (payhere_currency !== CURRENCY) return { ok: false, reason: 'currency mismatch' };
  if (Number(payhere_amount).toFixed(2) !== gatewayAmount(order.total)) return { ok: false, reason: 'amount mismatch' };
  const map = { '2': 'paid', '0': 'pending', '-1': 'cancelled', '-2': 'failed', '-3': 'chargedback' };
  const status = map[String(status_code)];
  if (!status) return { ok: false, reason: 'unknown status' };
  return { ok: true, status };
}
