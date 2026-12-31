// New Year fireworks in the home page hero: pairs of big bursts like real photos (gold brocade
// streaks, white-blue twinkling glitter, a crackling rocket trail, faint smoke). They burst inside the
// hero; the sparks then droop and fall slowly (slow motion), and the glitter and embers keep drifting
// down past the hero, so they are still falling as you scroll down. Runs on the New Year days
// (Admin → Settings → New Year), after the welcome pop-up; only animates while it is on screen;
// skipped for "reduce motion". Add ?fireworks=preview to the home page to see it on other days.
import { inSeason } from './snow.js';

export function shouldShow(cfg, { preview = false } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return preview || (inSeason(cfg) && /^\/(index\.html)?$/.test(location.pathname));   // home page only
}

const rand = (a, b) => a + Math.random() * (b - a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TAU = Math.PI * 2;
// Colours taken from the photos: warm gold brocade, silver-white streaks, cold blue-white glitter.
const PALETTES = {
  gold: { head: [255, 236, 190], tail: [236, 178, 82], deep: [150, 92, 18] },
  silver: { head: [255, 255, 255], tail: [222, 226, 236], deep: [96, 104, 128] },
};
const GLITTER = [[226, 238, 255], [205, 224, 255], [246, 250, 255]];
const GRAV = 16;      // px/s²: low gravity…
const DRAG = 1.5;     // …and strong air drag = the slow, floating fall of the photos
const BURST = 4.2;    // the burst itself opens fast (a much stronger drag on the arms, so they stop quickly)

export async function startFireworks() {
  const hero = document.querySelector('.hero');
  if (!hero || document.getElementById('ny-fx')) return;
  while (document.getElementById('tt-newyear')) await wait(300);   // let the welcome pop-up finish first

  const canvas = document.createElement('canvas');
  canvas.id = 'ny-fx';
  canvas.className = 'ny-fx';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const g = canvas.getContext('2d');

  // The canvas covers the hero plus room below it for the falling sparks.
  let W = 0, HH = 0, H = 0, dpr = 1, R = 150;
  const place = () => {
    const r = hero.getBoundingClientRect();
    W = Math.round(r.width); HH = Math.round(r.height); H = HH + Math.round(innerHeight * 0.9);
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.style.setProperty('top', `${Math.round(r.top + scrollY)}px`);
    canvas.style.setProperty('left', `${Math.round(r.left + scrollX)}px`);
    canvas.style.setProperty('width', `${W}px`);
    canvas.style.setProperty('height', `${H}px`);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    R = Math.max(95, Math.min(230, Math.min(W * 0.2, HH * 0.3)));   // burst radius: fairly big
  };
  place();
  addEventListener('resize', place);
  new ResizeObserver(place).observe(hero);

  const rockets = [], arms = [], dots = [], smoke = [];

  const launch = (x, peak, pal, size) => rockets.push({ x, y: HH * 0.98, peak, vy: 0, trail: [], pal, size });

  // Two bursts at once, one each side, at different heights (the second a moment later).
  const pair = () => {
    const leftGold = Math.random() < 0.5;
    launch(rand(W * 0.12, W * 0.42), rand(HH * 0.2, HH * 0.36), PALETTES[leftGold ? 'gold' : Math.random() < 0.5 ? 'silver' : 'gold'], rand(0.88, 1.05));
    setTimeout(() => launch(rand(W * 0.58, W * 0.88), rand(HH * 0.16, HH * 0.32), PALETTES[leftGold ? (Math.random() < 0.5 ? 'silver' : 'gold') : 'gold'], rand(0.95, 1.12)), rand(350, 900));
  };

  const burst = (x, y, pal, size) => {
    const rr = R * size, n = Math.round(rand(24, 32));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.08, 0.08), v = rr * BURST * rand(0.86, 1.08);
      arms.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, max: rand(3.4, 4.4), pts: [], pal, w: rand(1.4, 2.1), seed: Math.random() * 50 });
    }
    // glitter: little clusters of 2–3 blue-white dots in a wider ring, appearing just after the burst
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * TAU, d = rr * rand(0.75, 1.55), cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d * 0.95;
      const k = Math.random() < 0.55 ? 2 : 3, c = GLITTER[(Math.random() * GLITTER.length) | 0], t = -rand(0.15, 0.5), max = rand(11, 15), vy = rand(8, 18);
      for (let j = 0; j < k; j++) dots.push({ x: cx + rand(-3.5, 3.5), y: cy + rand(-2.5, 2.5), vx: rand(-3, 3), vy, t, max, c, r: rand(0.9, 1.5), ph: Math.random() * TAU, sp: rand(7, 14) });
    }
    dots.push({ x, y, vx: 0, vy: 0, t: 0, max: 0.4, c: pal.head, r: rr * 0.09, flash: true });
    for (let i = 0; i < 3; i++) smoke.push({ x: x + rand(-rr * 0.4, rr * 0.4), y: y + rr * rand(0.5, 1.1), r: rr * rand(0.18, 0.3), t: -rand(0.6, 1.4), max: rand(4, 6) });
  };

  let raf = 0, last = performance.now(), next = 400, clock = 0, visible = true;

  const line = (pts, from, to, col, alpha, width) => {
    g.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha})`; g.lineWidth = width;
    g.beginPath(); g.moveTo(pts[from][0], pts[from][1]); g.lineTo(pts[to][0], pts[to][1]); g.stroke();
  };

  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt * 1000;
    if (clock > next) { pair(); next = clock + rand(4300, 5600); }
    g.clearRect(0, 0, W, H);
    g.lineCap = 'round';
    const drag = Math.exp(-DRAG * dt);

    // faint smoke
    for (let i = smoke.length - 1; i >= 0; i--) {
      const s = smoke[i]; s.t += dt; if (s.t < 0) continue; if (s.t > s.max) { smoke.splice(i, 1); continue; }
      const a = Math.sin((s.t / s.max) * Math.PI) * 0.07, r = s.r * (1 + s.t * 0.25);
      s.y -= 4 * dt;
      const grd = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
      grd.addColorStop(0, `rgba(210,210,215,${a})`); grd.addColorStop(1, 'rgba(210,210,215,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(s.x, s.y, r, 0, TAU); g.fill();
    }

    // rockets: a crackling gold trail that drips sparks
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.vy = -Math.max(260, (r.y - r.peak) * 2.6); r.y = Math.max(r.peak, r.y + r.vy * dt);   // rises, easing off near the top
      r.trail.push([r.x + rand(-0.8, 0.8), r.y]); if (r.trail.length > 26) r.trail.shift();
      for (let j = 1; j < r.trail.length; j++) {
        const a = (j / r.trail.length) * (0.45 + 0.55 * Math.abs(Math.sin(j * 2.3 + clock * 0.03)));
        line(r.trail, j - 1, j, [255, 206, 120], a * 0.85, 1.6);
      }
      if (Math.random() < 0.5) dots.push({ x: r.x + rand(-2, 2), y: r.y + rand(4, 16), vx: rand(-6, 6), vy: rand(6, 20), t: 0, max: rand(0.6, 1.3), c: [255, 214, 140], r: 0.9, ph: Math.random() * TAU, sp: 18 });
      if (r.y <= r.peak) { burst(r.x, r.y, r.pal, r.size); rockets.splice(i, 1); }
    }

    // burst arms: long-exposure streaks (kept ~0.5 s long), brocade-flickering, drooping as they slow
    for (let i = arms.length - 1; i >= 0; i--) {
      const s = arms[i];
      s.t += dt;
      const fade = Math.max(0, 1 - (s.t / s.max) ** 1.6);
      if (fade <= 0) { arms.splice(i, 1); continue; }
      const bd = Math.exp(-(s.t < 0.9 ? BURST : DRAG) * dt);   // fast open, then a slow floating fall
      s.vx *= bd; s.vy = s.vy * bd + GRAV * dt * (0.3 + s.t * 0.35);
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.pts.push([s.x, s.y, s.t]);
      while (s.pts.length > 2 && s.t - s.pts[0][2] > 0.32) s.pts.shift();
      const n = s.pts.length, pal = s.pal;
      for (let j = 1; j < n; j++) {
        const f = j / n, flick = 0.55 + 0.45 * Math.abs(Math.sin(s.seed + j * 1.9 + clock * 0.012));
        const a = f * fade * flick, w = s.w * (0.3 + 0.7 * f);
        line(s.pts, j - 1, j, pal.deep, a * 0.32, w + 1.8);     // soft edge (shows on light video and white page)
        line(s.pts, j - 1, j, f > 0.82 ? pal.head : pal.tail, a, w);
      }
      g.fillStyle = `rgba(${pal.head[0]},${pal.head[1]},${pal.head[2]},${fade})`;
      g.beginPath(); g.arc(s.x, s.y, s.w * 0.85, 0, TAU); g.fill();
      // as it dies it sheds embers that keep falling slowly
      if (s.t > s.max * 0.5 && Math.random() < 0.05) dots.push({ x: s.x, y: s.y, vx: s.vx * 0.3, vy: rand(10, 18), t: 0, max: rand(11, 15), c: pal.tail, r: rand(0.9, 1.3), ph: Math.random() * TAU, sp: rand(5, 9), ember: true });
    }

    // glitter, embers and the core flash
    for (let i = dots.length - 1; i >= 0; i--) {
      const p = dots[i];
      p.t += dt; if (p.t < 0) continue;
      if (p.t > p.max || p.y > H + 4) { dots.splice(i, 1); continue; }
      const fade = p.flash ? 1 - p.t / p.max : 1 - (p.t / p.max) ** 2.2;
      if (p.flash) {
        const grd = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 2.5);
        grd.addColorStop(0, `rgba(255,255,245,${fade})`); grd.addColorStop(0.4, `rgba(${p.c[0]},${p.c[1]},${p.c[2]},${fade * 0.6})`); grd.addColorStop(1, 'rgba(255,220,150,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(p.x, p.y, p.r * 2.5, 0, TAU); g.fill();
        continue;
      }
      p.vx *= drag; p.vy = Math.min(p.vy + GRAV * 0.7 * dt, 62);      // floats down at a gentle, steady speed, out past the hero
      p.x += p.vx * dt + Math.sin(p.ph + p.t * 1.3) * 0.12; p.y += p.vy * dt;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(p.ph + p.t * p.sp));
      g.fillStyle = `rgba(70,80,110,${fade * tw * 0.3})`;
      g.beginPath(); g.arc(p.x, p.y, p.r + 0.9, 0, TAU); g.fill();
      g.fillStyle = `rgba(${p.c[0]},${p.c[1]},${p.c[2]},${fade * tw})`;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill();
    }

    raf = visible && !document.hidden ? requestAnimationFrame(frame) : 0;
  };

  const resume = () => { if (!raf && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  // Only animate while the hero (or the sparks under it) is on screen, and not in a hidden tab.
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; resume(); }).observe(canvas);
  document.addEventListener('visibilitychange', resume);
  resume();
}
