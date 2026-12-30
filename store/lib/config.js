import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Minimal .env loader (no dependency). Real environment variables win.
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    v = v.replace(/\\n/g, '\n');
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

const env = process.env;
const production = env.NODE_ENV === 'production';

export const config = {
  production,
  port: Number(env.PORT || 3000),
  // Public base URL, used for payment return/notify URLs. Must be https in production.
  baseUrl: (env.BASE_URL || env.RENDER_EXTERNAL_URL || 'http://localhost:3000').replace(/\/$/, ''),
  // Where the admin panel lives, e.g. ADMIN_PATH=/my-secret-word. Set on the server only (not in git).
  // When it is not /admin, /admin shows "Page not found".
  adminPath: (() => {
    const v = String(env.ADMIN_PATH || '/admin').trim().toLowerCase().replace(/\/+$/, '');
    const p = v.startsWith('/') ? v : `/${v}`;
    if (!/^\/[a-z0-9][a-z0-9-]{2,59}$/.test(p) || /^\/(api|uploads|studio|vendor|media|img|css|js|shop|product|account|cart|checkout)$/.test(p)) {
      throw new Error('ADMIN_PATH must look like /my-secret-word (3-60 letters, numbers or dashes) and not clash with a shop page.');
    }
    return p;
  })(),
  dataDir: path.resolve(ROOT, env.DATA_DIR || 'data'),
  get dbPath() { return path.join(this.dataDir, 'store.db'); },
  get uploadDir() { return path.join(this.dataDir, 'uploads'); },
  get invoiceDir() { return path.join(this.dataDir, 'invoices'); },
  studioDir: path.resolve(ROOT, env.STUDIO_DIR || '../dist'),
  trustProxy: env.TRUST_PROXY || (production ? '1' : ''),

  // Outgoing email (admin confirmation codes). Any SMTP works, e.g. Gmail with an App Password:
  // SMTP_HOST=smtp.gmail.com SMTP_PORT=465 SMTP_USER=you@gmail.com SMTP_PASS=<16-char app password>
  mail: {
    enabled: Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS),
    host: env.SMTP_HOST || '', port: Number(env.SMTP_PORT || 465),
    user: env.SMTP_USER || '', pass: env.SMTP_PASS || '',
    // Admin OTPs for sign-in changes go here (the shop owner's email).
    adminEmail: (env.ADMIN_EMAIL || '').trim().toLowerCase(),
    // "Forgot password" links go here (ADMIN_EMAIL when not set).
    resetEmail: (env.ADMIN_RESET_EMAIL || env.ADMIN_EMAIL || '').trim().toLowerCase(),
    from: env.MAIL_FROM || (env.SMTP_USER ? `TUUTOO Clothing <${env.SMTP_USER}>` : ''),
    // Local testing only: print emails to the server log instead of sending them.
    devLog: !production && env.MAIL_DEV_LOG === '1',
  },

  payhere: {
    enabled: Boolean(env.PAYHERE_MERCHANT_ID && env.PAYHERE_MERCHANT_SECRET),
    merchantId: env.PAYHERE_MERCHANT_ID || '',
    merchantSecret: env.PAYHERE_MERCHANT_SECRET || '',
    sandbox: env.PAYHERE_SANDBOX !== 'false',
    get checkoutUrl() { return this.sandbox ? 'https://sandbox.payhere.lk/pay/checkout' : 'https://www.payhere.lk/pay/checkout'; },
  },

  koko: {
    enabled: Boolean(env.KOKO_MERCHANT_ID && env.KOKO_API_KEY && env.KOKO_PRIVATE_KEY && env.KOKO_PUBLIC_KEY),
    merchantId: env.KOKO_MERCHANT_ID || '',
    apiKey: env.KOKO_API_KEY || '',
    privateKey: env.KOKO_PRIVATE_KEY || '',   // merchant RSA private key (PEM)
    publicKey: env.KOKO_PUBLIC_KEY || '',     // Koko's RSA public key (PEM) for callback verification
    sandbox: env.KOKO_SANDBOX !== 'false',
    pluginName: env.KOKO_PLUGIN_NAME || 'customapi',
    pluginVersion: env.KOKO_PLUGIN_VERSION || '1.0.0',
    get checkoutUrl() { return this.sandbox ? 'https://devapi.paykoko.com/api/merchants/orderCreate' : 'https://prodapi.paykoko.com/api/merchants/orderCreate'; },
  },

};

if (production && !config.baseUrl.startsWith('https://')) {
  console.warn('[config] BASE_URL should be https:// in production. Payment callbacks require a public HTTPS URL.');
}
