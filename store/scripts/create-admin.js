// Usage: npm run create-admin -- <username>
// Prompts for the password (not echoed). Re-running for an existing user resets its password.
import readline from 'node:readline';
import { db } from '../lib/db.js';
import { config } from '../lib/config.js';
import { hashPassword, validatePasswordStrength } from '../lib/auth.js';

const username = String(process.argv[2] || '').trim().toLowerCase();
if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
  console.error('Usage: npm run create-admin -- <username>   (3-40 chars: letters, numbers, . _ -)');
  process.exit(1);
}

function askHidden(q) {
  if (process.env.ADMIN_PASSWORD) return Promise.resolve(process.env.ADMIN_PASSWORD);
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(q)) rl.output.write(s); else rl.output.write('*'); };
    rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}

const pw = await askHidden('Password (min 12 chars, letters + numbers): ');
const err = validatePasswordStrength(pw);
if (err) { console.error(err); process.exit(1); }
const hash = hashPassword(pw);
const existing = db.prepare('SELECT id FROM admins WHERE username = ?').get(username);
if (existing) {
  db.prepare('UPDATE admins SET password_hash = ?, failed_attempts = 0, locked_until = 0 WHERE id = ?').run(hash, existing.id);
  db.prepare('DELETE FROM sessions WHERE admin_id = ?').run(existing.id);
  console.log(`Password reset for "${username}".`);
} else {
  db.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)').run(username, hash);
  console.log(`Admin "${username}" created. Sign in at ${config.adminPath}/ (ADMIN_PATH)`);
}
