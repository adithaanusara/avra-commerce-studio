import { ready, api, $, $$, esc, productCard, skeletonCards } from './common.js';
import { initLookbook } from './lookbook.js';

$('#new-grid').innerHTML = skeletonCards(8);


/* ---------- Hero video: starts immediately, before settings load ---------- */
const video = $('#hero-video');
let observer;
if (video) {
  // Header floats over the hero video (desktop CSS); it turns solid once the page scrolls.
  document.body.classList.add('hero-overlay');
  // Upright phones get the vertical (9:16) cut. The still shown before the video starts is a CSS
  // background (per screen shape), so a phone never downloads the wide desktop poster.
  // The browser picks a <source> once, while parsing. On a phone refresh that can happen before the
  // viewport is settled, so the wide desktop cut gets chosen. Work out the right file ourselves and
  // reload whenever what is playing is not it (first load, refresh, turning the phone, resizing).
  const sources = [...video.querySelectorAll('source')];
  const wanted = () => {
    const s = sources.find((el) => (!el.media || matchMedia(el.media).matches) && video.canPlayType(el.type) !== '');
    return s ? new URL(s.getAttribute('src'), location.href).href : '';
  };
  let fixing = false, lastWant = '', tries = 0;
  const fixSource = () => {
    const want = wanted();
    if (!want || !video.currentSrc || video.currentSrc === want || fixing) return;
    if (want !== lastWant) { lastWant = want; tries = 0; }
    if (++tries > 2) return; // never loop if the browser insists on another file
    fixing = true;
    const wasPlaying = !video.paused || video.autoplay; video.classList.remove('ready'); video.load();
    if (wasPlaying) tryPlay();
    fixing = false;
  };
  video.addEventListener('loadstart', fixSource);
  for (const q of new Set(sources.map((el) => el.media).filter(Boolean))) matchMedia(q).addEventListener('change', fixSource);
  addEventListener('pageshow', fixSource);
  queueMicrotask(fixSource); // loadstart may have fired before this script ran
  const onScroll = () => document.body.classList.toggle('scrolled', scrollY > 8);
  onScroll(); addEventListener('scroll', onScroll, { passive: true });
  const sound = $('#hero-sound');
  const saveData = navigator.connection?.saveData;
  let userPaused = false;
  const tryPlay = () => video.play().catch(() => {
    // Browsers only autoplay muted video; fall back to muted if sound was blocked.
    if (!video.muted) { video.muted = true; syncSound(); return video.play().catch(() => {}); }
  });
  const syncSound = () => { const on = !video.muted; sound.setAttribute('aria-pressed', String(on)); sound.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on'); sound.classList.toggle('on', on); };
  sound.addEventListener('click', () => { video.muted = !video.muted; if (!video.muted && video.volume < 0.2) video.volume = 0.8; syncSound(); if (video.paused) { userPaused = false; tryPlay(); } });
  syncSound();
  if (saveData) {
    // Data Saver: show the poster only; tapping the sound button starts playback.
    video.removeAttribute('autoplay'); video.preload = 'none'; video.pause(); userPaused = true;
  }
  // Fade the video in once real frames are ready (poster shows instantly underneath).
  const shown = () => video.classList.add('ready');
  if (video.readyState >= 3) shown(); video.addEventListener('playing', shown);
  // Pause while scrolled out of view or in a background tab to save battery/CPU.
  // Fit the whole hero on screen: cap its height to the space below the header.
  const heroEl = $('#hero');
  const fit = () => {
    document.documentElement.style.setProperty('--hero-top', `${Math.ceil(heroEl.getBoundingClientRect().top + scrollY)}px`);
    heroEl.classList.toggle('boxed', video.getBoundingClientRect().width < heroEl.clientWidth - 2);
  };
  fit(); addEventListener('resize', fit, { passive: true }); new ResizeObserver(fit).observe($('#site-header'));
  observer = new IntersectionObserver(([e]) => { if (userPaused) return; if (e.isIntersecting) tryPlay(); else video.pause(); }, { threshold: 0.15 });
  observer.observe(video);
  document.addEventListener('visibilitychange', () => { if (userPaused) return; if (document.hidden) video.pause(); else tryPlay(); });
}

const cfg = await ready;

if (cfg.heroMode === 'images') {
  // Image slides chosen in admin: drop the video so it stops downloading.
  observer?.disconnect();
  document.body.classList.remove('hero-overlay');
  if (video) { video.pause(); video.removeAttribute('src'); video.querySelectorAll('source').forEach((s) => s.remove()); video.load(); }
  const hero = $('#hero');
  hero.className = 'hero';
  hero.innerHTML = $('#hero-default-tpl').innerHTML;
}

// Hero slides from admin settings
if (cfg.heroMode === 'images' && Array.isArray(cfg.hero) && cfg.hero.length) {
  const hero = $('#hero');
  hero.innerHTML = cfg.hero.map((s, i) => `
    <div class="hero-slide ${i === 0 ? 'active' : ''}">
      <img src="${esc(s.src)}" alt="${esc(s.title || '')}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}>
      <div class="hero-copy">
        ${s.title ? `<h1>${esc(s.title)}</h1>` : ''}${s.subtitle ? `<p>${esc(s.subtitle)}</p>` : ''}
        <a class="btn light" href="${esc(s.link || '/shop.html')}">Shop now</a>
      </div>
    </div>`).join('') + (cfg.hero.length > 1 ? `<div class="hero-dots">${cfg.hero.map((_, i) => `<button aria-label="Slide ${i + 1}" class="${i ? '' : 'active'}"></button>`).join('')}</div>` : '');
  const slides = $$('.hero-slide', hero), dots = $$('.hero-dots button', hero);
  let cur = 0, timer;
  const go = (n) => { slides[cur].classList.remove('active'); dots[cur]?.classList.remove('active'); cur = (n + slides.length) % slides.length; slides[cur].classList.add('active'); dots[cur]?.classList.add('active'); };
  const play = () => { clearInterval(timer); if (slides.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setInterval(() => go(cur + 1), 6000); };
  dots.forEach((d, i) => d.addEventListener('click', () => { go(i); play(); }));
  play();
}

// Full-width banner (set in Admin → Settings). The whole image is shown — no cropping.
const banner = cfg.banner;
if (banner?.src) {
  const img = `<picture>${banner.mobileSrc ? `<source media="(max-width: 700px)" srcset="${esc(banner.mobileSrc)}" width="${+banner.mobileWidth || ''}" height="${+banner.mobileHeight || ''}">` : ''}<img src="${esc(banner.src)}" alt="${esc(banner.alt || '')}" width="${+banner.width || ''}" height="${+banner.height || ''}" loading="lazy" decoding="async"></picture>`;
  const box = $('#promo-banner');
  box.innerHTML = banner.link ? `<a href="${esc(banner.link)}">${img}</a>` : img;
  box.hidden = false;
  // Scroll zoom-out: the banner starts slightly zoomed in and settles to full size as it reaches the middle of the screen.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    box.classList.add('zoom');
    const img = box.querySelector('img');
    let cur = 1.18, target = 1.18, raf = 0, visible = false;
    const measure = () => {
      const r = box.getBoundingClientRect(), vh = innerHeight;
      const p = Math.min(1, Math.max(0, (vh - r.top) / (vh / 2 + r.height / 2)));
      target = 1.18 - 0.18 * (1 - (1 - p) ** 2);
    };
    const tick = () => {
      cur += (target - cur) * 0.12;
      if (Math.abs(target - cur) < 0.0005) cur = target;
      img.style.setProperty('--bz', cur.toFixed(4));
      raf = cur !== target ? requestAnimationFrame(tick) : 0;
    };
    const onScroll = () => { if (!visible) return; measure(); if (!raf) raf = requestAnimationFrame(tick); };
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; onScroll(); }, { rootMargin: '100px 0px' }).observe(box);
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll, { passive: true });
  }
}
if (cfg.freeShippingOver) $('#usp-ship').textContent = `Free delivery over Rs. ${Number(cfg.freeShippingOver).toLocaleString('en-US')}`;
if (cfg.exchangeDays) $('#usp-exchange').textContent = `Exchange within ${cfg.exchangeDays} days`;

// Sale Edit countdown (set in Admin → Settings). Hidden once the time is up.
{
  const box = $('#lk-countdown'), end = Date.parse(cfg.saleEndsAt || '');
  if (box && end > Date.now()) {
    const el = Object.fromEntries(['d', 'h', 'm', 's'].map((k) => [k, box.querySelector(`[data-cd="${k}"]`)]));
    const two = (x) => String(x).padStart(2, '0');
    let timer = 0;
    const tick = () => {
      const ms = end - Date.now();
      if (ms <= 0) { clearInterval(timer); box.hidden = true; return; }
      const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
      el.d.textContent = two(d); el.h.textContent = two(h); el.m.textContent = two(m); el.s.textContent = two(s);
      box.setAttribute('aria-label', `Sale ends in ${d} days ${h} hours ${m} minutes`);
    };
    tick(); box.hidden = false;
    timer = setInterval(tick, 1000);
  }
}
initLookbook();
const latest = await api('/home/new').catch(() => ({ products: [] }));
$('#new-grid').innerHTML = latest.products.length ? latest.products.map((p) => productCard(p, cfg)).join('') : '<p class="empty">New styles are coming soon.</p>';

// Shop by category: a tile without its photo in /img/categories/ shows a photo from that category instead.
$$('#cat-grid .cat-tile').forEach((tile) => {
  const img = $('img', tile);
  const fallback = async () => {
    img.onerror = null;
    const r = await api(`/products?category=${encodeURIComponent(tile.dataset.cat)}&limit=1`).catch(() => null);
    const any = r?.products?.[0] || (await api('/products?limit=1').catch(() => null))?.products?.[0];
    if (any?.images?.[0]?.src) img.src = any.images[0].src; else tile.classList.add('no-img');
  };
  if (img.complete && !img.naturalWidth) fallback(); else img.onerror = fallback;
});

// Best sellers: one row that scrolls sideways (arrows on desktop, swipe on phones).
api('/home/best').then(({ products }) => {
  if (!products?.length) return;
  const sec = $('#best-section'), row = $('#best-grid');
  row.innerHTML = products.map((p) => productCard(p, cfg)).join('');
  sec.hidden = false;
  const btns = $$('[data-row-step]', sec);
  const sync = () => {
    const max = row.scrollWidth - row.clientWidth - 2;
    btns[0].disabled = row.scrollLeft <= 2; btns[1].disabled = row.scrollLeft >= max;
    sec.classList.toggle('no-scroll', max <= 0);
  };
  btns.forEach((b) => b.addEventListener('click', () => row.scrollBy({ left: +b.dataset.rowStep * row.clientWidth * 0.9, behavior: 'smooth' })));
  row.addEventListener('scroll', sync, { passive: true });
  addEventListener('resize', sync, { passive: true });
  sync();
}).catch(() => {});
