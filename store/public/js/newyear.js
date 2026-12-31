// "Happy New Year" welcome: fireworks over a night sky, then the greeting, on the days set in
// Admin → Settings → New Year (Sri Lanka dates), on the home page only. Shown once per visit (browser tab session), never on
// checkout or order pages (and again on refresh), skippable at any moment (button, tap, Esc), and calm for "reduce motion".
// Add ?newyear=preview to any page to see it on other days.
import { inSeason } from './snow.js';

const KEY = 'tt-newyear-seen';
const SKIP_PAGES = /^\/(checkout|order|cart)(\.html)?\/?$/;
const HOME = /^\/(index\.html)?$/;

export function shouldShow(cfg, { preview = false, path = location.pathname } = {}) {
  if (preview) return true;
  if (!inSeason(cfg) || SKIP_PAGES.test(path) || !HOME.test(path)) return false;   // home page only
  // First page of a visit, and again whenever the page is refreshed (not when moving between pages).
  if (performance.getEntriesByType?.('navigation')[0]?.type === 'reload') return true;
  try { return !sessionStorage.getItem(KEY); } catch { return true; }
}

// The year being celebrated: the Sri Lanka year now (a December preview shows next year).
function yearNow() {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit' }).format(new Date());
  const [y, m] = d.split('-').map(Number);
  return m === 12 ? y + 1 : y;
}

// The year's digits; any digit that changes from last year rolls over (2026 → 2027) like a flip clock.
function digits(year) {
  const was = String(year - 1).padStart(String(year).length, ' '), now = String(year);
  return [...now].map((c, i) => (was[i] === c
    ? `<b data-i="${i}"><span class="g">${c}</span></b>`
    : `<b data-i="${i}" class="ny-roll"><span class="ny-reel"><span class="g" aria-hidden="true">${was[i]}</span><span class="g">${c}</span></span></b>`)).join('');
}

const COLOURS = [[255, 206, 84], [255, 236, 170], [255, 255, 255], [255, 120, 160], [120, 220, 255], [190, 150, 255], [255, 160, 90]];
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];

export function startNewYear(cfg, { preview = false } = {}) {
  if (document.getElementById('tt-newyear')) return;
  try { sessionStorage.setItem(KEY, '1'); } catch { /* private mode */ }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const year = yearNow();
  const store = cfg?.storeName || 'TUUTOO Clothing';

  const root = document.createElement('div');
  root.id = 'tt-newyear';
  root.className = 'ny';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', `Happy New Year ${year}`);
  root.innerHTML = `
    <canvas class="ny-sky" aria-hidden="true"></canvas>
    <div class="ny-msg">
      <p class="ny-eyebrow">TUUTOO <span>Clothing</span></p>
      <h2 class="ny-title"><span class="ny-happy">Happy New Year</span><span class="ny-year">${digits(year)}</span></h2>
      <p class="ny-wish">Thank you for shopping with us. Wishing you a joyful, stylish year ahead.</p>
    </div>
    <button type="button" class="ny-skip" aria-label="Skip">Skip</button>`;
  document.body.append(root);
  root.querySelectorAll('.ny-year b').forEach((b) => b.style.setProperty('--i', b.dataset.i));
  document.documentElement.classList.add('ny-lock');
  const before = document.activeElement;
  requestAnimationFrame(() => root.classList.add('in'));
  root.querySelector('.ny-skip').focus({ preventScroll: true });

  /* ---------- fireworks ---------- */
  const canvas = root.querySelector('.ny-sky'), g = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, raf = 0, last = performance.now(), t0 = last, nextLaunch = 0, closed = false;
  const rockets = [], sparks = [];
  const size = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  size();
  addEventListener('resize', size);
  const small = () => W < 640;

  const launch = (x = rand(W * 0.12, W * 0.88), big = false) => {
    const peak = rand(H * 0.12, H * (small() ? 0.42 : 0.38));
    const vy = -Math.sqrt(2 * 520 * (H - peak)); // reaches `peak` with gravity 520 px/s²
    rockets.push({ x, y: H + 8, vx: rand(-30, 30), vy, col: pick(COLOURS), big, trail: [] });
  };
  const burst = (r) => {
    const kind = Math.random();
    const n = Math.round((r.big ? 150 : rand(80, 120)) * (small() ? 0.7 : 1));
    const speed = (r.big ? 330 : rand(220, 300)) * (small() ? 0.8 : 1);
    const second = Math.random() < 0.4 ? pick(COLOURS) : null;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.03, 0.03);
      // Peony (round), ring (thin circle) or willow (slow, long falling gold).
      const s = kind < 0.2 ? speed : kind < 0.75 ? speed * Math.sqrt(Math.random()) : speed * rand(0.4, 0.75);
      const willow = kind >= 0.75;
      sparks.push({
        x: r.x, y: r.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        col: willow ? [255, 200, 90] : second && i % 2 ? second : r.col,
        life: willow ? rand(2.2, 2.9) : rand(1.3, 1.9), age: 0, drag: willow ? 1.6 : 2.3, size: willow ? 1.5 : rand(1.4, 2.3),
        twinkle: Math.random() < 0.35, tail: [],
      });
    }
    // A soft flash where it bursts.
    sparks.push({ flash: true, x: r.x, y: r.y, age: 0, life: 0.35, col: r.col, r: r.big ? 120 : 80 });
  };

  const frame = (now) => {
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    const t = (now - t0) / 1000;
    // Night sky that keeps a faint trail of each spark.
    // A clean sky every frame; each spark carries its own short tail, so nothing is left behind.
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';

    // Opening volley, then a steady show; a big finale around 6.5 s.
    if (t < 9 && now >= nextLaunch) {
      const finale = t > 6.2 && t < 7.4;
      const count = t < 0.6 ? 0 : finale ? 3 : Math.random() < 0.35 ? 2 : 1;
      for (let i = 0; i < count; i++) launch(undefined, finale && i === 0);
      nextLaunch = now + (finale ? rand(140, 220) : rand(380, 700));
    }

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.vy += 520 * dt; r.x += r.vx * dt; r.y += r.vy * dt;
      r.trail.push([r.x, r.y]); if (r.trail.length > 14) r.trail.shift();
      g.strokeStyle = `rgba(${r.col.join(',')},0.55)`; g.lineWidth = 2; g.lineCap = 'round';
      g.beginPath(); r.trail.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      g.fillStyle = 'rgba(255,245,220,.95)'; g.beginPath(); g.arc(r.x, r.y, 2.2, 0, Math.PI * 2); g.fill();
      if (r.vy >= -12) { burst(r); rockets.splice(i, 1); }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.age += dt;
      const k = 1 - p.age / p.life;
      if (k <= 0) { sparks.splice(i, 1); continue; }
      if (p.flash) {
        const grad = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        grad.addColorStop(0, `rgba(${p.col.join(',')},${0.35 * k})`); grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad; g.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
        continue;
      }
      p.tail.push(p.x, p.y); if (p.tail.length > 12) p.tail.splice(0, 2);
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag; p.vy = p.vy * drag + 140 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const alpha = (p.twinkle && Math.random() < 0.3 ? 0.25 : 1) * Math.min(1, k * 1.6);
      g.strokeStyle = `rgba(${p.col.join(',')},${alpha})`; g.lineWidth = p.size * (0.6 + 0.4 * k);
      g.beginPath(); g.moveTo(p.tail[0], p.tail[1]);
      for (let j = 2; j < p.tail.length; j += 2) g.lineTo(p.tail[j], p.tail[j + 1]);
      g.lineTo(p.x, p.y); g.stroke();
    }

    if (t > 11.5 && !rockets.length && !sparks.length) { close(); return; }
    raf = requestAnimationFrame(frame);
  };
  const onVis = () => { if (document.hidden) cancelAnimationFrame(raf); else if (!closed) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  // When the new digit has rolled in, a big gold burst right behind it.
  const rollTimer = reduce ? 0 : setTimeout(() => {
    const d = root.querySelector('.ny-roll');
    if (closed || !d) return;
    const r = d.getBoundingClientRect();
    burst({ x: r.left + r.width / 2, y: r.top + r.height / 2, col: [255, 215, 106], big: true });
  }, 4250);

  // "Reduce motion": no fireworks, just the greeting until closed.
  if (!reduce) {
    raf = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', onVis);
  }

  /* ---------- closing ---------- */
  function close() {
    if (closed) return;
    closed = true;
    root.classList.add('out');
    const done = () => {
      cancelAnimationFrame(raf);
      clearTimeout(rollTimer);
      removeEventListener('resize', size);
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('keydown', onKey);
      root.remove();
      document.documentElement.classList.remove('ny-lock');
      if (before && before !== document.body) before.focus?.({ preventScroll: true });
      if (preview) history.replaceState(null, '', location.pathname + location.search.replace(/([?&])newyear=[^&]*&?/, '$1').replace(/[?&]$/, '') + location.hash);
    };
    if (reduce) done(); else setTimeout(done, 750);
  }
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    // Keep keyboard focus inside the greeting while it is open.
    if (e.key === 'Tab') {
      const f = [...root.querySelectorAll('button')];
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  };
  document.addEventListener('keydown', onKey);
  root.querySelector('.ny-skip').addEventListener('click', close);
  // Tapping the sky (not the words) also closes it.
  canvas.addEventListener('click', close);
}
