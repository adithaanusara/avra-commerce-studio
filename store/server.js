import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from './lib/config.js';
import { HttpError } from './lib/util.js';
import { getProductBySlug, publicProduct } from './lib/products.js';
import { getPackBySlug, publicPack } from './lib/giftpacks.js';
import { getSettings } from './lib/db.js';
import { POLICIES, getPolicy, renderPolicy, prettyDate } from './lib/policies.js';
import { publicHero } from './lib/hero.js';
import { router as publicApi } from './routes/public.js';
import { router as adminApi } from './routes/admin.js';
import { router as paymentsApi } from './routes/payments.js';
import dressoraTryon from './lib/dressora-tryon.cjs';

const PUBLIC = path.join(ROOT, 'public');
const app = express();
app.disable('x-powered-by');
if (config.trustProxy) app.set('trust proxy', /^\d+$/.test(config.trustProxy) ? Number(config.trustProxy) : config.trustProxy);

/* ---------- Security headers ---------- */
// The 3D studio uses an inline import map; allow exactly that script by hash.
const studioIndexPath = path.join(config.studioDir, 'index.html');
const studioAvailable = fs.existsSync(studioIndexPath);
const importMapHashes = [];
if (studioAvailable) {
  const html = fs.readFileSync(studioIndexPath, 'utf8');
  for (const m of html.matchAll(/<script type="importmap">([\s\S]*?)<\/script>/g)) {
    importMapHashes.push(`'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
  }
}

const paymentOrigins = ['https://www.payhere.lk', 'https://sandbox.payhere.lk', 'https://*.payhere.lk', 'https://*.paykoko.com', 'https://paykoko.com'];
const csp = (extra = {}) => ({
  useDefaults: false,
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", ...(extra.script || [])],
    styleSrc: ["'self'", 'https://fonts.googleapis.com', ...(extra.style || [])],
    fontSrc: ["'self'", 'https://fonts.gstatic.com'],
    imgSrc: ["'self'", 'data:', 'blob:'],
    connectSrc: ["'self'", ...(extra.connect || [])],
    workerSrc: ["'self'", ...(extra.worker || [])],
    mediaSrc: ["'self'", ...(extra.media || [])],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    frameAncestors: ["'none'"],
    formAction: ["'self'", ...paymentOrigins],
    upgradeInsecureRequests: config.production ? [] : null,
  },
});

const storeHelmet = helmet({
  contentSecurityPolicy: csp(),
  crossOriginEmbedderPolicy: false,
  strictTransportSecurity: config.production ? { maxAge: 31536000, includeSubDomains: true } : false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
});
// Studio: WebAssembly (MediaPipe), blob workers, inline style attributes set by the 3D UI.
const studioHelmet = helmet({
  contentSecurityPolicy: csp({ script: ["'wasm-unsafe-eval'", ...importMapHashes], style: ["'unsafe-inline'"], connect: ['blob:', 'data:'], worker: ['blob:'] }),
  crossOriginEmbedderPolicy: false,
  strictTransportSecurity: config.production ? { maxAge: 31536000, includeSubDomains: true } : false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
});
// Admin: WebAssembly for the in-browser automatic garment cut-out (onnxruntime-web);
// blob: media to preview a chosen hero video (and grab its cover frame) before it's uploaded.
const adminHelmet = helmet({
  contentSecurityPolicy: csp({ script: ["'wasm-unsafe-eval'"], media: ['blob:'] }),
  crossOriginEmbedderPolicy: false,
  strictTransportSecurity: config.production ? { maxAge: 31536000, includeSubDomains: true } : false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
});
const isAdminPage = (p) => p === config.adminPath || p.startsWith(`${config.adminPath}/`);
app.use((req, res, next) => {
  res.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  // Preview/demo deploys (NOINDEX=1) stay out of Google until the real launch.
  if (process.env.NOINDEX === '1') res.set('X-Robots-Tag', 'noindex, nofollow');
  (req.path.startsWith('/studio') ? studioHelmet : isAdminPage(req.path) ? adminHelmet : storeHelmet)(req, res, next);
});

/* ---------- Body parsing ---------- */
app.use(cookieParser());
app.use('/api/payments', express.urlencoded({ extended: false, limit: '20kb' }), paymentsApi);
app.use(express.json({ limit: '100kb' }));

// CSRF defence-in-depth: browsers send Origin on cross-site POSTs; reject foreign origins.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin) {
    const host = req.get('host');
    let ok = false;
    try { ok = new URL(origin).host === host || origin === config.baseUrl; } catch { ok = false; }
    if (!ok) return next(new HttpError(403, 'Cross-site request blocked.'));
  }
  next();
});

/* ---------- Dressora virtual try-on (same flow as the WordPress plugin) ---------- */
// The shopper photo is saved under /uploads/dressora-temp/ for the relay to download, the relay posts
// the result back to /api/dressora/try-on-complete, and the popup polls /try-on-status.
// The relay address (DRESSORA_WEBHOOK_URL) lives only in the server environment.
// The callback secret: DRESSORA_CALLBACK_SECRET, else one is made when the server starts
// (fine on one instance: pending try-ons are kept on this machine anyway).
const dressoraSecret = process.env.DRESSORA_CALLBACK_SECRET || crypto.randomBytes(32).toString('hex');
app.use('/api/dressora', dressoraTryon.createDressoraHandler({
  uploadsDir: config.uploadDir,
  publicBaseUrl: process.env.PUBLIC_BASE_URL || config.baseUrl,
  callbackSecret: dressoraSecret,
  // The garment is the chosen colour's first photo (its jpg), else the product's try-on photo.
  findProduct: (slug, fields = {}) => {
    const raw = getProductBySlug(slug);
    const p = publicProduct(raw);
    if (!p) return null;
    const color = String(fields.color || '').slice(0, 60);
    if (color && p.colors.length && color !== p.colors[0].name) {
      let images = [];
      try { images = JSON.parse(raw.images || '[]'); } catch { images = []; }
      const first = images.find((im) => im.color === color);
      if (first?.tryon) p.tryOnImage = first.tryon;
    }
    return p;
  },
}));

app.use('/api', publicApi);
app.use('/api/admin', adminApi);
app.use('/api', (req, res, next) => next(new HttpError(404, 'Not found.')));

/* ---------- Uploaded images ---------- */
app.use('/uploads', express.static(config.uploadDir, {
  maxAge: '30d', immutable: true, index: false, dotfiles: 'deny',
  setHeaders: (res, filePath) => {
    res.set('X-Content-Type-Options', 'nosniff');
    // Try-on photos are personal and short-lived: never cached or indexed.
    if (filePath.includes(`${path.sep}dressora-temp${path.sep}`)) res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  },
}));

/* ---------- onnxruntime-web (only the files the admin cut-out worker loads) ---------- */
const ORT_FILES = new Set(['ort.webgpu.min.mjs', 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']);
const ortDir = path.join(ROOT, 'node_modules', 'onnxruntime-web', 'dist');
app.get('/vendor/ort/:file', (req, res, next) => {
  if (!ORT_FILES.has(req.params.file)) return next();
  res.set('Cache-Control', config.production ? 'public, max-age=604800' : 'no-cache');
  res.sendFile(path.join(ortDir, req.params.file), { headers: req.params.file.endsWith('.wasm') ? { 'Content-Type': 'application/wasm' } : {} });
});

/* ---------- 3D studio (existing Avra module) ---------- */
if (studioAvailable) {
  const bridge = '<link rel="stylesheet" href="/css/studio-bridge.css"><script type="module" src="/js/studio-bridge.js"></script>';
  const studioHtml = () => fs.readFileSync(studioIndexPath, 'utf8')
    .replace('<title>Avra — Avatar Studio</title>', '<title>3D Fitting Room — Tuutoo Clothing</title>')
    .replace('</head>', `${bridge}</head>`);
  let cached = null;
  app.get(['/studio', '/studio/', '/studio/index.html'], (req, res) => {
    if (req.path === '/studio') return res.redirect(301, '/studio/' + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''));
    if (!cached || !config.production) cached = studioHtml();
    res.set('Cache-Control', 'no-cache').type('html').send(cached);
  });
  app.use('/studio', express.static(config.studioDir, {
    index: false, maxAge: config.production ? '7d' : 0,
    setHeaders: (res, p) => { if (p.endsWith('.wasm')) res.set('Content-Type', 'application/wasm'); },
  }));
}

/* ---------- Product pages with SEO meta ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const productTemplate = () => fs.readFileSync(path.join(PUBLIC, 'product.html'), 'utf8');
let productTpl = null;
app.get('/product/:slug', (req, res, next) => {
  const p = publicProduct(getProductBySlug(req.params.slug));
  if (!p) return next();
  if (!productTpl || !config.production) productTpl = productTemplate();
  const s = getSettings();
  const title = `${p.name} — ${s.storeName}`;
  const desc = (p.description || `${p.name} from ${s.storeName}`).replace(/\s+/g, ' ').slice(0, 160);
  const img = p.images[0] ? config.baseUrl + p.images[0].src : '';
  const ld = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Product', name: p.name, sku: p.sku || undefined, image: img || undefined, description: desc,
    offers: { '@type': 'Offer', priceCurrency: 'LKR', price: (p.price / 100).toFixed(2), availability: p.inStock || p.customizable ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', url: `${config.baseUrl}/product/${p.slug}` },
  }).replace(/</g, '\\u003c');
  const meta = `<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:type" content="product"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${img ? `<meta property="og:image" content="${esc(img)}">` : ''}
<link rel="canonical" href="${esc(config.baseUrl)}/product/${esc(p.slug)}">${p.images[0] ? `<link rel="preload" as="image" href="${esc(p.images[0].src)}" fetchpriority="high">` : ''}<script type="application/ld+json">${ld}</script>`;
  // JSON-LD is data, not executed; CSP still blocks it from running as script.
  res.set('Cache-Control', 'no-cache').type('html').send(productTpl.replace(/<title>[^<]*<\/title>/, meta));
});

// One gift pack: the same page as the list (the script reads the address), with the pack's own title and photo.
let packTpl = null;
app.get(['/gift-packs/:slug'], (req, res, next) => {
  const p = publicPack(getPackBySlug(req.params.slug));
  if (!p) return next();
  if (!packTpl || !config.production) packTpl = fs.readFileSync(path.join(PUBLIC, 'gift-packs.html'), 'utf8');
  const s = getSettings();
  const title = `${p.name} — Gift pack — ${s.storeName}`;
  const desc = (p.description || `${p.name}, a gift pack from ${s.storeName}`).replace(/\s+/g, ' ').slice(0, 160);
  const img = p.cover?.src ? config.baseUrl + p.cover.src : '';
  const meta = `<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:type" content="product"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${img ? `<meta property="og:image" content="${esc(img)}">` : ''}
<link rel="canonical" href="${esc(config.baseUrl)}/gift-packs/${esc(p.slug)}">`;
  res.set('Cache-Control', 'no-cache').type('html').send(packTpl.replace(/<title>[^<]*<\/title>\s*<meta name="description"[^>]*>/, meta));
});

/* ---------- Clean addresses: /terms, not /terms.html. Old links (bookmarks, emails, payment
   return URLs) get a permanent redirect that keeps the query string. ---------- */
const RENAMED = { privacy: 'privacy-policy', refund: 'refund-policy' };
app.get(/^\/([a-z0-9-]+)\.html$/, (req, res, next) => {
  const name = req.params[0];
  if (name === 'index') return next();
  const q = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect(301, `/${RENAMED[name] || name}${q}`);
});

/* ---------- Shop policies (text edited in the admin panel, rendered safely here) ---------- */
const policyTpl = new Map();
for (const [key, def] of Object.entries(POLICIES)) {
  // Served at its clean address (def.page, e.g. /privacy-policy); the old /privacy is redirected below.
  if (def.page !== `/${key}`) app.get(`/${key}`, (req, res) => res.redirect(301, def.page + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '')));
  app.get(def.page, (req, res) => {
    if (!policyTpl.has(key) || !config.production) policyTpl.set(key, fs.readFileSync(path.join(PUBLIC, `${key}.html`), 'utf8'));
    const s = getSettings();
    const p = getPolicy(key, s);
    // Replacer functions, so a "$&" typed in the policy text stays literal.
    const html = policyTpl.get(key)
      .replace('<!--policy-date-->', () => esc(prettyDate(p.updatedAt)))
      .replace('<!--policy-->', () => renderPolicy(p.text, s));
    res.set('Cache-Control', 'no-cache').type('html').send(html);
  });
}

/* ---------- Home page: when the owner's own hero slides are on, drop the built-in video (and its preloads)
   so it isn't downloaded or flashed before the slides appear; the first slide's picture is preloaded instead. ---------- */
let homeTpl = null;
app.get(['/', '/index', '/index.html'], (req, res, next) => {
  const s = getSettings();
  const slides = s.heroMode === 'images' ? publicHero(s) : [];
  if (!slides.length) return next();
  if (!homeTpl || !config.production) homeTpl = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  // Phones held upright use the phone versions only when every slide has one (see home.js).
  const pick = (m) => (slides[0].type === 'image' ? m?.src : m?.poster) || '';
  const tall = slides.every((x) => x.mobile), PHONE = '(max-width: 900px) and (orientation: portrait)';
  const preload = (href, media) => (href ? `<link rel="preload" as="image" href="${esc(href)}" fetchpriority="high"${media ? ` media="${media}"` : ''}>` : '');
  const preloads = tall ? preload(pick(slides[0].desktop), `not all and ${PHONE}`) + preload(pick(slides[0].mobile), PHONE) : preload(pick(slides[0].desktop));
  const html = homeTpl
    .replace(/<link rel="preload" as="image" href="\/media\/[^"]*"[^>]*>/g, '')
    .replace(/<video id="hero-video"[\s\S]*?<\/video>/, '')
    .replace('class="hero hero-video" id="hero"', 'class="hero hero-video hero-custom" id="hero"')
    .replace('</head>', () => `${preloads}</head>`);
  res.set('Cache-Control', 'no-cache').type('html').send(html);
});

/* ---------- Admin panel (at ADMIN_PATH; /admin itself is "not found" when it is moved) ---------- */
const ADMIN_DIR = path.join(PUBLIC, 'admin');
app.use((req, res, next) => {
  let p = req.path;
  try { p = decodeURIComponent(p); } catch { /* bad escapes: express.static refuses them too */ }
  p = p.toLowerCase().replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  if (p === '/admin' || p.startsWith('/admin/') || p.startsWith('/admin.')) {
    if (config.adminPath !== '/admin') return res.status(404).sendFile(path.join(PUBLIC, '404.html'));
  }
  next();
});
app.use(config.adminPath, (req, res, next) => { res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-cache' }); next(); },
  express.static(ADMIN_DIR, { index: 'index.html', dotfiles: 'deny' }));

/* ---------- Static storefront ---------- */
app.use(express.static(PUBLIC, {
  extensions: ['html'], index: 'index.html',
  setHeaders: (res, p) => {
    // Pages, scripts and styles are revalidated every visit (a quick 304 when unchanged) so a new
    // deploy shows at once; images, video and fonts keep a day of caching. store.css is linked with a
    // content hash (?v=…, tools/build-pages.py), so that exact URL never changes and is cached for a year.
    if (config.production && p.endsWith('.css') && /[?&]v=[0-9a-f]{6,}/.test(res.req.originalUrl)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
    else if (/\.(html|js|mjs|css)$/.test(p)) res.set('Cache-Control', 'no-cache');
    else res.set('Cache-Control', config.production ? 'public, max-age=86400' : 'no-cache');
  },
}));

app.use((req, res) => res.status(404).sendFile(path.join(PUBLIC, '404.html')));

/* ---------- Errors ---------- */
app.use((err, req, res, next) => {
  let status = err.status || err.statusCode || 500;
  let message = err instanceof HttpError ? err.message : 'Something went wrong. Please try again.';
  if (err.code === 'LIMIT_FILE_SIZE') { status = 400; message = req.path.includes('/hero/') ? 'File is too large (videos up to 40 MB, images up to 25 MB).' : 'File is too large (max 25 MB per photo).'; }
  else if (err.code?.startsWith?.('LIMIT_')) { status = 400; message = 'Upload rejected: too many files or fields.'; }
  else if (err.type === 'entity.too.large') { status = 413; message = 'Request too large.'; }
  else if (err.type === 'entity.parse.failed') { status = 400; message = 'Invalid request.'; }
  if (status >= 500) console.error(err);
  if (res.headersSent) return next(err);
  if (req.path.startsWith('/api')) res.status(status).json({ error: message });
  else res.status(status).type('text').send(message);
});

export default app;

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(ROOT, 'server.js')) {
  app.listen(config.port, () => {
    console.log(`Tuutoo store running at ${config.baseUrl} (port ${config.port})`);
    console.log(`Payments: PayHere ${config.payhere.enabled ? (config.payhere.sandbox ? 'SANDBOX' : 'LIVE') : 'off'} · Koko ${config.koko.enabled ? (config.koko.sandbox ? 'SANDBOX' : 'LIVE') : 'off'}`);
    if (!studioAvailable) console.warn(`3D studio not found at ${config.studioDir}`);
  });
}
