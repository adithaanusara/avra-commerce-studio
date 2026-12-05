import { ready, api, $, $$, esc, productCard, skeletonCards } from './common.js';

$('#new-grid').innerHTML = skeletonCards(8);
const cfg = await ready;

// Hero slides from admin settings
if (Array.isArray(cfg.hero) && cfg.hero.length) {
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

if (cfg.freeShippingOver) $('#usp-ship').textContent = `Free delivery over Rs. ${Number(cfg.freeShippingOver).toLocaleString('en-US')}`;
if (cfg.exchangeDays) $('#usp-exchange').textContent = `Exchange within ${cfg.exchangeDays} days`;

const [latest, sale] = await Promise.all([
  api('/products?sort=newest&limit=8').catch(() => ({ products: [] })),
  api('/products?sale=1&limit=4').catch(() => ({ products: [] })),
]);
$('#new-grid').innerHTML = latest.products.length ? latest.products.map((p) => productCard(p, cfg)).join('') : '<p class="empty">New styles are coming soon.</p>';
if (sale.products.length) {
  $('#sale-grid').innerHTML = sale.products.map((p) => productCard(p, cfg)).join('');
  $('#sale-section').hidden = false;
}
