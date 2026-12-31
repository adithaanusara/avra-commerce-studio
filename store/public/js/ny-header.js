// New Year header video: the model walks along the header pulling a "HAPPY NEW YEAR 2027" sign.
// It plays behind the logo and menu (which stay on top and clickable), muted and looping, on the
// home page on the New Year days (Admin → Settings → New Year). Its background is transparent, so over
// the home hero she walks on top of the hero video. Skipped for "reduce motion" and on data-saver.
// Add ?headervideo=preview (or ?fireworks=preview) to the home page to see it on other days.
import { inSeason } from './snow.js';

// Transparent-background video: Safari / iPhone / iPad play HEVC with alpha; Chrome, Edge and Firefox
// play VP9 with alpha. A browser that can do neither gets nothing (never a white box over the hero).
const UA = navigator.userAgent;
const APPLE = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1)
  || (/Safari\//.test(UA) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR/.test(UA));
const probe = document.createElement('video');
const SRC = APPLE
  ? (probe.canPlayType('video/mp4; codecs="hvc1"') ? '/media/ny-header-alpha.mp4?v=2' : '')
  : (probe.canPlayType('video/webm; codecs="vp9"') ? '/media/ny-header-alpha.webm?v=2' : '');

export function shouldShow(cfg, { preview = false } = {}) {
  if (!SRC || matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return false;
  return preview || (inSeason(cfg) && /^\/(index\.html)?$/.test(location.pathname));
}

export function startHeaderVideo() {
  const header = document.querySelector('.site-header');
  if (!header || header.querySelector('.ny-hv')) return;
  const v = document.createElement('video');
  v.className = 'ny-hv';
  v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.autoplay = true;
  v.preload = 'auto';
  v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true'); v.setAttribute('tabindex', '-1');
  v.disablePictureInPicture = true;
  header.prepend(v);
  document.body.classList.add('ny-hv-on');
  const play = () => v.play().catch(() => {});
  // Fetch it only after the page (and the hero video, when there is one) has loaded, so it never
  // takes bandwidth from the hero.
  let started = false;
  const begin = () => {
    if (started) return; started = true;
    v.src = SRC;
    v.load(); play();
  };
  const afterHero = () => {
    const hero = document.querySelector('.hero video');
    if (!hero || hero.readyState >= 3) return setTimeout(begin, 300);
    hero.addEventListener('canplaythrough', begin, { once: true });
    setTimeout(begin, 4000);   // slow line: start anyway
  };
  if (document.readyState === 'complete') afterHero(); else addEventListener('load', afterHero, { once: true });
  // Pause while the header is off screen (it is sticky, so mostly while a drawer covers it) or the tab is hidden.
  document.addEventListener('visibilitychange', () => (document.hidden ? v.pause() : play()));
}
