import crypto from 'node:crypto';
import { db } from './db.js';
import { hashPassword, verifyPassword, validatePasswordStrength } from './auth.js';
import { mailReady, sendMail, brandedMail } from './mail.js';
import { bad, sha256, safeEqual, json } from './util.js';

// Schema: the admin's verified email + one pending confirmation code per admin.
{
  const have = new Set(db.prepare('PRAGMA table_info(admins)').all().map((c) => c.name));
  if (!have.has('email')) db.exec('ALTER TABLE admins ADD COLUMN email TEXT');
  db.exec(`CREATE TABLE IF NOT EXISTS admin_codes (
    admin_id INTEGER PRIMARY KEY REFERENCES admins(id) ON DELETE CASCADE,
    kind TEXT NOT NULL, code_hash TEXT NOT NULL, payload TEXT NOT NULL,
    sent_to TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL)`);
}

const CODE_TTL = 10 * 60 * 1000, MAX_TRIES = 5;
export const USERNAME_RE = /^[a-z0-9._-]{3,40}$/;
const EMAIL_RE = /^[^\s@<>"',;]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

export const maskEmail = (e) => {
  if (!e) return '';
  const [u, d] = e.split('@');
  return `${u.slice(0, Math.min(2, u.length))}${'•'.repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
};

export function accountInfo(adminId) {
  const a = db.prepare('SELECT username, email FROM admins WHERE id = ?').get(adminId);
  const pending = db.prepare('SELECT kind, sent_to, expires_at FROM admin_codes WHERE admin_id = ? AND expires_at > ?').get(adminId, Date.now());
  return { username: a.username, email: a.email || '', mailReady: mailReady(), pending: pending ? { kind: pending.kind, sentTo: maskEmail(pending.sent_to) } : null };
}

const LABEL = { username: 'username', password: 'password', email: 'email address' };

function apply(adminId, kind, payload) {
  if (kind === 'username') {
    if (db.prepare('SELECT 1 FROM admins WHERE username = ? AND id != ?').get(payload.username, adminId)) throw bad('That username is already taken.');
    db.prepare('UPDATE admins SET username = ? WHERE id = ?').run(payload.username, adminId);
  } else if (kind === 'password') {
    db.prepare('UPDATE admins SET password_hash = ?, failed_attempts = 0, locked_until = 0 WHERE id = ?').run(payload.passwordHash, adminId);
  } else if (kind === 'email') {
    db.prepare('UPDATE admins SET email = ? WHERE id = ?').run(payload.email, adminId);
  }
}

/** Tell the account email what changed (never blocks the change). */
function notify(email, kind, username) {
  if (!email || !mailReady()) return;
  const when = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
  const { text, html } = brandedMail({ title: `Your admin ${LABEL[kind]} was changed`, lines: [`The ${LABEL[kind]} of the TUUTOO admin account "${username}" was changed on ${when} (Sri Lanka time).`] });
  sendMail({ to: email, subject: `TUUTOO admin: ${LABEL[kind]} changed`, text, html }).catch((e) => console.error('[mail] notify failed:', e.message));
}

/**
 * Start a change. Always needs the current password. If the account has an email (and email is set up),
 * a 6-digit code is emailed and the change waits for confirm(); a new email is always confirmed by a code
 * sent to that new address. Returns { done } or { needCode, sentTo }.
 */
export async function startChange(adminId, { kind, current, value }) {
  const a = db.prepare('SELECT * FROM admins WHERE id = ?').get(adminId);
  if (!verifyPassword(String(current || ''), a.password_hash)) throw bad('Current password is incorrect.');
  let payload;
  if (kind === 'username') {
    const u = String(value || '').trim().toLowerCase();
    if (!USERNAME_RE.test(u)) throw bad('Username: 3–40 characters, only letters, numbers, dot, dash or underscore.');
    if (u === a.username) throw bad('That is already your username.');
    if (db.prepare('SELECT 1 FROM admins WHERE username = ?').get(u)) throw bad('That username is already taken.');
    payload = { username: u };
  } else if (kind === 'password') {
    const err = validatePasswordStrength(value);
    if (err) throw bad(err);
    if (verifyPassword(value, a.password_hash)) throw bad('The new password must be different from the current one.');
    payload = { passwordHash: hashPassword(value) };
  } else if (kind === 'email') {
    const e = String(value || '').trim().toLowerCase();
    if (e.length > 120 || !EMAIL_RE.test(e)) throw bad('Enter a valid email address.');
    if (e === a.email) throw bad('That is already your email.');
    if (!mailReady()) throw bad('Email sending is not set up on the server yet (SMTP settings), so an email can’t be verified.');
    payload = { email: e };
  } else throw bad('Unknown change.');

  const sendTo = kind === 'email' ? payload.email : (mailReady() && a.email) || null;
  if (!sendTo) {
    apply(adminId, kind, payload);
    return { done: true, kind };
  }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const { text, html } = brandedMail({
    title: kind === 'email' ? 'Confirm your email address' : `Confirm your new ${LABEL[kind]}`,
    lines: [kind === 'email'
      ? `Enter this code in the TUUTOO admin to use this email for the account "${a.username}".`
      : `Someone (hopefully you) is changing the ${LABEL[kind]} of the TUUTOO admin account "${a.username}". Enter this code in the admin to confirm.`,
    'The code works for 10 minutes.'],
    code,
  });
  try { await sendMail({ to: sendTo, subject: `TUUTOO admin code: ${code}`, text, html }); }
  catch (e) { console.error('[mail] code failed:', e.message); throw bad('Could not send the email. Check the SMTP settings and try again.'); }
  db.prepare(`INSERT INTO admin_codes (admin_id, kind, code_hash, payload, sent_to, attempts, expires_at) VALUES (?, ?, ?, ?, ?, 0, ?)
    ON CONFLICT(admin_id) DO UPDATE SET kind = excluded.kind, code_hash = excluded.code_hash, payload = excluded.payload, sent_to = excluded.sent_to, attempts = 0, expires_at = excluded.expires_at`)
    .run(adminId, kind, sha256(`${adminId}:${code}`), JSON.stringify(payload), sendTo, Date.now() + CODE_TTL);
  return { needCode: true, kind, sentTo: maskEmail(sendTo) };
}

/** Finish a change with the emailed code. Returns { kind }. */
export function confirmChange(adminId, code) {
  const row = db.prepare('SELECT * FROM admin_codes WHERE admin_id = ?').get(adminId);
  if (!row || row.expires_at < Date.now()) { db.prepare('DELETE FROM admin_codes WHERE admin_id = ?').run(adminId); throw bad('The code has expired. Start the change again.'); }
  if (row.attempts >= MAX_TRIES) { db.prepare('DELETE FROM admin_codes WHERE admin_id = ?').run(adminId); throw bad('Too many wrong codes. Start the change again.'); }
  const clean = String(code || '').replace(/\D/g, '');
  if (!safeEqual(sha256(`${adminId}:${clean}`), row.code_hash)) {
    db.prepare('UPDATE admin_codes SET attempts = attempts + 1 WHERE admin_id = ?').run(adminId);
    throw bad(`Wrong code. ${MAX_TRIES - row.attempts - 1} tries left.`);
  }
  const before = db.prepare('SELECT username, email FROM admins WHERE id = ?').get(adminId);
  apply(adminId, row.kind, json(row.payload, {}));
  db.prepare('DELETE FROM admin_codes WHERE admin_id = ?').run(adminId);
  // Email change: tell the old address too.
  if (row.kind !== 'email') notify(before.email, row.kind, before.username);
  else if (before.email) notify(before.email, 'email', before.username);
  return { kind: row.kind };
}

export function cancelChange(adminId) { db.prepare('DELETE FROM admin_codes WHERE admin_id = ?').run(adminId); }

