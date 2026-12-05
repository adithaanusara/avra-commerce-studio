import crypto from 'node:crypto';
import { db } from './db.js';
import { config } from './config.js';
import { HttpError, randomToken, sha256, safeEqual } from './util.js';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const COOKIE = config.production ? '__Host-tt_admin' : 'tt_admin';
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  const [alg, N, r, p, salt, key] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(key, 'base64');
  const got = crypto.scryptSync(password, Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p });
  return crypto.timingSafeEqual(expected, got);
}

export function validatePasswordStrength(pw) {
  if (typeof pw !== 'string' || pw.length < 12) return 'Password must be at least 12 characters.';
  if (!/[a-z]/i.test(pw) || !/\d/.test(pw)) return 'Password must contain letters and numbers.';
  return null;
}

// Dummy hash so unknown usernames take the same time as wrong passwords.
const DUMMY = hashPassword(randomToken());

export function login(username, password) {
  const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(String(username || '').trim().toLowerCase());
  const now = Date.now();
  if (admin && admin.locked_until > now) {
    verifyPassword(String(password || ''), DUMMY);
    throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.');
  }
  const ok = verifyPassword(String(password || ''), admin ? admin.password_hash : DUMMY) && !!admin;
  if (!ok) {
    if (admin) {
      const fails = admin.failed_attempts + 1;
      db.prepare('UPDATE admins SET failed_attempts = ?, locked_until = ? WHERE id = ?')
        .run(fails >= 5 ? 0 : fails, fails >= 5 ? now + 15 * 60 * 1000 : 0, admin.id);
    }
    throw new HttpError(401, 'Incorrect username or password.');
  }
  db.prepare('UPDATE admins SET failed_attempts = 0, locked_until = 0 WHERE id = ?').run(admin.id);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  const token = randomToken(32), csrf = randomToken(24);
  db.prepare('INSERT INTO sessions (token_hash, admin_id, csrf, expires_at) VALUES (?, ?, ?, ?)')
    .run(sha256(token), admin.id, csrf, now + SESSION_TTL_MS);
  return { token, csrf, username: admin.username };
}

export function setSessionCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true, secure: config.production, sameSite: 'strict', path: '/', maxAge: SESSION_TTL_MS,
  });
}

export function clearSession(req, res) {
  const token = req.cookies?.[COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  res.clearCookie(COOKIE, { path: '/', secure: config.production, sameSite: 'strict', httpOnly: true });
}

/** Express middleware: requires valid session; state-changing requests also need the CSRF header. */
export function requireAdmin(req, res, next) {
  const token = req.cookies?.[COOKIE];
  const s = token && db.prepare(`SELECT s.*, a.username FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.token_hash = ?`).get(sha256(token));
  if (!s || s.expires_at < Date.now()) return next(new HttpError(401, 'Please sign in.'));
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    if (!safeEqual(req.get('x-csrf-token') || '', s.csrf)) return next(new HttpError(403, 'Security check failed. Reload the page.'));
  }
  req.admin = { id: s.admin_id, username: s.username, csrf: s.csrf };
  next();
}
