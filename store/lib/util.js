import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const bad = (msg) => new HttpError(400, msg);

/** LKR cents -> "5750.00" (no separators), for payment gateways. */
export const gatewayAmount = (cents) => (cents / 100).toFixed(2);

/** LKR cents -> "Rs. 5,750.00" */
export const formatLKR = (cents) =>
  'Rs. ' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const md5Upper = (s) => crypto.createHash('md5').update(s).digest('hex').toUpperCase();

export function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function slugify(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'item';
}

/** Trimmed string with max length; throws if required and empty. */
export function str(v, { max = 200, required = false, name = 'Field' } = {}) {
  const s = typeof v === 'string' ? v.trim() : (v == null ? '' : String(v).trim());
  if (required && !s) throw bad(`${name} is required.`);
  if (s.length > max) throw bad(`${name} is too long.`);
  // strip control characters
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export function int(v, { min = 0, max = Number.MAX_SAFE_INTEGER, name = 'Value' } = {}) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`${name} must be a whole number between ${min} and ${max}.`);
  return n;
}

/** Rupees (number or string, up to 2 decimals) -> integer cents. */
export function rupeesToCents(v, { name = 'Price', allowEmpty = false } = {}) {
  if (allowEmpty && (v === '' || v == null)) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw bad(`${name} is invalid.`);
  return Math.round(n * 100);
}

export const json = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };

export function normalizeSriLankaPhone(v) {
  const digits = String(v || '').replace(/\D/g, '');
  if (/^0\d{9}$/.test(digits)) return '94' + digits.slice(1);
  if (/^94\d{9}$/.test(digits)) return digits;
  if (/^\d{9}$/.test(digits)) return '94' + digits;
  return null;
}
