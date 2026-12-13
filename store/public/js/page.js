// Static content pages: fill shop contact details from settings.
import { ready, $, $$ } from './common.js';

const cfg = await ready;
for (const el of $$('[data-cfg]')) {
  const v = cfg[el.dataset.cfg];
  if (v === '' || v == null) continue;
  el.textContent = typeof v === 'number' ? v.toLocaleString('en-US') : v;
}
// Lines that only make sense with a value (e.g. the registered business name) stay hidden until it is set.
for (const el of $$('[data-cfg-row]')) el.hidden = !cfg[el.dataset.cfgRow];
const wa = $('#wa-link');
if (wa && cfg.whatsapp) { wa.href = `https://wa.me/${cfg.whatsapp}`; wa.hidden = false; }
const fb = $('#fb-link');
if (fb && cfg.facebook) fb.href = cfg.facebook;
