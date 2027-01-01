// Shared storefront code: header/footer, cart, helpers.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (cents) => 'Rs. ' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bag: '<path d="M5 8h14l-1 13H6L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  menu: '<path d="M3 7h18M3 12h18M3 17h18"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  truck: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',
  ruler: '<path d="M3 17 17 3l4 4L7 21Z"/><path d="m7 13 2 2m1-5 2 2m1-5 2 2"/>',
  cube: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  spark: '<path d="m12 3 2.7 6.3L21 12l-6.3 2.7L12 21l-2.7-6.3L3 12l6.3-2.7Z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  heart: '<path d="M12 20s-7-4.4-9-9a4.8 4.8 0 0 1 9-3 4.8 4.8 0 0 1 9 3c-2 4.6-9 9-9 9Z"/>',
  compare: '<path d="M16 4l4 4-4 4M20 8H8M8 20l-4-4 4-4M4 16h12"/>',
  cart: '<path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L20 8H6.2"/><circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  home: '<path d="M4 10.5 12 4l8 6.5"/><path d="M6 9v11h12V9"/><path d="M10 20v-6h4v6"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
  account: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.5 18.2c1.3-2 3.2-3 5.5-3s4.2 1 5.5 3"/>',
};
export const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
export const SOCIAL = {
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8V6.5c0-.8.2-1.3 1.4-1.3H17V2.1C16.6 2 15.5 2 14.3 2 11.8 2 10 3.5 10 6.3V8H7.5v3.4H10V22h4V11.4h2.7l.4-3.4Z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4ZM17.3 5.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4ZM12 2c-2.7 0-3 0-4.1.1C4.3 2.2 2.2 4.3 2.1 7.9 2 9 2 9.3 2 12s0 3 .1 4.1c.1 3.6 2.2 5.7 5.8 5.8 1.1.1 1.4.1 4.1.1s3 0 4.1-.1c3.6-.1 5.7-2.2 5.8-5.8.1-1.1.1-1.4.1-4.1s0-3-.1-4.1c-.1-3.6-2.2-5.7-5.8-5.8C15 2 14.7 2 12 2Z"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.6 5.8A4.3 4.3 0 0 1 15.5 3h-3.2v12.4a2.6 2.6 0 1 1-2.6-2.6c.3 0 .5 0 .8.1V9.6a5.9 5.9 0 1 0 5 5.8V9.1a7.4 7.4 0 0 0 4.3 1.4V7.3a4.3 4.3 0 0 1-3.2-1.5Z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.8 14.1c-.2.7-1.4 1.3-2 1.4-.5.1-1.1.1-1.8-.1a16 16 0 0 1-1.6-.6c-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.2-1.6-1.2-3s.8-2.2 1-2.5c.3-.3.6-.4.8-.4h.6c.2 0 .4 0 .7.5l1 2.4c.1.2.1.4 0 .6l-.3.5-.5.5c-.1.2-.3.3-.1.6.2.3.7 1.2 1.6 2 1.1.9 2 1.2 2.3 1.4.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l2.3 1.1c.3.2.5.2.6.4.1.1.1.7-.1 1.3Z"/></svg>',
};

/* ---------------- API ---------------- */
export async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    ...opts,
    headers: { ...(opts.body && !(opts.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) },
    body: opts.body && !(opts.body instanceof FormData) && typeof opts.body !== 'string' ? JSON.stringify(opts.body) : opts.body,
    credentials: 'same-origin',
  });
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

let configPromise;
export const getConfig = () => (configPromise ||= api('/config').catch(() => ({ storeName: 'Tuutoo Clothing', paymentMethods: [], hero: [], districts: [] })));

/* ---------------- Cart (localStorage) ---------------- */
const CART_KEY = 'tt-cart-v1';
const safeStorage = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
};
export const cart = {
  items() {
    try { const a = JSON.parse(safeStorage.get(CART_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
  },
  save(items) { safeStorage.set(CART_KEY, JSON.stringify(items)); renderCartCount(); document.dispatchEvent(new CustomEvent('cart:change')); },
  key(i) {
    if (i.packId) return `pack|${i.packId}|${JSON.stringify((i.picks || []).map((x) => [x.productId, x.size, x.color || '']))}`;
    return `${i.productId}|${i.color || ''}|${i.fabric?.id || ''}|${i.size}|${i.custom ? JSON.stringify(i.custom.measurements) : ''}`;
  },
  max: (i) => (i.packId ? 10 : 20),
  add(item) {
    const items = cart.items();
    const k = cart.key(item);
    const found = items.find((i) => cart.key(i) === k);
    if (found) found.qty = Math.min(cart.max(found), found.qty + item.qty);
    else items.push({ ...item, id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()) });
    cart.save(items);
  },
  update(id, qty) { cart.save(cart.items().map((i) => (i.id === id ? { ...i, qty: Math.max(1, Math.min(cart.max(i), qty)) } : i))); },
  remove(id) { cart.save(cart.items().filter((i) => i.id !== id)); },
  clear() { cart.save([]); },
  count() { return cart.items().reduce((a, i) => a + i.qty, 0); },
  subtotal() { return cart.items().reduce((a, i) => a + i.price * i.qty, 0); },
};

/* ---------------- Wishlist & compare (localStorage, product ids) ---------------- */
function idList(key, max) {
  const read = () => { try { const a = JSON.parse(safeStorage.get(key) || '[]'); return Array.isArray(a) ? a.filter(Number.isInteger) : []; } catch { return []; } };
  const write = (a) => { safeStorage.set(key, JSON.stringify(a)); renderCartCount(); document.dispatchEvent(new CustomEvent('lists:change')); };
  return {
    ids: read,
    has: (id) => read().includes(id),
    toggle(id) { const a = read(); const i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else { if (a.length >= max) a.shift(); a.push(id); } write(a); return i < 0; },
    drop(id) { write(read().filter((x) => x !== id)); },
  };
}
export const wishlist = idList('tt-wishlist', 100);
export const compare = idList('tt-compare', 4);

function renderCartCount() {
  const counts = { cart: cart.count(), wish: wishlist.ids().length, compare: compare.ids().length };
  for (const el of $$('[data-cart-count]')) { el.textContent = counts.cart; el.hidden = counts.cart === 0; }
  for (const el of $$('[data-wish-count]')) { el.textContent = counts.wish; el.hidden = counts.wish === 0; }
  for (const el of $$('[data-compare-count]')) { el.textContent = counts.compare; el.hidden = counts.compare === 0; }
}

/* ---------------- Toast ---------------- */
let toastTimer;
export function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ---------------- Product card ---------------- */
export function bnplLine(price, cfg) {
  if (!cfg?.paymentMethods?.includes('koko')) return '';
  return `<div class="bnpl">or 3 × <b>${money(Math.ceil(price / 3))}</b> with Koko</div>`;
}

export function priceHtml(p) {
  return `<div class="price ${p.comparePrice ? 'on-sale' : ''}"><span class="now">${money(p.price)}</span>${p.comparePrice ? `<span class="was">${money(p.comparePrice)}</span>` : ''}</div>`;
}

export function productCard(p, cfg) {
  const first = p.colors?.[0]?.name;
  const photos = first ? p.images.filter((im) => !im.color || im.color === first) : p.images;
  const img = photos[0], alt = photos[1], n = photos.length;
  const off = p.comparePrice ? Math.round((1 - p.price / p.comparePrice) * 100) : 0;
  const href = `/product/${encodeURIComponent(p.slug)}`;
  const many = p.colors?.length > 1;
  // Other colours of this design: round swatches on the photo; hovering one shows that colour's photos.
  const swatches = many ? `<div class="card-swatches" role="group" aria-label="Colours">${p.colors.map((c, k) => {
    const ph = p.images.filter((im) => !im.color || im.color === c.name).map((im) => im.thumb);
    return `<a href="${href}?color=${encodeURIComponent(c.name)}" class="card-sw${k ? '' : ' on'}" data-imgs="${esc(ph.join('|'))}" title="${esc(c.name)}" aria-label="${esc(p.name)} – ${esc(c.name)}"><img src="${esc(c.thumb)}" alt="" loading="lazy" decoding="async"></a>`;
  }).join('')}</div>` : '';
  return `<article class="card${!p.inStock ? ' is-out' : ''}">
    <div class="card-fig">
      <a href="${href}" class="card-media" aria-label="${esc(p.name)}"${n > 1 || many ? ` data-imgs="${esc(photos.map((im) => im.thumb).join('|'))}"` : ''}>
        ${img ? `<img src="${esc(img.thumb)}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : ''}
        ${alt ? `<img class="alt" src="${esc(alt.thumb)}" alt="" loading="lazy" decoding="async">` : ''}
        ${!p.inStock ? '<span class="sold-tag">Sold out</span>' : off ? `<span class="badge sale">${off}% off</span>` : ''}
        ${n > 1 || many ? `<span class="card-dots" aria-hidden="true">${n > 1 ? '<i></i>'.repeat(n) : ''}</span>` : ''}
      </a>
      ${swatches}
    </div>
    <div class="card-actions">
      <button type="button" data-wish="${p.id}" aria-pressed="${wishlist.has(p.id)}" aria-label="Add to wishlist" title="Wishlist">${icon('heart')}</button>
      <button type="button" data-compare="${p.id}" class="${compare.has(p.id) ? 'compare-on' : ''}" aria-label="Compare" title="Compare">${icon('compare')}</button>
    </div>
    <div class="card-body">
      ${p.category ? `<div class="card-cat">${esc(p.category.name)}</div>` : ''}
      <h3 class="card-title"><a href="${href}">${esc(p.name)}</a></h3>
      ${priceHtml(p)}
      ${p.colors?.length > 1 ? `<div class="card-colors">${p.colors.length} colours</div>` : ''}
      ${bnplLine(p.price, cfg)}
    </div>
  </article>`;
}

/* Card photo cycling: hovering a card (mouse) steps through all of its photos;
   on touch screens the arrows or a sideways swipe change the photo. */
const CARD_CYCLE_MS = 1300;
const cardStates = new WeakMap();
function cardState(media) {
  let st = cardStates.get(media);
  if (st) return st;
  const list = (media.dataset.imgs || '').split('|').filter(Boolean);
  const imgs = [...media.querySelectorAll(':scope > img')];
  imgs.forEach((im) => im.classList.remove('alt'));
  for (let k = imgs.length; k < list.length; k++) {
    const im = document.createElement('img');
    im.alt = ''; im.decoding = 'async'; im.src = list[k];
    imgs[imgs.length - 1].after(im); imgs.push(im);
  }
  imgs.forEach((im) => { im.loading = 'eager'; });
  imgs[0]?.classList.add('on');
  media.classList.add('cyc');
  st = { media, imgs, dots: [...media.querySelectorAll('.card-dots i')], i: 0, timer: 0, fade: 0 };
  st.dots[0]?.classList.add('on');
  cardStates.set(media, st);
  return st;
}
function cardShow(st, j) {
  if (j === st.i || !st.imgs[j]) return;
  const old = st.imgs[st.i];
  st.imgs.forEach((im) => im.classList.remove('prev'));
  old.classList.replace('on', 'prev');
  st.imgs[j].classList.add('on');
  st.dots.forEach((d, k) => d.classList.toggle('on', k === j));
  st.i = j;
  clearTimeout(st.fade); st.fade = setTimeout(() => old.classList.remove('prev'), 600);
}
const cardReady = (im) => im.complete && im.naturalWidth > 0;
let hoverMedia = null;
function cardStart(media) {
  const st = cardState(media);
  if (st.imgs.length < 2) return;
  const first = st.imgs[1];
  if (cardReady(first)) cardShow(st, 1);
  else first.addEventListener('load', () => { if (hoverMedia === media && st.i === 0) cardShow(st, 1); }, { once: true });
  clearInterval(st.timer);
  st.timer = setInterval(() => { const j = (st.i + 1) % st.imgs.length; if (cardReady(st.imgs[j])) cardShow(st, j); }, CARD_CYCLE_MS);
}
function cardStop(media) {
  const st = cardStates.get(media);
  if (!st) return;
  clearInterval(st.timer); st.timer = 0; cardShow(st, 0);
}
document.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return;
  const media = e.target.closest?.('.card')?.querySelector('.card-media[data-imgs]') || null;
  if (media === hoverMedia) {
    // Back from a colour swatch onto the photo: cycle that colour's photos.
    if (media && !e.target.closest('.card-swatches') && !cardStates.get(media)?.timer) cardStart(media);
    return;
  }
  if (hoverMedia) cardStop(hoverMedia);
  hoverMedia = media;
  if (media) cardStart(media);
});
document.documentElement.addEventListener('mouseleave', () => { if (hoverMedia) { cardStop(hoverMedia); hoverMedia = null; } });

/* Colour swatches on a card: hovering (or focusing) one swaps the card to that colour's photos. */
function cardColor(sw) {
  const card = sw.closest('.card'), media = card?.querySelector('.card-media');
  if (!media) return;
  const old = cardStates.get(media);
  if (sw.classList.contains('on')) { if (old) cardStop(media); return; }
  const list = (sw.dataset.imgs || '').split('|').filter(Boolean);
  if (!list.length) return;
  card.querySelectorAll('.card-sw').forEach((x) => x.classList.toggle('on', x === sw));
  if (old) { clearInterval(old.timer); clearTimeout(old.fade); cardStates.delete(media); }
  const name = media.querySelector(':scope > img')?.alt || '';
  media.querySelectorAll(':scope > img').forEach((im) => im.remove());
  media.classList.remove('cyc');
  const dots = media.querySelector('.card-dots');
  if (dots) dots.innerHTML = list.length > 1 ? '<i></i>'.repeat(list.length) : '';
  const first = document.createElement('img');
  first.src = list[0]; first.alt = name; first.decoding = 'async';
  media.prepend(first);
  media.dataset.imgs = list.join('|');
  const link = sw.getAttribute('href');
  media.setAttribute('href', link);
  card.querySelector('.card-title a')?.setAttribute('href', link);
  cardState(media);   // shows the first photo of the new colour; the rest load for the hover cycle
}
document.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') { const sw = e.target.closest?.('.card-sw'); if (sw) cardColor(sw); } });
document.addEventListener('focusin', (e) => { const sw = e.target.closest?.('.card-sw'); if (sw?.matches(':focus-visible')) cardColor(sw); });
// A tap (phones) on another colour shows it right here on the card; tapping the chosen colour opens the product.
document.addEventListener('click', (e) => {
  const sw = e.target.closest?.('.card-sw');
  if (!sw || sw.classList.contains('on') || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault(); cardColor(sw);
});

export function skeletonCards(n = 8) {
  return Array.from({ length: n }, () => `<div class="card"><div class="card-media skeleton"></div><div class="card-body"><div class="skeleton skel-line"></div><div class="skeleton skel-line short"></div></div></div>`).join('');
}

/* ---------------- Announcement marquee ---------------- */
// Messages scroll left → right. The track holds the list twice so the loop is seamless.
function announceBar(text, color) {
  const msgs = String(text || '').split('|').map((m) => m.trim()).filter(Boolean);
  if (!msgs.length) return '';
  const group = `<span class="announce-group">${msgs.map((m) => `<span>${esc(m)}</span><i aria-hidden="true">✦</i>`).join('')}</span>`;
  const theme = ['red', 'yellow', 'white', 'custom'].includes(color) ? ` announce-${color}` : '';
  return `<div class="announce${theme}" role="region" aria-label="Store announcements">
    <span class="sr-only">${esc(msgs.join('. '))}</span>
    <div class="announce-track" aria-hidden="true">${group.repeat(4)}</div>
  </div>`;
}

/* ---------------- Customer account (sign in / create account) ---------------- */
export const accountState = { customer: null, csrf: '' };
export const accountReady = api('/account/me').then((r) => Object.assign(accountState, { customer: r.customer, csrf: r.csrf || '' })).catch(() => accountState);
/** POST to a signed-in account endpoint with its CSRF token. */
export const accountApi = (path, body) => api(path, { method: 'POST', body: body || {}, headers: { 'X-CSRF-Token': accountState.csrf } });

/** Sign-in and create-account forms (used in the side panel and on the account page). */
export function authForms(id) {
  const pw = (name, label, auto) => `<div class="ac-pw"><input name="${name}" type="password" placeholder="${label}" aria-label="${label}" autocomplete="${auto}" required maxlength="200" readonly data-noautofill><button type="button" class="ac-eye" aria-label="Show password" aria-pressed="false">${icon('eye')}</button></div>`;
  return `
    <form class="ac-form" data-mode="login" novalidate>
      <input name="email" type="email" placeholder="Email" aria-label="Email" autocomplete="email" required maxlength="120" readonly data-noautofill>
      ${pw('password', 'Password', 'current-password')}
      <div class="ac-row"><label class="ac-check"><input type="checkbox" name="remember"> Remember me</label><button type="button" class="ac-link" data-ac="forgot">Lost your password?</button></div>
      <p class="ac-error" role="alert" hidden></p>
      <button class="btn block" type="submit">Sign in</button>
      <p class="ac-switch">New here? <button type="button" class="ac-link" data-ac="register">Create an account</button></p>
    </form>
    <form class="ac-form" data-mode="register" novalidate hidden>
      <input name="name" placeholder="Your name" aria-label="Your name" autocomplete="name" maxlength="80">
      <input name="email" type="email" placeholder="Email" aria-label="Email" autocomplete="email" required maxlength="120" readonly data-noautofill>
      ${pw('password', 'Password (8+ characters, letters and numbers)', 'new-password')}
      <label class="ac-check"><input type="checkbox" name="remember"> Remember me</label>
      <p class="ac-error" role="alert" hidden></p>
      <button class="btn block" type="submit">Create account</button>
      <p class="ac-switch">Already have an account? <button type="button" class="ac-link" data-ac="login">Sign in</button></p>
    </form>
    <div class="ac-form" data-mode="forgot" hidden>
      <p class="ac-note">Message us on WhatsApp from the number you shop with, tell us your account email, and we’ll send you a secure link to set a new password.</p>
      <a class="btn block" data-ac-wa href="/contact">Message us on WhatsApp</a>
      <p class="ac-switch"><button type="button" class="ac-link" data-ac="login">Back to sign in</button></p>
    </div>
    <p class="ac-guest">Ordered without an account? <a href="/account#track">Track an order</a></p>`;
}

export function wireAuthForms(root, onDone) {
  if (!root) return;
  const titles = { login: 'Sign in', register: 'Create account', forgot: 'Reset password' };
  const show = (mode) => {
    for (const f of root.querySelectorAll('.ac-form')) f.hidden = f.dataset.mode !== mode;
    const t = root.querySelector('#ac-title') || root.closest('.drawer')?.querySelector('#ac-title');
    if (t) t.textContent = titles[mode];
    root.querySelector(`.ac-form[data-mode="${mode}"] input`)?.focus();
  };
  // Browsers fill saved logins (e.g. the shop admin's) into empty sign-in forms on load. Fields stay
  // read-only until the shopper focuses them, so the form starts empty and saved logins are only suggested.
  const unlock = (e) => { if (e.target.matches?.('[data-noautofill]')) e.target.removeAttribute('readonly'); };
  root.addEventListener('focusin', unlock);
  root.addEventListener('pointerdown', unlock);
  root.addEventListener('click', (e) => {
    const sw = e.target.closest('[data-ac]'); if (sw) { show(sw.dataset.ac); return; }
    const eye = e.target.closest('.ac-eye');
    if (eye) { const inp = eye.previousElementSibling, on = inp.type === 'password'; inp.type = on ? 'text' : 'password'; eye.setAttribute('aria-pressed', String(on)); eye.setAttribute('aria-label', on ? 'Hide password' : 'Show password'); }
  });
  getConfig().then((cfg) => { const a = root.querySelector('[data-ac-wa]'); if (a && cfg.whatsapp) { a.href = `https://wa.me/${cfg.whatsapp}?text=${encodeURIComponent('Hi, I need to reset my Tuutoo account password.')}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; } });
  for (const form of root.querySelectorAll('form.ac-form')) form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = form.querySelector('.ac-error'), btn = form.querySelector('[type=submit]');
    err.hidden = true;
    const el = (n) => form.elements.namedItem(n);
    const body = { email: el('email').value.trim(), password: el('password').value, remember: el('remember').checked };
    if (form.dataset.mode === 'register') body.name = form.elements.namedItem('name').value.trim();
    if (!body.email || !body.password) { err.textContent = 'Enter your email and password.'; err.hidden = false; return; }
    btn.disabled = true;
    try {
      const r = await api(`/account/${form.dataset.mode === 'register' ? 'register' : 'login'}`, { method: 'POST', body });
      accountState.csrf = r.csrf; accountState.customer = { email: body.email };
      onDone?.();
    } catch (e2) { err.textContent = e2.message; err.hidden = false; } finally { btn.disabled = false; }
  });
}

/* ---------------- Layout ---------------- */
async function renderLayout() {
  const cfg = await getConfig();
  const cats = await api('/categories').catch(() => []);
  const here = location.pathname + location.search;
  // Every category from Admin → Categories is listed (in its admin order), even before it has products.
  const navCats = cats;
  const brand = esc((cfg.storeName || 'Tuutoo').replace(/\s*clothing$/i, ''));
  const catUrl = (slug) => `/shop?category=${encodeURIComponent(slug)}`;
  const hasCat = (slug) => cats.some((c) => c.slug === slug && c.count > 0);
  // Mega menu picture tiles: built-in photos (fall back to Shop All if a category is empty);
  // Admin → Settings → Menu pictures can change each one's picture, label and link.
  const tiles = [
    ['/shop?sort=newest', '/img/menu/new-arrivals.webp?v=2', 'New arrivals', 'Red butterfly V-back tee dress'],
    [hasCat('tops-blouses') ? catUrl('tops-blouses') : '/shop', '/img/menu/tops.webp?v=2', 'Tops & blouses', 'Two-tone folk embroidered shirt'],
    [hasCat('dresses') ? catUrl('dresses') : '/shop', '/img/menu/dresses.webp?v=2', 'Dresses', 'Lilac butterfly tiered dress'],
  ].map(([href, img, label, alt], i) => {
    const t = Array.isArray(cfg.menuTiles) ? cfg.menuTiles[i] : null;
    if (!t) return [href, img, label, alt];
    return [/^\/(?![/\\])/.test(t.link || '') ? t.link : href, t.src || img, t.label || label, t.src ? (t.label || label) : alt];
  });
  const womenMenu = `
    <div class="wrap mega-inner">
      <div class="mega-col"><h3>Featured</h3>
        <a href="/shop?sort=newest">New Arrivals</a>
        <a href="/shop?sale=1" class="sale-link">Sale</a>
        <a href="/shop">Shop All</a>
        <a href="/gift-packs">Gift Packs</a>
        <a href="/fitting-room">3D Fitting Room</a>
      </div>
      <div class="mega-col"><h3>Explore Women</h3>
        ${navCats.map((c) => `<a href="${catUrl(c.slug)}">${esc(c.name)}</a>`).join('')}
      </div>
      <div class="mega-tiles">
        ${tiles.map(([href, img, label, alt]) => `<a class="mega-tile" href="${esc(href)}"><span class="mega-ph"><img src="${esc(img)}" alt="${esc(alt)}" width="720" height="900" loading="lazy" decoding="async"></span><span class="mega-label">${esc(label)}</span></a>`).join('')}
      </div>
    </div>`;
  const isActive = (h) => (here === h ? 'active' : '');
  const tabOn = (h) => ((location.pathname === h || (h === "/" && location.pathname === "/index.html")) ? "on" : "");

  const header = $('#site-header');
  if (header) {
    header.outerHTML = `
    ${announceBar(cfg.announcement, cfg.announcementColor)}
    <header class="site-header">
      <div class="wrap header-row">
        <div class="header-left">
          <button class="icon-btn menu-toggle" data-open="menu" aria-label="Open menu">${icon('menu')}</button>
          <a href="/" class="logo" aria-label="${brand} home"><img src="/img/logo.webp" alt="" width="58" height="58"><span class="logo-text">${brand}<small>CLOTHING</small></span></a>
        </div>
        <nav class="main-nav" aria-label="Main">
          <div class="nav-drop"><button type="button" id="mega-btn" aria-expanded="false" aria-controls="mega-women">Women ${icon('chevron')}</button></div>
          <a href="/shop" class="${isActive('/shop')}">Shop All</a>
          <a href="/gift-packs" class="${isActive('/gift-packs')}">Gift Packs</a>
          <a href="/wishlist" class="${isActive('/wishlist')}">Wishlist</a>
          <a href="/contact" class="${isActive('/contact')}">Contact Us</a>
        </nav>
        <div class="header-right">
          <button class="icon-btn" data-open="search" aria-label="Search">${icon('search')}</button>
          <a class="icon-btn hide-mobile" href="/account" data-open="account" aria-label="My account" title="My account">${icon('user')}</a>
          <a class="icon-btn hide-mobile" href="/wishlist" aria-label="Wishlist" title="Wishlist">${icon('heart')}<span class="cart-count" data-wish-count hidden>0</span></a>
          <a class="icon-btn hide-mobile" href="/compare" aria-label="Compare" title="Compare">${icon('compare')}<span class="cart-count" data-compare-count hidden>0</span></a>
          <a class="icon-btn" href="/cart" data-open="cart" aria-label="Shopping cart">${icon('cart')}<span class="cart-count" data-cart-count hidden>0</span></a>
        </div>
      </div>
      <div class="mega" id="mega-women" aria-label="Women">${womenMenu}</div>
    </header>
    <div class="overlay" data-overlay></div>
    <aside class="drawer left menu-drawer" id="menu-drawer" aria-label="Menu">
      <div class="mn-top">
        <button class="icon-btn mn-close" data-close aria-label="Close menu">${icon('close')}</button>
        <form class="mn-search" action="/shop" role="search">${icon('search')}<input name="q" type="search" placeholder="What are you looking for?" aria-label="Search products" maxlength="80"></form>
      </div>
      <nav class="drawer-body mobile-nav" aria-label="Menu">
        <div class="mn-group">
          <button type="button" class="mn-row mn-toggle" aria-expanded="false" aria-controls="mn-women">Women ${icon('chevron')}</button>
          <div class="mn-sub" id="mn-women" hidden>
            <div class="mn-tiles">${tiles.map(([href, img, label, alt]) => `<a class="mn-tile" href="${esc(href)}"><img src="${esc(img)}" alt="${esc(alt)}" width="720" height="900" loading="lazy" decoding="async"><span>${esc(label)}</span></a>`).join('')}</div>
            <a class="mn-all" href="/shop">View all Women</a>
            <h3>Featured</h3>
            <a href="/shop?sort=newest">New Arrivals</a>
            <a href="/shop?sale=1">Sale</a>
            <a href="/fitting-room">3D Fitting Room</a>
            ${navCats.length ? `<h3>Categories</h3>${navCats.map((c) => `<a href="${catUrl(c.slug)}">${esc(c.name)}</a>`).join('')}` : ''}
          </div>
        </div>
        <a class="mn-row mn-sale" href="/shop?sale=1">Sale</a>
        <a class="mn-row" href="/gift-packs">Gift Packs</a>
        <a class="mn-row" href="/fitting-room">3D Fitting Room</a>
        <a class="mn-row mn-plain" href="/wishlist">Wishlist</a>
        <a class="mn-row mn-plain" href="/compare">Compare</a>
        <a class="mn-row mn-plain" href="/contact">Contact Us</a>
      </nav>
      <div class="mn-foot">
        <a class="icon-btn" href="/account" data-open="account" aria-label="My account" title="My account">${icon('user')}</a>
        <p>© ${new Date().getFullYear()} ${esc(cfg.storeName)}. Powered by <a href="https://aditha.me/" target="_blank" rel="noopener">aditha.me</a></p>
      </div>
    </aside>
    <aside class="drawer right" id="cart-drawer" aria-label="Shopping bag">
      <div class="drawer-head"><h2>Your bag</h2><button class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>
      <div class="drawer-body" id="mini-cart"></div>
      <div class="drawer-foot" id="mini-cart-foot"></div>
    </aside>
    <aside class="drawer right account-drawer" id="account-drawer" aria-label="Sign in">
      <div class="ac-head"><h2 id="ac-title">Sign in</h2><button class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>
      <div class="ac-body">${authForms('d')}</div>
    </aside>
    <nav class="tabbar" aria-label="Quick links">
      <a href="/" class="${tabOn("/")}">${icon('home')}<span>Home</span></a>
      <a href="/shop" data-open="search">${icon('search')}<span>Search</span></a>
      <a href="/shop" class="${tabOn("/shop")}">${icon('grid')}<span>Collection</span></a>
      <a href="/account" data-open="account" class="${tabOn("/account")}">${icon('account')}<span>Account</span></a>
      <a href="/cart" data-open="cart" class="${tabOn("/cart")}"><i>${icon('bag')}<b class="cart-count" data-cart-count hidden>0</b></i><span>Cart</span></a>
    </nav>
    <div class="search-panel" id="search-panel" role="dialog" aria-label="Search">
      <form action="/shop" role="search"><input name="q" type="search" placeholder="Search dresses, tops, skirts…" aria-label="Search products" maxlength="80"><button class="btn" type="submit">Search</button><button type="button" class="icon-btn" data-close aria-label="Close">${icon('close')}</button></form>
    </div>`;
  }

  const footer = $('#site-footer');
  if (footer) {
    const socials = ['facebook', 'instagram', 'tiktok'].filter((k) => cfg[k]).map((k) => `<a href="${esc(cfg[k])}" target="_blank" rel="noopener noreferrer" aria-label="${k}">${SOCIAL[k]}</a>`).join('');
    footer.outerHTML = `
    <footer class="site-footer">
      <a href="/" class="footer-wordmark" aria-label="${esc(cfg.storeName || 'Tuutoo Clothing')} home"><img src="/img/footer-wordmark.webp" alt="${esc(cfg.storeName || 'Tuutoo Clothing')}" width="1503" height="375" loading="lazy" decoding="async"></a>
      <div class="wrap footer-grid">
        <div>
          <h4>Follow us</h4>
          <p class="footer-tagline">${esc(cfg.tagline || '')}</p>
          <p class="footer-about">Ready-to-wear and made-to-measure pieces, tailored in Sri Lanka. Try our 3D fitting room to order in your exact size.</p>
          <div class="socials">${socials}</div>
        </div>
        <div><h4>Shop</h4><ul>
          <li><a href="/shop">Shop all</a></li>
          <li><a href="/shop?sort=newest">New arrivals</a></li>
          <li><a href="/shop?sale=1">Sale</a></li>
          <li><a href="/gift-packs">Gift packs</a></li>
          <li><a href="/fitting-room">3D fitting room</a></li>
          <li><a href="/size-guide">Size guide</a></li>
        </ul></div>
        <div><h4>Help</h4><ul>
          <li><a href="/contact">Contact us</a></li>
          <li><a href="/shipping-returns">Delivery &amp; exchanges</a></li>
          <li><a href="/privacy-policy">Privacy policy</a></li>
          <li><a href="/terms">Terms &amp; conditions</a></li>
          <li><a href="/refund-policy">Refund policy</a></li>
        </ul></div>
      </div>
      <div class="wrap footer-bottom"><span>© ${new Date().getFullYear()} ${esc(cfg.storeName)}. Powered by <a class="footer-credit" href="https://aditha.me/" target="_blank" rel="noopener">aditha.me</a></span><span>Prices in Sri Lankan Rupees (LKR)</span></div>
    </footer>
    ${cfg.whatsapp && !cfg.chat ? `<a class="wa-float" href="https://wa.me/${esc(cfg.whatsapp)}" target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp">${SOCIAL.whatsapp}</a>` : ''}`;
  }

  // Custom announcement colours (Admin → Settings). Set through the CSSOM, which the CSP allows.
  const ann = $('.announce-custom');
  if (ann && /^#[0-9a-f]{6}$/i.test(cfg.announcementBg || '') && /^#[0-9a-f]{6}$/i.test(cfg.announcementText || '')) {
    ann.style.setProperty('--ann-bg', cfg.announcementBg); ann.style.setProperty('--ann-fg', cfg.announcementText);
  }
  wireDrawers();
  renderCartCount();
  // Seasonal snow (Admin → Settings → Snow): the script only loads on snow days.
  if (cfg.snow?.on) import('./snow.js').then((m) => {
    m.startSnow(cfg.snow);
    // Santa hat on the header logo, on the same days (Admin -> Settings -> Snow).
    // It sits on the last O of the TUUTOO lettering.
    const word = $('.site-header .logo-text'), t = word?.firstChild;
    if (cfg.snow.hat && m.inSeason(cfg.snow) && t?.nodeType === 3 && t.data.trim() && !$('.logo-hat', word)) {
      const txt = t.data.replace(/\s+$/, ''), last = document.createElement('span');
      last.className = 'logo-last'; last.textContent = txt.slice(-1);
      last.insertAdjacentHTML('beforeend', '<img class="logo-hat" src="/img/santa-hat.svg" alt="" width="120" height="96" aria-hidden="true">');
      t.data = txt.slice(0, -1); t.after(last);
    }
  }).catch(() => {});
  // The full-screen "Happy New Year" welcome pop-up (newyear.js) is switched off at the owner's request;
  // the hero fireworks and the header video below still run on the New Year days.
  const nyPreview = new URLSearchParams(location.search).get('newyear') === 'preview';
  // New Year fireworks in the home hero (same days as the welcome), or ?fireworks=preview to see them any day.
  const fxPreview = new URLSearchParams(location.search).get('fireworks') === 'preview';
  if (cfg.newYear?.on || nyPreview || fxPreview) import('./ny-fireworks.js').then((m) => {
    if (m.shouldShow(cfg.newYear, { preview: fxPreview || nyPreview })) m.startFireworks();
  }).catch(() => {});
  // New Year header video (the model pulling the "Happy New Year" sign), same days, home page; ?headervideo=preview to see it.
  const hvPreview = fxPreview || new URLSearchParams(location.search).get('headervideo') === 'preview';
  if (cfg.newYear?.on || hvPreview) import('./ny-header.js').then((m) => {
    if (m.shouldShow(cfg.newYear, { preview: hvPreview })) m.startHeaderVideo();
  }).catch(() => {});
  // Shopping assistant chat (Admin → Settings → Shopping assistant chat; needs the AI key on the server).
  if (cfg.chat) import('./chat.js').then((m) => m.startChat(cfg)).catch(() => {});
  return cfg;
}

function wireDrawers() {
  const overlay = $('[data-overlay]');
  const panels = { menu: $('#menu-drawer'), cart: $('#cart-drawer'), search: $('#search-panel'), account: $('#account-drawer') };
  const closeAll = () => { Object.values(panels).forEach((p) => p?.classList.remove('open')); overlay?.classList.remove('open'); document.body.style.overflow = ''; };
  const open = (name) => {
    closeAll();
    panels[name]?.classList.add('open'); overlay?.classList.add('open');
    if (name !== 'search') document.body.style.overflow = 'hidden';
    if (name === 'search') setTimeout(() => $('#search-panel input')?.focus(), 50);
    if (name === 'cart') {
      renderMiniCart().then(() => staggerIn($('#cart-drawer')));
      refreshCart();
    }
  };
  for (const b of $$('[data-open]')) b.addEventListener('click', (e) => {
    if (b.dataset.open === 'cart' && location.pathname.startsWith('/cart')) return;
    if (b.dataset.open === 'cart' && location.pathname.startsWith('/checkout')) return;
    if (b.dataset.open === 'account' && (location.pathname.startsWith('/account') || accountState.customer)) return;
    e.preventDefault(); open(b.dataset.open);
  });
  for (const b of $$('[data-close]')) b.addEventListener('click', closeAll);
  // Phone menu: "Women" opens and closes its section in place (accordion).
  for (const t of $$('.mn-toggle')) t.addEventListener('click', () => {
    const sub = document.getElementById(t.getAttribute('aria-controls'));
    const on = t.getAttribute('aria-expanded') !== 'true';
    t.setAttribute('aria-expanded', String(on)); sub.hidden = !on;
  });
  overlay?.addEventListener('click', closeAll);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });
  document.addEventListener('cart:open', () => open('cart'));
  wireAuthForms($('#account-drawer'), () => { if (/^\/(checkout|cart)/.test(location.pathname)) location.reload(); else location.href = '/account'; });
  document.addEventListener('cart:change', () => { if (panels.cart?.classList.contains('open')) renderMiniCart(); });

  // Women mega menu: opens on hover (mouse) and closes when the pointer leaves the button + panel;
  // click/Enter still toggles it for touch screens and keyboards. Also closes on outside click, Escape, or another panel opening.
  const megaBtn = $('#mega-btn'), mega = $('#mega-women');
  if (megaBtn && mega) {
    let hoverTimer;
    const setMega = (on) => { clearTimeout(hoverTimer); mega.classList.toggle('open', on); megaBtn.setAttribute('aria-expanded', String(on)); };
    const canHover = matchMedia('(hover: hover) and (pointer: fine)');
    for (const el of [megaBtn.parentElement, mega]) {
      // Short delays: ignore a pointer just passing over the nav, and let it travel from the button down into the panel.
      el.addEventListener('mouseenter', () => { if (!canHover.matches) return; clearTimeout(hoverTimer); hoverTimer = setTimeout(() => setMega(true), 80); });
      el.addEventListener('mouseleave', () => { if (!canHover.matches) return; clearTimeout(hoverTimer); hoverTimer = setTimeout(() => setMega(false), 200); });
    }
    megaBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      // With a mouse the panel is already open from hovering, so a click keeps it open; keyboard (detail 0) and touch toggle.
      if (canHover.matches && e.detail > 0) setMega(true); else setMega(!mega.classList.contains('open'));
    });
    document.addEventListener('click', (e) => { if (mega.classList.contains('open') && !mega.contains(e.target)) setMega(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mega.classList.contains('open')) { setMega(false); megaBtn.focus(); } });
    for (const b of $$('[data-open]')) b.addEventListener('click', () => setMega(false));
  }
}

export async function renderMiniCart() {
  const body = $('#mini-cart'), foot = $('#mini-cart-foot');
  if (!body) return;
  const cfg = await getConfig();
  const items = cart.items();
  if (!items.length) {
    body.innerHTML = `<div class="empty"><p>Your bag is empty.</p><a class="btn outline" href="/shop">Continue shopping</a></div>`;
    foot.innerHTML = '';
    return;
  }
  body.innerHTML = items.map(cartLineHtml).join('');
  wireCartLines(body);
  const sub = cart.subtotal();
  foot.innerHTML = `${shipProgress(sub, cfg)}<div class="totals"><div><span>Subtotal</span><strong>${money(sub)}</strong></div></div>
    <a class="btn block" href="/checkout">Checkout</a><a class="btn outline block" href="/cart">View bag</a>`;
}

export function shipProgress(sub, cfg) {
  const over = (cfg.freeShippingOver || 0) * 100;
  if (!over) return '';
  const left = over - sub;
  const pct = Math.min(100, (sub / over) * 100);
  return `<div class="ship-progress">${left > 0 ? `Add <strong>${money(left)}</strong> more for free delivery` : 'You’ve unlocked <strong>free delivery</strong>'}<div class="bar"><i data-w="${pct}"></i></div></div>`;
}
/** Delivery fee in cents: free over the free-delivery amount, else the district's own fee (Admin → Delivery),
 *  else the standard fee. Same rule as the server (lib/orders.js), which has the final say. */
export function deliveryFee(cfg, sub, district) {
  if (cfg.freeShippingOver && sub >= cfg.freeShippingOver * 100) return 0;
  const own = cfg.districtFees?.[district];
  return Math.round(Number(Number.isFinite(own) ? own : cfg.shippingFee || 0) * 100);
}
/** Lowest and highest delivery fee in cents across the districts (equal when every district pays the same). */
export function deliveryRange(cfg) {
  const fees = (cfg.districts?.length ? cfg.districts : ['']).map((d) => deliveryFee({ ...cfg, freeShippingOver: 0 }, 0, d));
  return { min: Math.min(...fees), max: Math.max(...fees) };
}
export function applyBars(root = document) { for (const i of $$('.bar i[data-w]', root)) i.style.width = i.dataset.w + '%'; }

/** What is inside a gift pack line: "Dress (M) · Top (S, Red) · Greeting card". */
export const packSummary = (i) => (i.picks || []).map((x) => `${esc(x.name)} (${esc(x.size)}${x.color ? ', ' + esc(x.color) : ''})`).concat((i.extras || []).map(esc)).join(' · ');

export const lineImg = (i) => (i.image ? `<img src="${esc(i.image)}" alt="" loading="lazy" decoding="async">` : '<span class="img-ph" aria-hidden="true"></span>');

// Bag lines drift in from the right one after another when the bag opens.
export function staggerIn(root) {
  if (!root || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  [...root.querySelectorAll('.cart-line, .drawer-foot > *')].forEach((el, n) => {
    el.animate([{ opacity: 0, transform: 'translateX(28px)' }, { opacity: 1, transform: 'none' }],
      { duration: 560, delay: 180 + Math.min(n, 8) * 70, easing: 'cubic-bezier(.22,.61,.36,1)', fill: 'backwards' });
  });
}

// A photo that fails to load (e.g. replaced in the admin) becomes the placeholder and the bag is refreshed.
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.closest('.cart-line')) return;
  const ph = document.createElement('span');
  ph.className = 'img-ph'; ph.setAttribute('aria-hidden', 'true');
  img.replaceWith(ph);
  if (!refreshCart.once) { refreshCart.once = true; refreshCart(); }
}, true);

export function cartLineHtml(i) {
  if (i.packId) {
    const href = `/gift-packs/${encodeURIComponent(i.slug)}`;
    return `<div class="cart-line" data-id="${esc(i.id)}">
    <a href="${href}">${lineImg(i)}</a>
    <div>
      <a class="name" href="${href}">${esc(i.name)}</a>
      <div class="meta"><span class="tag tag-gift">Gift pack</span></div>
      <div class="meta pack-in">${packSummary(i)}</div>
      <div class="controls">
        <div class="qty"><button type="button" data-dec aria-label="Decrease">−</button><input type="number" min="1" max="10" value="${i.qty}" aria-label="Quantity"><button type="button" data-inc aria-label="Increase">+</button></div>
        <button class="link-btn" data-remove type="button">Remove</button>
      </div>
    </div>
    <strong>${money(i.price * i.qty)}</strong>
  </div>`;
  }
  const m = i.custom?.measurements;
  return `<div class="cart-line" data-id="${esc(i.id)}">
    <a href="/product/${encodeURIComponent(i.slug)}">${lineImg(i)}</a>
    <div>
      <a class="name" href="/product/${encodeURIComponent(i.slug)}">${esc(i.name)}</a>
      <div class="meta">${i.color ? `Colour: ${esc(i.color)} · ` : ''}${i.fabric ? `Fabric: ${esc(i.fabric.name)} · ` : ''}Size: ${esc(i.size)}${i.fabric ? '<span class="tag">Made to order</span>' : ''}${i.custom ? `<span class="tag">${i.custom.source === '3d-avatar' ? '3D fit' : 'Custom'}</span>` : ''}</div>
      ${m ? `<div class="meta">${Object.entries(m).filter(([k]) => ['bust', 'chest', 'waist', 'hips'].includes(k)).map(([k, v]) => `${k === 'chest' ? 'bust' : k} ${esc(v)}`).join(' · ')} cm</div>` : ''}
      <div class="controls">
        <div class="qty"><button type="button" data-dec aria-label="Decrease">−</button><input type="number" min="1" max="20" value="${i.qty}" aria-label="Quantity"><button type="button" data-inc aria-label="Increase">+</button></div>
        <button class="link-btn" data-remove type="button">Remove</button>
      </div>
    </div>
    <strong>${money(i.price * i.qty)}</strong>
  </div>`;
}

export function wireCartLines(root) {
  for (const line of $$('.cart-line', root)) {
    const id = line.dataset.id, input = $('input', line);
    $('[data-dec]', line).onclick = () => cart.update(id, +input.value - 1);
    $('[data-inc]', line).onclick = () => cart.update(id, +input.value + 1);
    input.onchange = () => cart.update(id, +input.value || 1);
    $('[data-remove]', line).onclick = () => cart.remove(id);
  }
}

/** Refresh cart prices/availability from the server (prices can change). */
export async function refreshCart() {
  const items = cart.items();
  if (!items.length) return items;
  const ids = [...new Set(items.filter((i) => !i.packId).map((i) => i.productId))].join(',');
  const packIds = [...new Set(items.filter((i) => i.packId).map((i) => i.packId))].join(',');
  try {
    const [{ products }, { packs }] = await Promise.all([
      ids ? api(`/products?ids=${ids}&limit=48`) : { products: [] },
      packIds ? api(`/gift-packs?ids=${packIds}`) : { packs: [] },
    ]);
    const byId = new Map(products.map((p) => [p.id, p]));
    const packById = new Map(packs.map((p) => [p.id, p]));
    const next = items.filter((i) => (i.packId ? packById.has(i.packId) : byId.has(i.productId))).map((i) => {
      if (i.packId) { const k = packById.get(i.packId); return { ...i, price: k.price, name: k.name, slug: k.slug, image: k.cover?.thumb || i.image }; }
      const p = byId.get(i.productId);
      const im = (i.color && p.images.find((x) => x.color === i.color)) || p.images[0];
      return { ...i, price: p.price, name: p.name, slug: p.slug, image: im?.thumb || i.image };
    });
    if (JSON.stringify(next) !== JSON.stringify(items)) cart.save(next);
    return next;
  } catch { return items; }
}

document.addEventListener('click', (e) => {
  const w = e.target.closest('[data-wish]');
  if (w) { e.preventDefault(); const on = wishlist.toggle(+w.dataset.wish); w.setAttribute('aria-pressed', String(on)); toast(on ? 'Added to wishlist' : 'Removed from wishlist'); return; }
  const c = e.target.closest('[data-compare]');
  if (c) { e.preventDefault(); const on = compare.toggle(+c.dataset.compare); c.classList.toggle('compare-on', on); toast(on ? 'Added to compare (max 4)' : 'Removed from compare'); }
});

export const ready = renderLayout();
