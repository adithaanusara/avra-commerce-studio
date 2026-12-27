// "Ask Tuutoo" shopping assistant: a floating button and chat panel. Loaded by common.js only
// when /api/config says the assistant is on. The AI key stays on the server; this file only talks
// to /api/chat. The conversation is kept in this tab (sessionStorage) and nowhere else.
import { $, esc, money, api } from './common.js';

const KEY = 'tt-chat';
const MAX_KEEP = 16;
const svg = (body, cls = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${body}</svg>`;
// Waving hand (outline), with two motion marks.
const HAND = svg('<g class="hand"><path d="M18 11V6a2 2 0 0 0-4 0"/><path d="M14 10V4a2 2 0 0 0-4 0v2"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.83L7 15"/></g><path class="wave" d="M3.2 6.6a6 6 0 0 1 2.6-3.4M20.8 17.6a6 6 0 0 1-2.4 3.2"/>', 'chat-hand');
const EXPAND = svg('<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>');
const SHRINK = svg('<path d="M20 4l-6 6m0-5v5h5M4 20l6-6m0 5v-5H5"/>');
const MIN = svg('<path d="M5 12h14"/>');
const SEND = svg('<path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/>');
const SPARK = svg('<path d="M12 2.5l1.9 5.2a3 3 0 0 0 1.8 1.8L21 11.4l-5.3 1.9a3 3 0 0 0-1.8 1.8L12 20.4l-1.9-5.3a3 3 0 0 0-1.8-1.8L3 11.4l5.3-1.9a3 3 0 0 0 1.8-1.8z"/>', 'chat-spark');
const SUGGEST = ['Dresses under Rs. 5,000', 'What’s on sale?', 'Delivery fee & time?', 'What is your exchange policy?'];

const load = () => { try { const v = JSON.parse(sessionStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.slice(-MAX_KEEP) : []; } catch { return []; } };
const save = (list) => { try { sessionStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_KEEP))); } catch { /* private mode */ } };
const firstPhoto = (p) => (p.images?.find((im) => !im.color || im.color === p.colors?.[0]?.name) || p.images?.[0])?.thumb || '';

export function startChat(cfg) {
  if ($('#tt-chat') || /^\/(checkout|order)/.test(location.pathname)) return;
  document.documentElement.classList.add('has-chat'); // hides the separate WhatsApp bubble (it lives inside the chat now)
  const wa = cfg.whatsapp ? `https://wa.me/${encodeURIComponent(cfg.whatsapp)}` : '';
  document.body.insertAdjacentHTML('beforeend', `
    <button type="button" class="chat-fab" id="tt-chat-fab" aria-haspopup="dialog" aria-controls="tt-chat" aria-expanded="false" aria-label="Chat with us" title="Chat with us">${HAND}</button>
    <section class="chat-panel" id="tt-chat" role="dialog" aria-modal="false" aria-labelledby="tt-chat-title" hidden>
      <span class="chat-glow" aria-hidden="true"></span>
      <header class="chat-head">
        <span class="chat-pill" id="tt-chat-title">${SPARK}Tuutoo Assistant</span>
        <span class="chat-tools">
          <button type="button" class="chat-round chat-size" aria-label="Make the chat bigger" title="Bigger">${EXPAND}</button>
          <button type="button" class="chat-round chat-min" aria-label="Minimise chat" title="Minimise">${MIN}</button>
        </span>
      </header>
      <div class="chat-body">
        <div class="chat-hello">
          <div class="chat-hello-text">
            <h2>Hi there!</h2>
            <p>You can ask about our dresses, sizes and fit, prices, delivery or exchanges — in English, Sinhala or Singlish.</p>
          </div>
          <div class="chat-polaroids" aria-hidden="true"></div>
        </div>
        <div class="chat-log" role="log" aria-live="polite" aria-relevant="additions"></div>
      </div>
      <p class="chat-privacy">Your messages are answered by an AI service and aren’t saved by us. Please don’t share card numbers, passwords or OTPs. See our <a href="/privacy-policy">privacy policy</a>.${wa ? ` Prefer a person? <a href="${esc(wa)}" target="_blank" rel="noopener noreferrer">WhatsApp us</a>.` : ''}</p>
      <div class="chat-suggest" aria-label="Suggested questions"></div>
      <form class="chat-form" autocomplete="off">
        <label class="sr-only" for="tt-chat-in">Your message</label>
        <textarea id="tt-chat-in" rows="1" maxlength="600" placeholder="Ask anything…" enterkeyhint="send"></textarea>
        <button type="submit" class="chat-send" aria-label="Send">${SEND}</button>
      </form>
    </section>`);

  const fab = $('#tt-chat-fab'), panel = $('#tt-chat'), log = $('.chat-log', panel), form = $('.chat-form', panel);
  const input = $('#tt-chat-in'), sendBtn = $('.chat-send', panel), sug = $('.chat-suggest', panel), sizeBtn = $('.chat-size', panel);
  const body = $('.chat-body', panel);
  let history = load(), busy = false, picsLoaded = false;

  const productHtml = (p) => `<a class="chat-prod" href="/product/${encodeURIComponent(p.slug)}">
      ${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" decoding="async">` : '<span class="chat-prod-ph"></span>'}
      <span class="chat-prod-name">${esc(p.name)}</span>
      <span class="chat-prod-price${p.comparePrice ? ' on-sale' : ''}">${money(p.price)}${p.comparePrice ? ` <s>${money(p.comparePrice)}</s>` : ''}</span>
      ${p.inStock === false ? '<span class="chat-prod-out">Sold out</span>' : ''}</a>`;

  const bubble = (m) => {
    const el = document.createElement('div');
    el.className = `chat-msg ${m.role === 'user' ? 'me' : 'bot'}${m.error ? ' err' : ''}`;
    el.innerHTML = `<p>${esc(m.text).replace(/\n/g, '<br>')}</p>${m.products?.length ? `<div class="chat-prods">${m.products.map(productHtml).join('')}</div>` : ''}${m.error && wa ? `<a class="chat-wa" href="${esc(wa)}" target="_blank" rel="noopener noreferrer">Message us on WhatsApp</a>` : ''}`;
    log.append(el);
    return el;
  };
  const scroll = () => { body.scrollTop = body.scrollHeight; };

  // Two of the newest pieces as tilted photo prints on the welcome screen.
  function polaroids() {
    if (picsLoaded) return;
    picsLoaded = true;
    api('/home/new').then((r) => {
      const two = (r?.products || []).filter((p) => p.inStock && firstPhoto(p)).slice(0, 2);
      $('.chat-polaroids', panel).innerHTML = two.map((p) => `<a class="chat-print" href="/product/${encodeURIComponent(p.slug)}" tabindex="-1"><img src="${esc(firstPhoto(p))}" alt="" decoding="async"><span>${esc(p.name)}</span></a>`).join('');
    }).catch(() => {});
  }

  function render() {
    log.textContent = '';
    for (const m of history) bubble(m);
    panel.classList.toggle('talking', history.length > 0);
    sug.innerHTML = history.length ? '' : SUGGEST.map((s) => `<button type="button">${esc(s)}</button>`).join('');
    if (!history.length) polaroids();
    scroll();
  }

  function grow() { input.style.setProperty('height', 'auto'); input.style.setProperty('height', Math.min(input.scrollHeight, 110) + 'px'); }

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;
    busy = true; sendBtn.disabled = true; sug.textContent = '';
    panel.classList.add('talking');
    history.push({ role: 'user', text });
    bubble({ role: 'user', text });
    input.value = ''; grow();
    const typing = document.createElement('div');
    typing.className = 'chat-msg bot typing'; typing.setAttribute('aria-label', 'Typing');
    typing.innerHTML = '<i></i><i></i><i></i>';
    log.append(typing); scroll();
    try {
      // Only text goes back to the server (never the product cards).
      const r = await api('/chat', { method: 'POST', body: { messages: history.filter((m) => !m.error).map(({ role, text: t }) => ({ role, text: t })) } });
      const m = { role: 'assistant', text: String(r?.text || ''), products: Array.isArray(r?.products) ? r.products.slice(0, 4) : [] };
      history.push(m);
      typing.remove(); bubble(m);
    } catch (e) {
      history.pop(); // a failed question is not kept, so it isn't sent again next time
      typing.remove();
      bubble({ role: 'assistant', text: e.message || 'Sorry, something went wrong.', error: true });
    } finally {
      history = history.slice(-MAX_KEEP); save(history);
      busy = false; sendBtn.disabled = false; scroll();
      if (!matchMedia('(hover: none)').matches) input.focus();
    }
  }

  function open() {
    panel.hidden = false; fab.setAttribute('aria-expanded', 'true');
    document.documentElement.classList.add('chat-open');
    render();
    requestAnimationFrame(() => panel.classList.add('in'));
    if (!matchMedia('(hover: none)').matches) setTimeout(() => input.focus(), 60);
  }
  function close() {
    panel.classList.remove('in'); fab.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('chat-open');
    setTimeout(() => { if (!panel.classList.contains('in')) panel.hidden = true; }, 240);
    fab.focus();
  }
  function toggleSize() {
    const big = panel.classList.toggle('big');
    sizeBtn.innerHTML = big ? SHRINK : EXPAND;
    sizeBtn.setAttribute('aria-label', big ? 'Make the chat smaller' : 'Make the chat bigger');
    sizeBtn.title = big ? 'Smaller' : 'Bigger';
  }

  fab.addEventListener('click', () => (panel.hidden ? open() : close()));
  $('.chat-min', panel).addEventListener('click', close);
  sizeBtn.addEventListener('click', toggleSize);
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  sug.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) send(b.textContent); });
  form.addEventListener('submit', (e) => { e.preventDefault(); send(input.value); });
  input.addEventListener('input', grow);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); } });
}
