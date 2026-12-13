// Customer accounts: email + password sign-in so shoppers can see their orders without
// remembering order numbers. Same password hashing and lockout rules as the admin login.
import { db } from './db.js';
import { config } from './config.js';
import { hashPassword, verifyPassword } from './auth.js';
import { HttpError, bad, randomToken, sha256, safeEqual, str } from './util.js';

db.exec(`
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS customer_sessions (
  token_hash TEXT PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS customer_resets (
  token_hash TEXT PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
`);
// Orders placed while signed in (or added with order number + email) belong to that account.
if (!db.prepare('PRAGMA table_info(orders)').all().some((c) => c.name === 'customer_id')) {
  db.exec('ALTER TABLE orders ADD COLUMN customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL');
}
db.exec('CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id, created_at)');

const COOKIE = config.production ? '__Host-tt_customer' : 'tt_customer';
const SHORT_TTL = 24 * 60 * 60 * 1000;        // not "remember me": 1 day, browser-session cookie
const LONG_TTL = 30 * 24 * 60 * 60 * 1000;    // "remember me": 30 days
const RESET_TTL = 24 * 60 * 60 * 1000;
const DUMMY = hashPassword(randomToken());

export function normalEmail(v) {
  const e = str(v, { max: 120, required: true, name: 'Email' }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw bad('Enter a valid email address.');
  return e;
}

export function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 200) return 'Password is too long.';
  if (!/[a-z]/i.test(pw) || !/\d/.test(pw)) return 'Password must contain letters and numbers.';
  return null;
}

function startSession(res, customerId, remember) {
  const now = Date.now(), ttl = remember ? LONG_TTL : SHORT_TTL;
  db.prepare('DELETE FROM customer_sessions WHERE expires_at < ?').run(now);
  const token = randomToken(32), csrf = randomToken(24);
  db.prepare('INSERT INTO customer_sessions (token_hash, customer_id, csrf, expires_at) VALUES (?, ?, ?, ?)')
    .run(sha256(token), customerId, csrf, now + ttl);
  // Lax (not Strict) so shoppers stay signed in when PayHere/Koko send them back to the shop.
  res.cookie(COOKIE, token, { httpOnly: true, secure: config.production, sameSite: 'lax', path: '/', ...(remember ? { maxAge: ttl } : {}) });
  return csrf;
}

export function register({ email, password, name, remember }, res) {
  const e = normalEmail(email);
  const err = checkPassword(password);
  if (err) throw bad(err);
  if (db.prepare('SELECT 1 FROM customers WHERE email = ?').get(e)) throw new HttpError(409, 'An account with this email already exists. Please sign in.');
  const r = db.prepare('INSERT INTO customers (email, name, password_hash) VALUES (?, ?, ?)')
    .run(e, str(name, { max: 80, name: 'Name' }), hashPassword(password));
  return startSession(res, Number(r.lastInsertRowid), !!remember);
}

export function login({ email, password, remember }, res) {
  const e = String(email || '').trim().toLowerCase().slice(0, 120);
  const c = db.prepare('SELECT * FROM customers WHERE email = ?').get(e);
  const now = Date.now();
  if (c && c.locked_until > now) {
    verifyPassword(String(password || ''), DUMMY);
    throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.');
  }
  const ok = verifyPassword(String(password || '').slice(0, 200), c ? c.password_hash : DUMMY) && !!c;
  if (!ok) {
    if (c) {
      const fails = c.failed_attempts + 1;
      db.prepare('UPDATE customers SET failed_attempts = ?, locked_until = ? WHERE id = ?')
        .run(fails >= 5 ? 0 : fails, fails >= 5 ? now + 15 * 60 * 1000 : 0, c.id);
    }
    throw new HttpError(401, 'Incorrect email or password.');
  }
  db.prepare('UPDATE customers SET failed_attempts = 0, locked_until = 0 WHERE id = ?').run(c.id);
  return startSession(res, c.id, !!remember);
}

export function logout(req, res) {
  const token = req.cookies?.[COOKIE];
  if (token) db.prepare('DELETE FROM customer_sessions WHERE token_hash = ?').run(sha256(token));
  res.clearCookie(COOKIE, { path: '/', secure: config.production, sameSite: 'lax', httpOnly: true });
}

/** The signed-in customer, or null. Does not throw. */
export function currentCustomer(req) {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  const s = db.prepare(`SELECT s.csrf, s.expires_at, c.id, c.email, c.name FROM customer_sessions s
    JOIN customers c ON c.id = s.customer_id WHERE s.token_hash = ?`).get(sha256(token));
  if (!s || s.expires_at < Date.now()) return null;
  return { id: s.id, email: s.email, name: s.name, csrf: s.csrf };
}

/** Middleware: signed-in customer required; state-changing requests also need the CSRF header. */
export function requireCustomer(req, res, next) {
  const c = currentCustomer(req);
  if (!c) return next(new HttpError(401, 'Please sign in.'));
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !safeEqual(req.get('x-csrf-token') || '', c.csrf)) {
    return next(new HttpError(403, 'Security check failed. Reload the page.'));
  }
  req.customer = c;
  next();
}

export function changePassword(customerId, current, next) {
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
  if (!c || !verifyPassword(String(current || '').slice(0, 200), c.password_hash)) throw new HttpError(401, 'Your current password is incorrect.');
  const err = checkPassword(next);
  if (err) throw bad(err);
  db.prepare('UPDATE customers SET password_hash = ? WHERE id = ?').run(hashPassword(next), customerId);
}

/** One-time reset link the shop owner sends the customer (e.g. on WhatsApp) after checking who they are. */
export function createResetLink(email) {
  const c = db.prepare('SELECT id FROM customers WHERE email = ?').get(String(email || '').trim().toLowerCase());
  if (!c) throw new HttpError(404, 'No customer account uses that email.');
  const token = randomToken(32);
  db.prepare('DELETE FROM customer_resets WHERE customer_id = ? OR expires_at < ?').run(c.id, Date.now());
  db.prepare('INSERT INTO customer_resets (token_hash, customer_id, expires_at) VALUES (?, ?, ?)').run(sha256(token), c.id, Date.now() + RESET_TTL);
  return `${config.baseUrl}/account.html?reset=${encodeURIComponent(token)}`;
}

export function resetPassword(token, password, res) {
  const row = db.prepare('SELECT * FROM customer_resets WHERE token_hash = ?').get(sha256(String(token || '')));
  if (!row || row.expires_at < Date.now()) throw bad('This reset link has expired. Please ask us for a new one.');
  const err = checkPassword(password);
  if (err) throw bad(err);
  db.prepare('UPDATE customers SET password_hash = ?, failed_attempts = 0, locked_until = 0 WHERE id = ?').run(hashPassword(password), row.customer_id);
  db.prepare('DELETE FROM customer_resets WHERE customer_id = ?').run(row.customer_id);
  db.prepare('DELETE FROM customer_sessions WHERE customer_id = ?').run(row.customer_id); // sign out everywhere
  return startSession(res, row.customer_id, false);
}

export function listCustomers(q = '') {
  const like = `%${String(q).trim().toLowerCase().slice(0, 80)}%`;
  return db.prepare(`SELECT c.id, c.email, c.name, c.created_at, (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS orders
    FROM customers c WHERE c.email LIKE ? OR lower(c.name) LIKE ? ORDER BY c.id DESC LIMIT 100`).all(like, like);
}
