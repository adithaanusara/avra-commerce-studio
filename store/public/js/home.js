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
const slidesCfg = cfg.heroMode === 'images' && Array.isArray(cfg.hero) ? cfg.hero.filter((s) => s?.desktop?.src) : [];

if (slidesCfg.length) {
  // The owner's own slides (Admin → Homepage hero). The server already left the built-in video out;
  // if this page came with it anyway (cached copy), stop it so it stops downloading.
  observer?.disconnect();
  if (video) { video.pause(); video.removeAttribute('src'); video.querySelectorAll('source').forEach((s) => s.remove()); video.load(); }
  customHero(slidesCfg);
} else if (cfg.heroMode === 'images' || !video) {
  // Slides chosen but none added (or the video was left out by the server): the default design.
  observer?.disconnect();
  if (video) { video.pause(); video.removeAttribute('src'); video.querySelectorAll('source').forEach((s) => s.remove()); video.load(); }
  document.body.classList.remove('hero-overlay');
  const hero = $('#hero');
  hero.className = 'hero';
  hero.innerHTML = $('#hero-default-tpl').innerHTML;
}

function customHero(slides) {
  const hero = $('#hero');
  const n = slides.length;
  // Upright phones get the full-screen layout and the phone versions only when every slide has one;
  // otherwise every slide shows its wide version in a 16:9 frame (nothing important gets cropped).
  const tall = slides.every((s) => s.mobile);
  const PHONE = matchMedia('(max-width: 900px) and (orientation: portrait)');
  const SMALL = matchMedia('(max-width: 900px)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = !!navigator.connection?.saveData;
  const phoneCut = () => tall && PHONE.matches;
  hero.className = `hero hero-video hero-custom${tall ? ' tall' : ''}`;
  hero.setAttribute('aria-roledescription', 'carousel');
  hero.setAttribute('aria-label', 'Featured');
  // The header floats over the slides (computers, and phones when every slide has a phone version).
  const overlay = () => document.body.classList.toggle('hero-overlay', tall || !SMALL.matches);
  overlay(); SMALL.addEventListener('change', overlay);

  const media = (s, i) => {
    const d = s.desktop, m = s.mobile;
    if (s.type === 'video') return `<video muted playsinline disablepictureinpicture preload="none" ${n === 1 ? 'loop' : ''} aria-hidden="true"></video>`;
    return `<picture>${tall && m ? `<source media="(max-width: 900px) and (orientation: portrait)" srcset="${esc(m.src)}">` : ''}<img src="${esc(d.src)}" alt="${esc(s.alt || s.title || '')}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async"></picture>`;
  };
  const copy = (s) => {
    if (!s.title && !s.subtitle) return s.link ? `<a class="hero-hit" href="${esc(s.link)}" aria-label="${esc(s.alt || 'Shop now')}"></a>` : '';
    return `<div class="hero-copy">${s.title ? `<h2>${esc(s.title)}</h2>` : ''}${s.subtitle ? `<p>${esc(s.subtitle)}</p>` : ''}<a class="btn light" href="${esc(s.link || '/shop')}">Shop now</a></div>`;
  };
  hero.innerHTML = slides.map((s, i) => `<div class="hero-slide${i ? '' : ' active'}${s.title || s.subtitle ? ' has-copy' : ''}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${n}"${i ? ' aria-hidden="true" inert' : ''}>${media(s, i)}${copy(s)}</div>`).join('')
    + (n > 1 ? `<div class="hero-dots">${slides.map((_, i) => `<button type="button" aria-label="Show slide ${i + 1}"${i ? '' : ' aria-current="true"'}></button>`).join('')}</div>` : '')
    + `<div class="hero-controls">
        <button class="hero-ctrl" id="hero-play" type="button" aria-label="Pause"${n > 1 || slides.some((s) => s.type === 'video') ? '' : ' hidden'}><svg viewBox="0 0 24 24" aria-hidden="true"><path class="i-pause" d="M9 6v12M15 6v12"/><path class="i-play" d="M8 5v14l11-7Z"/></svg></button>
        <button class="hero-ctrl" id="hero-sound" type="button" aria-label="Turn sound on" aria-pressed="false" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path class="spk" d="M4 9h4l5-4v14l-5-4H4Z"/><path class="i-off" d="m16 9 5 6M21 9l-5 6"/><path class="i-on" d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg></button>
      </div>`;

  const els = $$('.hero-slide', hero), dots = $$('.hero-dots button', hero);
  const playBtn = $('#hero-play'), soundBtn = $('#hero-sound');
  const vid = (i) => els[i].querySelector('video');
  // Each video gets the right file for the screen; a still from it shows until it plays.
  const probe = document.createElement('video');
  const best = (m) => (Array.isArray(m.alts) ? m.alts : []).find((a) => probe.canPlayType(a.type) === 'probably')?.src || m.src; // AV1/VP9 when the browser can, else the MP4
  const srcFor = (s) => { const m = phoneCut() && s.mobile ? s.mobile : s.desktop; return { src: best(m), poster: m.poster || s.desktop.poster || '' }; };
  const load = (i) => {
    const v = vid(i); if (!v) return;
    const { src, poster } = srcFor(slides[i]);
    if (poster && v.getAttribute('poster') !== poster) v.poster = poster;
    if (v.dataset.src !== src) { v.dataset.src = src; v.src = src; }
  };
  slides.forEach((s, i) => { if (s.type === 'video') { const v = vid(i); const { poster } = srcFor(s); if (poster) v.poster = poster; } });

  let cur = 0, timer = 0, paused = reduce || saveData, muted = true, inView = true;
  const syncButtons = () => {
    playBtn.classList.toggle('paused', paused);
    playBtn.setAttribute('aria-label', paused ? 'Play' : 'Pause');
    const isVid = slides[cur].type === 'video';
    soundBtn.hidden = !isVid;
    soundBtn.classList.toggle('on', !muted);
    soundBtn.setAttribute('aria-pressed', String(!muted));
    soundBtn.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off');
  };
  const run = () => {
    clearTimeout(timer);
    const v = vid(cur);
    els.forEach((_, i) => { if (i !== cur) vid(i)?.pause(); });
    if (paused || !inView || document.hidden) { v?.pause(); return; }
    if (v) {
      load(cur); v.muted = muted;
      v.play().catch(() => { if (!v.muted) { muted = true; v.muted = true; syncButtons(); v.play().catch(() => {}); } });
      // Safety net: a video that never plays (blocked, broken file) still moves on.
      if (n > 1) timer = setTimeout(() => { if (v.paused || v.readyState < 2) go(cur + 1); }, 10000);
    } else if (n > 1) timer = setTimeout(() => go(cur + 1), 6000);
    // Warm up the next slide's video so it starts at once.
    const nx = (cur + 1) % n; if (n > 1 && vid(nx)) { load(nx); vid(nx).preload = 'auto'; }
  };
  const go = (i) => {
    const next = (i + n) % n;
    if (next === cur) return run();
    els[cur].classList.remove('active'); els[cur].setAttribute('aria-hidden', 'true'); els[cur].inert = true; dots[cur]?.removeAttribute('aria-current');
    const old = vid(cur); if (old) { old.pause(); }
    cur = next;
    els[cur].classList.add('active'); els[cur].removeAttribute('aria-hidden'); els[cur].inert = false; dots[cur]?.setAttribute('aria-current', 'true');
    const v = vid(cur); if (v) { load(cur); try { v.currentTime = 0; } catch {} }
    syncButtons(); run();
  };
  els.forEach((el, i) => vid(i)?.addEventListener('ended', () => { if (i === cur && n > 1) go(cur + 1); }));
  dots.forEach((d, i) => d.addEventListener('click', () => go(i)));
  playBtn.addEventListener('click', () => { paused = !paused; syncButtons(); run(); });
  soundBtn.addEventListener('click', () => { muted = !muted; const v = vid(cur); if (v) { v.muted = muted; if (!muted && v.volume < 0.2) v.volume = 0.8; } if (paused && !muted) paused = false; syncButtons(); run(); });
  // Swipe between slides on touch screens.
  let sx = 0, sy = 0;
  hero.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  hero.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (n > 1 && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) go(cur + (dx < 0 ? 1 : -1));
  }, { passive: true });
  // Phone turned or window resized: swap to the right video file.
  PHONE.addEventListener('change', () => { els.forEach((_, i) => { const v = vid(i); if (v?.dataset.src) { delete v.dataset.src; if (i === cur || v.preload === 'auto') load(i); } }); run(); });
  // Only play while on screen and the tab is visible.
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; run(); }, { threshold: 0.15 }).observe(hero);
  document.addEventListener('visibilitychange', run);
  // Height: fill the screen below the header (same as the built-in video).
  const fit = () => document.documentElement.style.setProperty('--hero-top', `${Math.ceil(hero.getBoundingClientRect().top + scrollY)}px`);
  fit(); addEventListener('resize', fit, { passive: true });
  if (!video) { const onScroll = () => document.body.classList.toggle('scrolled', scrollY > 8); onScroll(); addEventListener('scroll', onScroll, { passive: true }); }
  if (vid(0)) { load(0); vid(0).preload = 'auto'; }
  syncButtons(); run();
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
$$('.cat-grid .cat-tile').forEach((tile) => {
  const img = $('img', tile);
  // A photo uploaded in Admin > Categories replaces the built-in one.
  const own = cfg.catImages?.[tile.dataset.cat];
  if (typeof own === 'string' && own.startsWith('/uploads/')) img.src = own;
  const fallback = async () => {
    img.onerror = null;
    if ('pack' in tile.dataset) {   // Gift Packs tile: the first gift pack's cover
      const cover = (await api('/gift-packs').catch(() => null))?.packs?.[0]?.cover?.src;
      if (cover) { img.src = cover; return; }
    }
    const r = await api(`/products?category=${encodeURIComponent(tile.dataset.cat)}&limit=1`).catch(() => null);
    const any = r?.products?.[0] || (await api('/products?limit=1').catch(() => null))?.products?.[0];
    if (any?.images?.[0]?.src) img.src = any.images[0].src; else tile.classList.add('no-img');
  };
  if (img.complete && !img.naturalWidth) fallback(); else img.onerror = fallback;
});

// Best sellers: one fixed row of 4 on desktop (no sideways scrolling — "View all" opens the rest);
// phones swipe the row.
api('/home/best').then(({ products }) => {
  if (!products?.length) return;
  $('#best-grid').innerHTML = products.map((p) => productCard(p, cfg)).join('');
  $('#best-section').hidden = false;
}).catch(() => {});
