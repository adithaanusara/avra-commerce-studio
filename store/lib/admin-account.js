import crypto from 'node:crypto';
import { db } from './db.js';
import { config } from './config.js';
import { hashPassword, verifyPassword, validatePasswordStrength } from './auth.js';
import { mailReady, sendMail, brandedMail } from './mail.js';
import { bad, sha256, safeEqual, json } from './util.js';

// One pending OTP per admin. The OTP goes to ADMIN_EMAIL (set on the server, not editable in the admin,
// so someone with only the password can't redirect the codes to their own inbox).
db.exec(`CREATE TABLE IF NOT EXISTS admin_codes (
  admin_id INTEGER PRIMARY KEY REFERENCES admins(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, code_hash TEXT NOT NULL, payload TEXT NOT NULL,
  sent_to TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL)`);

const CODE_TTL = 10 * 60 * 1000, MAX_TRIES = 5;
export const USERNAME_RE = /^[a-z0-9._-]{3,40}$/;

/** Where OTPs go, or '' when email isn't set up. */
const otpEmail = () => (mailReady() && config.mail.adminEmail) || '';

export const maskEmail = (e) => {
  if (!e) return '';
  const [u, d] = e.split('@');
  return `${u.slice(0, Math.min(2, u.length))}${'•'.repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
};

export function accountInfo(adminId) {
  const a = db.prepare('SELECT username FROM admins WHERE id = ?').get(adminId);
  const pending = db.prepare('SELECT sent_to FROM admin_codes WHERE admin_id = ? AND expires_at > ?').get(adminId, Date.now());
  return { username: a.username, otpTo: maskEmail(otpEmail()), pending: pending ? { sentTo: maskEmail(pending.sent_to) } : null };
}

function apply(adminId, payload) {
  if (payload.username) {
    if (db.prepare('SELECT 1 FROM admins WHERE username = ? AND id != ?').get(payload.username, adminId)) throw bad('That username is already taken.');
    db.prepare('UPDATE admins SET username = ? WHERE id = ?').run(payload.username, adminId);
  }
  if (payload.passwordHash) db.prepare('UPDATE admins SET password_hash = ?, failed_attempts = 0, locked_until = 0 WHERE id = ?').run(payload.passwordHash, adminId);
  return { passwordChanged: !!payload.passwordHash, usernameChanged: !!payload.username };
}

/** Alert after a change (never blocks it). */
function notify(username, r) {
  const to = otpEmail();
  if (!to) return;
  const what = [r.passwordChanged && 'password', r.usernameChanged && 'username'].filter(Boolean).join(' and ');
  const when = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
  const { text, html } = brandedMail({ title: `Your admin ${what} was changed`, lines: [`The ${what} of the TUUTOO admin account "${username}" was changed on ${when} (Sri Lanka time).`] });
  sendMail({ to, subject: `TUUTOO admin: ${what} changed`, text, html }).catch((e) => console.error('[mail] notify failed:', e.message));
}

/**
 * Start changing the sign-in details. Needs the current password; then an OTP is emailed to ADMIN_EMAIL
 * and the change waits for confirmChange(). Without email set up, it is applied right away.
 */
export async function startChange(adminId, { current, username, password }) {
  const a = db.prepare('SELECT * FROM admins WHERE id = ?').get(adminId);
  if (!verifyPassword(String(current || ''), a.password_hash)) throw bad('Current password is incorrect.');
  const payload = {};
  const u = String(username || '').trim().toLowerCase();
  if (u && u !== a.username) {
    if (!USERNAME_RE.test(u)) throw bad('Username: 3–40 characters, only letters, numbers, dot, dash or underscore.');
    if (db.prepare('SELECT 1 FROM admins WHERE username = ?').get(u)) throw bad('That username is already taken.');
    payload.username = u;
  }
  if (password) {
    const err = validatePasswordStrength(password);
    if (err) throw bad(err);
    if (verifyPassword(password, a.password_hash)) throw bad('The new password must be different from the current one.');
    payload.passwordHash = hashPassword(password);
  }
  if (!payload.username && !payload.passwordHash) throw bad('Enter a new password or a new username.');

  const sendTo = otpEmail();
  if (!sendTo) return { done: true, ...apply(adminId, payload) };

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const { text, html } = brandedMail({
    title: 'Your OTP to change the admin sign-in',
    lines: [`Someone (hopefully you) is changing the sign-in details of the TUUTOO admin account "${a.username}". Enter this OTP in the admin to confirm.`, 'It works for 10 minutes.'],
    code,
  });
  try { await sendMail({ to: sendTo, subject: `TUUTOO admin OTP: ${code}`, text, html }); }
  catch (e) { console.error('[mail] OTP failed:', e.message); throw bad('Could not send the OTP email. Check the email (SMTP) settings and try again.'); }
  db.prepare(`INSERT INTO admin_codes (admin_id, kind, code_hash, payload, sent_to, attempts, expires_at) VALUES (?, 'login', ?, ?, ?, 0, ?)
    ON CONFLICT(admin_id) DO UPDATE SET kind = excluded.kind, code_hash = excluded.code_hash, payload = excluded.payload, sent_to = excluded.sent_to, attempts = 0, expires_at = excluded.expires_at`)
    .run(adminId, sha256(`${adminId}:${code}`), JSON.stringify(payload), sendTo, Date.now() + CODE_TTL);
  return { needCode: true, sentTo: maskEmail(sendTo) };
}

/** Finish with the emailed OTP. */
export function confirmChange(adminId, code) {
  const row = db.prepare('SELECT * FROM admin_codes WHERE admin_id = ?').get(adminId);
  if (!row || row.expires_at < Date.now()) { db.prepare('DELETE FROM admin_codes WHERE admin_id = ?').run(adminId); throw bad('The OTP has expired. Start again.'); }
  if (row.attempts >= MAX_TRIES) { db.prepare('DELETE FROM admin_codes WHERE admin_id = ?').run(adminId); throw bad('Too many wrong OTPs. Start again.'); }
  const clean = String(code || '').replace(/\D/g, '');
  if (!safeEqual(sha256(`${adminId}:${clean}`), row.code_hash)) {
    db.prepare('UPDATE admin_codes SET attempts = attempts + 1 WHERE admin_id = ?').run(adminId);
    throw bad(`Wrong OTP. ${MAX_TRIES - row.attempts - 1} tries left.`);
  }
  const before = db.prepare('SELECT username FROM admins WHERE id = ?').get(adminId).username;
  const r = apply(adminId, json(row.payload, {}));
  db.prepare('DELETE FROM admin_codes WHERE admin_id = ?').run(adminId);
  notify(before, r);
  return r;
}

export function cancelChange(adminId) { db.prepare('DELETE FROM admin_codes WHERE admin_id = ?').run(adminId); }
