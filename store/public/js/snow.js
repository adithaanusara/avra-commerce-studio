// Gentle falling snow (soft flakes + a few ice crystals) for the dates set in Admin → Settings → Snow.
// Drawn on one canvas that never takes clicks; slow on purpose, few flakes, and off for "reduce motion".

/** Is today (Sri Lanka date) inside the admin's snow dates? Dates are YYYY-MM-DD; "yearly" ignores the year. */
export function snowToday(cfg, now = new Date()) { return inSeason(cfg, now); }
export function inSeason(cfg, now = new Date()) {
  if (!cfg?.on || !/^\d{4}-\d{2}-\d{2}$/.test(cfg.from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(cfg.to || '')) return false;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  if (!cfg.yearly) return cfg.from <= today && today <= cfg.to;
  const md = (d) => d.slice(5);
  const [a, b, t] = [md(cfg.from), md(cfg.to), md(today)];
  return a <= b ? a <= t && t <= b : t >= a || t <= b; // e.g. Dec 20 → Jan 5 wraps past New Year
}

// Pre-drawn flake pictures (drawn once, then copied each frame — cheap on phones).
function sprite(size, draw) {
  const c = document.createElement('canvas');
  const r = window.devicePixelRatio > 1 ? 2 : 1;
  c.width = c.height = Math.ceil(size * r);
  const g = c.getContext('2d');
  g.scale(r, r);
  draw(g, size / 2);
  return { c, size };
}
// Soft round flake: white with a pale blue edge so it still shows on the white pages.
const dot = (size) => sprite(size, (g, m) => {
  const grad = g.createRadialGradient(m, m, 0, m, m, m);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(240,247,255,.95)');
  grad.addColorStop(0.8, 'rgba(170,196,222,.55)');
  grad.addColorStop(1, 'rgba(170,196,222,0)');
  g.fillStyle = grad;
  g.beginPath(); g.arc(m, m, m, 0, Math.PI * 2); g.fill();
});
// Six-armed ice crystal.
const crystal = (size) => sprite(size, (g, m) => {
  const arm = m * 0.82;
  g.translate(m, m);
  g.lineCap = 'round';
  for (const [w, colour] of [[2.6, 'rgba(150,180,210,.55)'], [1.2, 'rgba(255,255,255,.98)']]) {
    g.strokeStyle = colour; g.lineWidth = w;
    for (let i = 0; i < 6; i++) {
      g.save(); g.rotate((Math.PI / 3) * i);
      g.beginPath();
      g.moveTo(0, 0); g.lineTo(0, -arm);
      g.moveTo(0, -arm * 0.55); g.lineTo(-arm * 0.25, -arm * 0.78);
      g.moveTo(0, -arm * 0.55); g.lineTo(arm * 0.25, -arm * 0.78);
      g.stroke(); g.restore();
    }
  }
});

/** Christmas garland in the top-left corner; scrolls away with the page and never takes clicks. */
export function showXmas(cfg) {
  if (!inSeason(cfg) || document.getElementById('tt-xmas')) return;
  const box = document.createElement('div');
  box.id = 'tt-xmas';
  box.className = 'xmas';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '<img class="xmas-corner" src="/img/xmas-corner.webp" alt="" decoding="async"><img class="xmas-bell" src="/img/xmas-bell.webp" alt="" decoding="async">';
  document.body.append(box);
}

export function startSnow(cfg) {
  if (!snowToday(cfg) || document.getElementById('tt-snow')) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.id = 'tt-snow';
  canvas.className = 'snow';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');

  const pics = [dot(6), dot(8), dot(10), dot(12), crystal(14), crystal(18), crystal(22)];
  const amount = cfg.amount === 'medium' ? 64 : 40; // on a 1200px+ screen
  let w = 0, h = 0, flakes = [];

  const make = (top) => {
    const ice = Math.random() < 0.28;
    const pic = ice ? pics[4 + Math.floor(Math.random() * 3)] : pics[Math.floor(Math.random() * 4)];
    const near = pic.size / 22; // bigger flakes fall a little faster (closer to the eye)
    return {
      pic, x: Math.random() * w, y: top ? -pic.size - Math.random() * 40 : Math.random() * h,
      vy: 14 + near * 22 + Math.random() * 8,        // px per second — slow motion
      sway: 10 + Math.random() * 18, freq: 0.25 + Math.random() * 0.35, phase: Math.random() * 6.28,
      spin: ice ? (Math.random() - 0.5) * 0.5 : 0, angle: Math.random() * 6.28,
      alpha: ice ? 0.85 + Math.random() * 0.15 : 0.7 + Math.random() * 0.3,
    };
  };
  const resize = () => {
    const r = Math.min(window.devicePixelRatio || 1, 2);
    w = innerWidth; h = innerHeight;
    canvas.width = Math.round(w * r); canvas.height = Math.round(h * r);
    ctx.setTransform(r, 0, 0, r, 0, 0);
    // Phones get a bit over half, so the small screen looks as full as the desktop without crowding.
    const want = Math.round(amount * Math.max(0.55, Math.min(1, w / 1200)));
    while (flakes.length < want) flakes.push(make(false));
    flakes.length = want;
  };
  addEventListener('resize', resize, { passive: true });
  resize();

  let last = performance.now(), t = 0;
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); // a hidden tab pauses; don't jump on return
    last = now; t += dt;
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.vy * dt;
      f.angle += f.spin * dt;
      const x = f.x + Math.sin(t * f.freq + f.phase) * f.sway;
      if (f.y > h + f.pic.size) { flakes[i] = make(true); continue; }
      const s = f.pic.size;
      ctx.globalAlpha = f.alpha;
      if (f.spin) {
        ctx.save(); ctx.translate(x, f.y); ctx.rotate(f.angle);
        ctx.drawImage(f.pic.c, -s / 2, -s / 2, s, s); ctx.restore();
      } else ctx.drawImage(f.pic.c, x - s / 2, f.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
