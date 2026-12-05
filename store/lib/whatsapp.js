// Sends the order PDF to the shop owner's WhatsApp using the official
// WhatsApp Business Cloud API (Meta). Setup steps are in store/README.md.
//
// WhatsApp only allows free-form messages within 24h of the recipient last
// messaging the business number. For reliable delivery, create an approved
// "utility" template with a DOCUMENT header and set WHATSAPP_TEMPLATE_NAME.
import { config } from './config.js';
import { getSettings } from './db.js';
import { normalizeSriLankaPhone, formatLKR } from './util.js';

const graph = (p) => `https://graph.facebook.com/${config.whatsapp.apiVersion}/${p}`;

async function uploadPdf(buffer, filename) {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', 'application/pdf');
  form.append('file', new Blob([buffer], { type: 'application/pdf' }), filename);
  const res = await fetch(graph(`${config.whatsapp.phoneNumberId}/media`), {
    method: 'POST', headers: { Authorization: `Bearer ${config.whatsapp.token}` }, body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) throw new Error(`media upload failed: ${data?.error?.message || res.status}`);
  return data.id;
}

async function sendMessage(payload) {
  const res = await fetch(graph(`${config.whatsapp.phoneNumberId}/messages`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.whatsapp.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`send failed: ${data?.error?.message || res.status}`);
  return data;
}

/** Returns a short status string for the admin panel. Never throws. */
export async function sendOrderPdf(order, pdfBuffer) {
  if (!config.whatsapp.enabled) return 'not configured';
  const to = normalizeSriLankaPhone(getSettings().ownerWhatsapp);
  if (!to) return 'owner WhatsApp number missing in Settings';
  const filename = `Order-${order.order_no}.pdf`;
  try {
    const mediaId = await uploadPdf(pdfBuffer, filename);
    const caption = `New order ${order.order_no} — ${order.customer.firstName} ${order.customer.lastName} — ${formatLKR(order.total)}`;
    const t = config.whatsapp;
    if (t.templateName) {
      await sendMessage({
        to, type: 'template',
        template: {
          name: t.templateName, language: { code: t.templateLang },
          components: [
            { type: 'header', parameters: [{ type: 'document', document: { id: mediaId, filename } }] },
            { type: 'body', parameters: [{ type: 'text', text: order.order_no }, { type: 'text', text: formatLKR(order.total) }] },
          ],
        },
      });
    } else {
      await sendMessage({ to, type: 'document', document: { id: mediaId, filename, caption } });
    }
    return `sent ${new Date().toISOString()}`;
  } catch (e) {
    console.error('[whatsapp]', e.message);
    return `failed: ${e.message}`.slice(0, 300);
  }
}
