import { db } from './db.js';
import { config } from './config.js';
import { hashPassword, validatePasswordStrength } from './auth.js';
import { mailReady, sendMail, brandedMail } from './mail.js';
import { bad, sha256, randomToken } from './util.js';
import { maskEmail } from './admin-account.js';

/*
 * "Forgot password" for the admin.
 * - The link only ever goes to ADMIN_RESET_EMAIL (or ADMIN_EMAIL), set on the server. Nobody can type
 *   another address on the login page, so the link can't be sent to an attacker's inbox.
 * - The token is 32 random bytes; only its SHA-256 is stored. It works once, for 30 minutes.
 * - The link puts the token after "#", so it never reaches server logs or other sites (Referer).
 * - At most one email every 2 minutes, whoever asks (plus a per-IP limit in the route).
 * - A reset clears the lockout, signs out every admin session and sends a "password was reset" notice.
 */
db.exec(`CREATE TABLE IF NOT EXISTS admin_resets (
  token_hash TEXT PRIMARY KEY, admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)`);

const RESET_TTL = 30 * 60 * 1000, COOLDOWN = 2 * 60 * 1000;

const resetEmail = () => (mailReady() && config.mail.resetEmail) || '';

/** New one-time token for an admin (older ones stop working). */
export function createResetToken(adminId) {
  const now = Date.now(), token = randomToken(32);
  db.prepare('DELETE FROM admin_resets WHERE admin_id = ? OR expires_at < ?').run(adminId, now);
  db.prepare('INSERT INTO admin_resets (token_hash, admin_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(sha256(token), adminId, now + RESET_TTL, now);
  return token;
}

/** Email a reset link (with the username) to the recovery address. Always answers the same way. */
export async function requestReset() {
  const to = resetEmail();
  const answer = { sentTo: maskEmail(to) };
  if (!to) return answer;
  const last = db.prepare('SELECT MAX(created_at) t FROM admin_resets').get().t || 0;
  if (Date.now() - last < COOLDOWN) return answer;
  const admins = db.prepare('SELECT id, username FROM admins ORDER BY id').all();
  for (const a of admins) {
    const link = `${config.baseUrl}${config.adminPath}/#reset=${createResetToken(a.id)}`;
    const { text, html } = brandedMail({
      title: 'Reset your admin password',
      lines: [
        `Someone (hopefully you) asked to reset the password of the TUUTOO admin.`,
        `Username: ${a.username}`,
        'Press the button to choose a new password. The link works once, for 30 minutes.',
      ],
      link: { url: link, label: 'Reset password' },
      note: 'If you did not ask for this, you can ignore this email: your password stays the same.',
    });
    try { await sendMail({ to, subject: 'TUUTOO admin: reset your password', text, html }); }
    catch (e) { console.error('[mail] admin reset failed:', e.message); }
  }
  return answer;
}

/** Set a new password with a valid token. */
export function resetWithToken(token, password) {
  const row = db.prepare('SELECT * FROM admin_resets WHERE token_hash = ?').get(sha256(String(token || '').slice(0, 200)));
  if (!row || row.expires_at < Date.now()) throw bad('This reset link has expired or was already used. Ask for a new one.');
  const err = validatePasswordStrength(password);
  if (err) throw bad(err);
  db.prepare('UPDATE admins SET password_hash = ?, failed_attempts = 0, locked_until = 0 WHERE id = ?').run(hashPassword(password), row.admin_id);
  db.prepare('DELETE FROM admin_resets WHERE admin_id = ?').run(row.admin_id);
  db.prepare('DELETE FROM sessions WHERE admin_id = ?').run(row.admin_id); // sign out everywhere
  const { username } = db.prepare('SELECT username FROM admins WHERE id = ?').get(row.admin_id);
  const to = resetEmail();
  if (to) {
    const when = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
    const { text, html } = brandedMail({ title: 'Your admin password was reset', lines: [`The password of the TUUTOO admin account "${username}" was reset on ${when} (Sri Lanka time).`] });
    sendMail({ to, subject: 'TUUTOO admin: password was reset', text, html }).catch((e) => console.error('[mail] notify failed:', e.message));
  }
  return { username };
}
