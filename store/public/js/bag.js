// The TUUTOO paper bag used by every "Add to bag" on the site: the garment flies from where it was
// added, drops in, tips over and settles with only a fold showing; the rope handles flop over once
// something is inside. One copy of the markup and the animation, shared by the product page and Shop the look.
import { $, cart } from './common.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(max-width: 900px)');
const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));
const MARKUP = `<div class="tt-bag-pos" id="tt-bag-pos"><button class="tt-bag" type="button" id="tt-bag" aria-label="Open your bag" hidden><span class="tt-bag-shadow"></span><span class="tt-bag-body"><svg class="tt-bag-back" viewBox="0 0 200 250" aria-hidden="true"><defs><linearGradient id="bagIn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bdbdbd"/><stop offset="1" stop-color="#dedede"/></linearGradient></defs><path fill="url(#bagIn)" d="M22 72 L46 62 H186 L162 72 Z"/><path d="M46 62 H186" stroke="#cfcfcf" stroke-width="1"/><circle cx="84" cy="66" r="2.4" fill="#a9a9a9"/><circle cx="150" cy="66" r="2.4" fill="#a9a9a9"/></svg><span class="tt-handle back" aria-hidden="true"><svg viewBox="0 0 200 250"><path class="rope" d="M84 66 C85 30 149 30 150 66"/><path class="twist" d="M84 66 C85 30 149 30 150 66"/></svg></span><span class="tt-bag-items" id="tt-bag-items"></span><svg class="tt-bag-front" viewBox="0 0 200 250" aria-hidden="true"><defs><linearGradient id="bagFace" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff"/><stop offset=".7" stop-color="#fafafa"/><stop offset="1" stop-color="#ececec"/></linearGradient><linearGradient id="bagShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".06"/><stop offset=".1" stop-color="#000" stop-opacity="0"/><stop offset=".8" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".08"/></linearGradient><linearGradient id="bagHem" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f4f4"/><stop offset="1" stop-color="#ffffff"/></linearGradient><linearGradient id="bagSide" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d9d9d9"/><stop offset="1" stop-color="#c6c6c6"/></linearGradient><linearGradient id="bagLip" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".16"/></linearGradient><filter id="bagGrain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="7" result="n"/><feColorMatrix in="n" type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope=".09"/></feComponentTransfer><feComposite in2="SourceGraphic" operator="in"/></filter></defs><!-- shade just inside the opening, so whatever sits in the bag falls into its shadow --><path fill="url(#bagLip)" d="M22 72 L46 62 H186 L162 72 Z"/><!-- side gusset with the paper-bag V fold --><path fill="url(#bagSide)" d="M162 72 L186 62 V236 L162 246 Z"/><path d="M162 72 L174 98 L174 67 Z" fill="#000" opacity=".09"/><path d="M174 67 L174 98 L186 62 Z" fill="#fff" opacity=".18"/><path d="M174 98 V241" stroke="#000" stroke-opacity=".08" stroke-width="1"/><path d="M162 72 L174 98 L186 62" fill="none" stroke="#000" stroke-opacity=".1" stroke-width=".8"/><!-- front face, folded top hem, soft creases --><rect x="22" y="72" width="140" height="174" fill="url(#bagFace)"/><rect x="22" y="72" width="140" height="15" fill="url(#bagHem)"/><path d="M22 87 H162" stroke="#000" stroke-opacity=".07" stroke-width="1"/><path d="M22 88 H162" stroke="#fff" stroke-opacity=".9" stroke-width="1"/><rect x="22" y="72" width="140" height="174" fill="url(#bagShade)"/><path d="M22 226 H162" stroke="#000" stroke-opacity=".035" stroke-width="1"/><path d="M30 72 V246" stroke="#000" stroke-opacity=".025" stroke-width="1"/><path d="M22 72 H162" stroke="#d4d4d4" stroke-width="1"/><rect x="22" y="72" width="164" height="174" fill="#fff" filter="url(#bagGrain)"/><image href="/img/logo.webp" x="72" y="126" width="40" height="40"/><text x="92" y="190" text-anchor="middle" class="w">TUUTOO</text><text x="92" y="204" text-anchor="middle" class="s">CLOTHING</text><!-- grommets the front rope runs through --><circle cx="62" cy="80" r="3.3" class="rivet"/><circle cx="122" cy="80" r="3.3" class="rivet"/></svg><span class="tt-handle front" aria-hidden="true"><svg viewBox="0 0 200 250"><path class="rope" d="M62 80 C63 44 121 44 122 80"/><path class="twist" d="M62 80 C63 44 121 44 122 80"/><circle cx="62" cy="80" r="2.1" class="knot"/><circle cx="122" cy="80" r="2.1" class="knot"/></svg></span></span><span class="tt-bag-count" id="tt-bag-count">0</span><span class="tt-bag-plus" id="tt-bag-plus">+1</span></button></div>`;

let pos, bag, inside, count, plus, anchor = null, hideTimer;

// The last few garments in the bag are remembered for this visit, so the bag looks the same on every page.
const PILE_KEY = 'tt-bag-pile';
const readPile = () => { try { const a = JSON.parse(sessionStorage.getItem(PILE_KEY) || '[]'); return Array.isArray(a) ? a.slice(-3) : []; } catch { return []; } };
const writePile = (a) => { try { sessionStorage.setItem(PILE_KEY, JSON.stringify(a.slice(-3))); } catch { /* private mode */ } };
function placeGarment(it) {
  // Positions are stored as fractions of the bag, so they fit whatever size the bag is on this page.
  const bw = pos.offsetWidth, bh = pos.offsetHeight;
  const g = document.createElement('img');
  g.src = it.src; g.alt = ''; g.className = 'tt-bag-garment';
  Object.assign(g.style, { left: `${it.l * bw}px`, top: `${it.t * bh}px`, width: `${it.w * bw}px`, transform: `translate(${it.x * bw}px, ${it.y * bh}px) rotate(${it.r}deg)` });
  inside.append(g);
}
function restorePile() {
  if (inside.children.length || !cart.count()) return;
  const pile = readPile();
  pile.forEach(placeGarment);
  if (pile.length) bag.classList.add('full');
}

function ensure() {
  if (pos) return;
  const t = document.createElement('template');
  t.innerHTML = MARKUP;
  pos = t.content.firstElementChild;
  document.body.append(pos);
  bag = $('#tt-bag', pos); inside = $('#tt-bag-items', pos); count = $('#tt-bag-count', pos); plus = $('#tt-bag-plus', pos);
  bag.addEventListener('click', () => document.dispatchEvent(new Event('cart:open')));
  document.addEventListener('cart:change', () => {
    count.textContent = cart.count();
    if (!cart.count()) { writePile([]); if (!bag.hidden) hide(true); }
  });
}

/** Where the bag stands on wide screens (e.g. the Shop the look stage). Without one it floats in the corner. */
export function anchorBag(el) { anchor = el; }
const floating = () => !(anchor && document.contains(anchor) && !phone.matches);

function show() {
  ensure();
  clearTimeout(hideTimer);
  const home = floating() ? document.body : anchor;
  if (pos.parentNode !== home) home.append(pos);
  pos.classList.toggle('floating', floating());
  count.textContent = cart.count();
  restorePile();
  bag.classList.remove('fading');
  if (bag.hidden) { bag.hidden = false; void bag.offsetWidth; }
  bag.classList.add('show');
}
function hide(clear) {
  // After an add it does not vanish at once: it slowly fades away (see .tt-bag.fading).
  const slow = !clear && !reduce;
  bag.classList.toggle('fading', slow);
  bag.classList.remove('show');
  setTimeout(() => {
    if (bag.classList.contains('show')) return;
    bag.hidden = true; bag.classList.remove('fading');
    if (clear) { inside.textContent = ''; bag.classList.remove('full'); writePile([]); }
  }, slow ? 2700 : 450);
}

const loaded = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

// The garment flies from the page, hovers over the bag, drops in, tips over and sinks so only a fold shows.
async function fly(src, from) {
  const img = await loaded(src);
  const r = from.getBoundingClientRect(), b = pos.getBoundingClientRect();
  if (!img || !r.width || !b.width) return;
  // Start exactly where the picture is on the page (fitted inside the element it came from).
  const k = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
  const aw = img.naturalWidth * k, ah = img.naturalHeight * k;
  const a = { left: r.left + (r.width - aw) / 2, top: r.top + (r.height - ah) / 2, width: aw, height: ah };
  const w = b.width * 0.7, s = w / a.width, h = a.height * s;
  const openY = b.top + b.height * 0.27; // the bag's opening
  const cx = b.left + b.width * 0.46, hoverTop = openY - h * 0.92;
  const ghost = document.createElement('img');
  ghost.src = src; ghost.alt = ''; ghost.className = 'lk-ghost';
  Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.body.append(ghost);
  const dx = cx - (a.left + a.width / 2), dy = hoverTop + h / 2 - (a.top + a.height / 2);
  const lift = Math.min(-40, Math.min(0, dy) - 80);
  await ghost.animate([
    { transform: 'translate(0,0) scale(1) rotate(0)' },
    { transform: 'translate(0,-14px) scale(1.02) rotate(0)', offset: 0.12 },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 + lift}px) scale(${(1 + s) / 2}) rotate(${dx > 0 ? -6 : 6}deg)`, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(0)` },
  ], { duration: 820, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' }).finished.catch(() => {});
  // Hand over to an element inside the bag (between its back and front) so the front panel covers it.
  const box = inside.getBoundingClientRect();
  const g = document.createElement('img');
  g.src = src; g.alt = ''; g.className = 'tt-bag-garment';
  Object.assign(g.style, { left: `${cx - w / 2 - box.left}px`, top: `${hoverTop - box.top}px`, width: `${w}px` });
  inside.append(g);
  ghost.remove();
  while (inside.children.length > 3) inside.firstElementChild.remove();
  // A little more shows for each piece already in the bag, as the pile grows.
  const pile = inside.children.length - 1;
  const tilt = [-26, 18, -12, 24, -20, 10][(inside.children.length + ((Math.random() * 6) | 0)) % 6] + (Math.random() * 6 - 3);
  const t = (Math.abs(tilt) * Math.PI) / 180;
  const tallNow = w * Math.sin(t) + h * Math.cos(t); // height of the tipped garment
  const peek = b.height * (0.15 + 0.04 * Math.min(pile, 2));
  const sy = (openY - peek + tallNow / 2) - (hoverTop + h / 2);
  const sx = b.width * (0.06 + (Math.random() * 2 - 1) * 0.05); // land in the middle of the opening
  const end = `translate(${sx}px, ${sy}px) rotate(${tilt}deg)`;
  await g.animate([
    { transform: 'translate(0,0) rotate(0)' },
    { transform: `translate(${sx * 0.6}px, ${sy * 0.78}px) rotate(${tilt * 0.45}deg)`, offset: 0.5 },
    { transform: `translate(${sx}px, ${sy + 7}px) rotate(${tilt * 1.06}deg) scale(1.02, .94)`, offset: 0.78 },
    { transform: end },
  ], { duration: 640, easing: 'cubic-bezier(.45,0,.3,1)', fill: 'forwards' }).finished.catch(() => {});
  g.style.transform = end;
  const bw = b.width, bh = b.height;
  writePile([...readPile(), { src, l: (cx - w / 2 - box.left) / bw, t: (hoverTop - box.top) / bh, w: w / bw, x: sx / bw, y: sy / bh, r: tilt }]);
}

/**
 * Call right after cart.add(): shows the bag and drops the garment in.
 * src  – picture to drop (a transparent cut-out looks best; a photo works too)
 * from – the element on the page it flies from
 */
export async function dropIntoBag({ src, from }) {
  const wasHidden = !pos || bag.hidden;
  show();
  if (!reduce && src && from) {
    if (wasHidden) await wait(320);
    await fly(src, from);
  }
  bag.classList.remove('bump'); void bag.offsetWidth; bag.classList.add('bump', 'full'); // with something inside, the rope handles flop over
  plus.classList.remove('go'); void plus.offsetWidth; plus.classList.add('go');
  count.textContent = cart.count();
  // A floating bag steps aside after a moment; it keeps what is inside for the next add.
  if (floating()) { clearTimeout(hideTimer); hideTimer = setTimeout(() => hide(false), 4000); }
}
