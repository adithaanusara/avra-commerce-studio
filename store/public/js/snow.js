// Gentle snow blown by a light breeze (tiny soft flakes + a few ice crystals) for the dates set in Admin → Settings → Snow.
// Drawn on one canvas that never takes clicks; slow on purpose, and off for "reduce motion".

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

export function startSnow(cfg) {
  if (!snowToday(cfg) || document.getElementById('tt-snow')) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.id = 'tt-snow';
  canvas.className = 'snow';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');

  // Mostly tiny soft dots (far away) with a few bigger ones and the odd ice crystal (close to the eye).
  const pics = [dot(3), dot(4), dot(5), dot(7), dot(9), crystal(12), crystal(16)];
  const amount = cfg.amount === 'medium' ? 150 : 100; // on a 1200px+ screen
  let w = 0, h = 0, flakes = [];

  const make = (top) => {
    const r = Math.random();
    const pic = r < 0.07 ? pics[5 + (Math.random() < 0.6 ? 0 : 1)] : pics[r < 0.45 ? 0 : r < 0.7 ? 1 : r < 0.85 ? 2 : r < 0.95 ? 3 : 4];
    const near = Math.min(1, pic.size / 12); // 0.25 far … 1 near: near flakes fall and drift faster
    return {
      pic, near, x: Math.random() * (w + 200) - 200, y: top ? -pic.size - Math.random() * 60 : Math.random() * h,
      vy: 16 + near * 30 + Math.random() * 8,         // px per second — still slow motion
      sway: 4 + Math.random() * 10, freq: 0.4 + Math.random() * 0.6, phase: Math.random() * 6.28,
      spin: pic.size >= 12 ? (Math.random() - 0.5) * 0.8 : 0, angle: Math.random() * 6.28,
      alpha: 0.55 + near * 0.35 + Math.random() * 0.1,
    };
  };
  // Phones fire "resize" all the time while scrolling (the address bar slides in and out). Setting a
  // canvas's size wipes it, which made the snow flash, so the canvas is only re-made when the width
  // changes or the screen gets taller than it; it is sized to the tallest view, so it always covers.
  let cw = 0, ch = 0;
  const resize = () => {
    const r = Math.min(window.devicePixelRatio || 1, 2);
    w = innerWidth; h = innerHeight;
    if (w !== cw || h > ch) {
      ch = Math.max(h, w === cw ? ch : 0, document.documentElement.clientHeight); cw = w;
      canvas.width = Math.round(cw * r); canvas.height = Math.round(ch * r);
      canvas.style.setProperty('height', ch + 'px');
      ctx.setTransform(r, 0, 0, r, 0, 0);
    }
    // Phones get a bit over half, so the small screen looks as full as the desktop without crowding.
    const want = Math.round(amount * Math.max(0.55, Math.min(1, w / 1200)));
    while (flakes.length < want) flakes.push(make(false));
    flakes.length = want;
  };
  addEventListener('resize', resize, { passive: true });
  resize();

  // A breeze blowing left → right that slowly rises into gusts and dies down again.
  const wind = (t) => 22 + 18 * Math.sin(t * 0.16) + 10 * Math.sin(t * 0.43 + 1.3) + 5 * Math.sin(t * 1.1 + 0.4);

  let last = performance.now(), t = 0;
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); // a hidden tab pauses; don't jump on return
    last = now; t += dt;
    const gust = wind(t);
    ctx.clearRect(0, 0, cw, ch);
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.vy * dt;
      f.x += gust * (0.45 + f.near * 0.75) * dt;
      f.angle += (f.spin + gust * 0.004) * dt;
      if (f.x > w + 30) f.x -= w + 60;          // blown off the right edge → comes back on the left
      else if (f.x < -30) f.x += w + 60;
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
