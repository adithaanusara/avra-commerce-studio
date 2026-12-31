// New Year header video: the model walks along the white header pulling a "HAPPY NEW YEAR 2027" sign.
// It plays behind the logo and menu (which stay on top and clickable), muted and looping, on the
// home page on the New Year days (Admin → Settings → New Year). The header stays white while it plays
// so the video's white background blends in. Skipped for "reduce motion" and on data-saver.
// Add ?headervideo=preview (or ?fireworks=preview) to the home page to see it on other days.
import { inSeason } from './snow.js';

export function shouldShow(cfg, { preview = false } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return false;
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
  // takes bandwidth from the hero; the white header shows meanwhile.
  let started = false;
  const begin = () => {
    if (started) return; started = true;
    v.innerHTML = '<source src="/media/ny-header-av1.webm" type="video/webm; codecs=av01.0.05M.08"><source src="/media/ny-header.mp4" type="video/mp4">';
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
