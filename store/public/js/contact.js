// Contact page: shop details from settings, and a message form that opens WhatsApp with the text
// filled in (nothing is sent to or stored on this website).
import { ready, $, $$, esc, SOCIAL } from './common.js';

const cfg = await ready;
for (const el of $$('[data-cfg]')) {
  const v = cfg[el.dataset.cfg];
  if (v !== '' && v != null) el.textContent = v;
}
for (const el of $$('[data-cfg-row]')) el.hidden = !cfg[el.dataset.cfgRow];
const phone = $('#ct-phone');
if (cfg.contactPhone) phone.href = cfg.whatsapp ? `https://wa.me/${cfg.whatsapp}` : `tel:${cfg.contactPhone.replace(/\s/g, '')}`;
if (cfg.whatsapp) Object.assign(phone, { target: '_blank', rel: 'noopener noreferrer' });
if (cfg.contactEmail) $('#ct-email-link').href = `mailto:${cfg.contactEmail}`;

const socials = ['facebook', 'instagram', 'tiktok'].filter((k) => cfg[k]);
if (socials.length) {
  const box = $('#ct-socials');
  box.querySelector('div').innerHTML = socials.map((k) => `<a href="${esc(cfg[k])}" target="_blank" rel="noopener noreferrer" aria-label="${k}">${SOCIAL[k]}</a>`).join('');
  box.hidden = false;
}

const form = $('#ct-form'), err = $('#ct-err');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#ct-name').value.trim(), email = $('#ct-email').value.trim(), msg = $('#ct-msg').value.trim();
  const bad = !EMAIL.test(email) ? ['#ct-email', 'Please enter a valid email address.'] : !msg ? ['#ct-msg', 'Please write your message.'] : null;
  for (const id of ['#ct-email', '#ct-msg']) $(id).removeAttribute('aria-invalid');
  if (bad) {
    $(bad[0]).setAttribute('aria-invalid', 'true');
    $(bad[0]).focus();
    err.textContent = bad[1];
    err.hidden = false;
    return;
  }
  err.hidden = true;
  if (!cfg.whatsapp) { location.href = `mailto:${cfg.contactEmail}?body=${encodeURIComponent(msg)}`; return; }
  const text = `Hi ${cfg.storeName || 'Tuutoo Clothing'}!\n\n${msg}\n\n${name ? `Name: ${name}\n` : ''}Email: ${email}`;
  window.open(`https://wa.me/${cfg.whatsapp}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
});
