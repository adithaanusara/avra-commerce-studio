// Shop policies (Terms, Privacy, Refund, Delivery & exchanges), editable from the admin panel.
//
// Admins write plain text in a tiny, safe format; it is never treated as HTML:
//   ## Heading            -> section heading
//   - item                -> bullet point (consecutive lines make one list)
//   blank line            -> new paragraph (a single line break stays a line break)
//   **bold**              -> bold
//   [text](/refund-policy)  -> link (only site paths, https://, mailto: and tel:)
//   {phone} {email} ...   -> filled from Settings (see PLACEHOLDERS)
// Every character is HTML-escaped first, so nothing typed here can inject markup or script.
import { getSettings, saveSettings } from './db.js';
import { feeRange } from './orders.js';

const DEFAULT_DATE = '2026-12-23';
export const MAX_POLICY_CHARS = 40000;

const num = (v) => Number(v || 0).toLocaleString('en-US');
// {name}: [label for the admin help, value from settings]. Blocks that use {legalName} or
// {businessReg} are left out while that setting is empty; other empty values show as "—".
export const PLACEHOLDERS = {
  storeName: ['Shop name', (s) => s.storeName],
  legalName: ['Registered business name', (s) => s.legalName],
  businessReg: ['Business registration (BR) no.', (s) => s.businessReg],
  address: ['Address', (s) => s.address],
  phone: ['Phone / WhatsApp', (s) => s.contactPhone],
  email: ['Email', (s) => s.contactEmail],
  exchangeDays: ['Exchange days', (s) => (s.exchangeDays ? String(s.exchangeDays) : '')],
  // One fee for everyone -> "400"; fees set per district (Admin → Delivery) -> "350 – 450 (depending on your district)".
  shippingFee: ['Delivery fee (Rs.)', (s) => { const r = feeRange(s); return r.min === r.max ? num(r.min) : `${num(r.min)} – ${num(r.max)} (depending on your district)`; }],
  freeShippingOver: ['Free delivery over (Rs.)', (s) => num(s.freeShippingOver)],
};
const HIDE_WHEN_EMPTY = ['legalName', 'businessReg'];

export const POLICIES = {
  terms: {
    title: 'Terms & conditions', page: '/terms',
    text: `This website is operated by **{legalName}**, trading as Tuutoo Clothing, {address}.
Business registration no.: {businessReg}

By placing an order on this website you agree to these terms. Please read them with our [Refund policy](/refund-policy), [Delivery & exchange policy](/shipping-returns) and [Privacy policy](/privacy-policy).

## 1. Orders
An order is confirmed when payment is successfully received and you see the confirmation page. We may cancel an order and refund it in full if an item is unavailable, a price was clearly displayed in error, or we suspect fraud.

## 2. Prices and payment
All prices are in Sri Lankan Rupees (LKR) and include applicable taxes unless stated. Delivery charges are shown at checkout. Payments are processed securely by PayHere.

## 3. Custom-sized (made-to-measure) items
- Custom items are tailored to the measurements you provide or confirm from the 3D fitting room. You are responsible for checking that these measurements are correct before ordering.
- The 3D avatar and fit preview are visual guides based on estimates. Real fabric drape, colour and fit may differ slightly from the preview.
- Custom items usually take longer to dispatch; we will tell you the expected time.
- Because they are made for you, custom items cannot be exchanged for size. If an item does not match the measurements you gave us (beyond a normal tolerance of ±1.5 cm), we will alter or remake it free of charge.

## 4. Product images
We try to show colours accurately, but screens vary. Slight differences in colour or print placement are not defects.

## 5. Delivery
Delivery times are estimates. Risk passes to you on delivery to the address you provided. See our [Delivery & exchange policy](/shipping-returns).

## 6. Liability
To the extent allowed by law, our liability for any order is limited to the amount you paid for it. Nothing in these terms limits your rights under the Consumer Affairs Authority Act of Sri Lanka.

## 7. Governing law
These terms are governed by the laws of Sri Lanka, and the courts of Sri Lanka have jurisdiction.

## 8. Contact
Phone/WhatsApp: {phone} · Email: {email}`,
  },
  privacy: {
    title: 'Privacy policy', page: '/privacy-policy', updated: '2026-12-25',
    text: `This policy explains what personal information Tuutoo Clothing (“we”, “us”) collects when you use this website, why we collect it, and the choices you have. We follow the principles of Sri Lanka’s Personal Data Protection Act, No. 9 of 2022.

## 1. Information we collect
- **Order details**: your name, email, mobile number, delivery address, the items you buy, and any order note.
- **Custom measurements**: if you order a custom-sized item, the body measurements you confirm (for example bust, waist, hips, height). These are stored with your order so we can tailor your garment.
- **Payment status**: whether your payment succeeded and the payment reference from our payment provider. **We never receive or store your card number, CVV or bank login.** Card details are entered only on the payment provider’s secure page.
- **Basic technical data**: our hosting provider records standard server logs (IP address, browser type, pages requested) for security and troubleshooting.

## 2. Photos in the 3D fitting room
The 3D fitting room estimates your measurements from photos **inside your own browser, on your device**. Your body and face photos are **not uploaded to our servers** and are not stored by us. Only the measurement numbers you review and choose to add to your order are sent to us. The fitting room may save a draft of your measurements (not your photos) in your browser’s local storage on that device; you can clear it any time by clearing your browser data.

Measurements estimated from photos are approximate. Please check them; you can edit every value before ordering.

**Virtual try-on (Dressora).** The "Try Fiton With Dressora" button on a product page works differently: it is optional, and only if you choose to use it, the photo you pick **is uploaded** so our try-on partner Dressora can make a picture of you wearing that item. Before it is shared we remove the photo's hidden details (such as location and camera data). Your photo and the product photo are sent to Dressora's service, which creates the try-on picture and sends it back. Your photo is deleted from our server after about 15 minutes, and the try-on picture after about 30 minutes. Recent try-ons are kept only in your own browser on that device for one hour. We do not use these photos for anything else and do not add them to your order.

**Shopping assistant chat.** If you use the chat assistant (the hand button at the bottom of the page), the messages you type in that chat are sent to our AI provider (Groq) so it can write an answer from our product list and shop policies. The assistant cannot see your orders, account or payment details. We do not save your chat messages on our server, and the conversation is kept only in that browser tab until you close it. Please don't type card numbers, passwords, OTPs or ID numbers in the chat.

## 3. How we use your information
- To process, tailor, deliver and support your order, including contacting you about it. We email you an order confirmation when your payment goes through, and a delivery update with the courier name and tracking number when your order is handed to the courier. These are service emails about your order, not marketing.
- To handle exchanges, refunds and complaints.
- To prevent fraud and keep the website secure.
- To meet legal, tax and accounting obligations.

We do not sell your personal information, and we do not use it for third-party advertising.

## 4. Who we share it with
- **Payment providers** — PayHere (card and online payments) receives the details needed to take your payment, under their own privacy policies.
- **Courier partners** — your name, phone and address for delivery.
- **Dressora (virtual try-on)** — only when you use the try-on button: the photo you upload and the product photo, to create your try-on picture.
- **Hosting provider** — stores our website and order database.
- **Email provider** — when an order is paid, its details and order PDF are emailed to our team’s inbox so we can prepare it, and your order confirmation and delivery update are sent to your email address. The courier name and tracking number are included in the delivery update.
- **Groq (AI chat)** — only if you use the chat assistant: the messages you type there, to write the assistant's answers.
- **WhatsApp (Meta)** — only if you choose to message us there, for example with the “Send order on WhatsApp” button. You see the message before you send it.
- Authorities, when required by law.

## 5. Cookies and local storage
The shop does not use advertising or tracking cookies. Your shopping bag is kept in your browser’s local storage so it survives page reloads. Staff sign-in uses a strictly necessary security cookie. Fonts are loaded from Google Fonts, which receives your IP address when loading them.

## 6. How long we keep it
Order and payment records are kept for up to 6 years for accounting and legal purposes. Custom measurements are kept with the order for 2 years so we can handle alterations and repeat orders, after which they are deleted or anonymised. You can ask us to delete them sooner.

## 7. Security
The website uses HTTPS encryption. Payments are handled by PCI-DSS compliant providers. Access to orders is limited to authorised staff with strong passwords. No system is perfectly secure, but we work to protect your information and will notify you and the relevant authority of a serious breach as required by law.

## 8. Your rights
You may ask to access, correct or delete your personal information, withdraw consent, or object to processing. Contact us using the details below; we’ll respond within a reasonable time and at the latest as required by law.

## 9. Children
This website is not intended for children under 16. Please ask a parent or guardian to place orders.

## 10. Contact
Tuutoo Clothing, {address}
Phone/WhatsApp: {phone} · Email: {email}

We may update this policy. The date at the top shows the latest version.`,
  },
  refund: {
    title: 'Refund policy', page: '/refund-policy',
    text: `## When you get a refund
- We cancel your order (item unavailable or other reason on our side) — full refund.
- You receive a damaged, faulty or wrong item and we cannot replace it — full refund including delivery.
- A custom item cannot be corrected to match the measurements you provided after alteration/remake — full refund.

## Change of mind
Ready-to-wear items can be exchanged within {exchangeDays} days of delivery (see [exchanges](/shipping-returns)). We do not offer cash refunds for change of mind. Custom-sized items cannot be returned for change of mind.

## How refunds are paid
Refunds go back to the original payment method. Card refunds via PayHere usually appear within 7–14 working days depending on your bank.

## How to request
Contact us within 48 hours of delivery with your order number and photos of the issue: {phone} · {email}`,
  },
  'shipping-returns': {
    title: 'Delivery & exchanges', page: '/shipping-returns',
    text: `## Delivery
- Islandwide delivery by courier. Delivery fee: **Rs. {shippingFee}**, free for orders over **Rs. {freeShippingOver}**.
- Ready-to-wear: usually 2–5 working days after payment.
- Custom-sized: usually 7–14 working days (tailoring time + delivery). We’ll contact you if it will take longer.
- Please make sure someone is available at the address and phone number you gave.

## Exchanges
- Ready-to-wear items can be exchanged for a different size or item within **{exchangeDays} days** of delivery.
- Items must be unworn, unwashed, with tags attached and in original packaging.
- Sale items and custom-sized items cannot be exchanged for size, unless faulty or not made to your measurements.
- Exchange delivery costs are paid by the customer unless we made a mistake.

## Damaged or wrong item?
Tell us within 48 hours of delivery with photos and your order number and we’ll make it right.

Contact: {phone} · {email}`,
  },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Allowed link targets: this site (/path, not //host), https, mailto, tel. Checked on the raw text.
const SAFE_URL = /^(\/(?!\/)[^\s<>"'`\\]*|https:\/\/[^\s<>"'`\\]+|mailto:[^\s<>"'`\\]+|tel:[+\d ()-]+)$/i;

function inline(raw, values) {
  // Split out links first so their URL is checked before escaping; everything else is escaped text.
  let out = '';
  let last = 0;
  const re = /\[([^\]\n]{1,200})\]\(([^)\s]{1,500})\)/g;
  for (let m; (m = re.exec(raw));) {
    out += fmt(raw.slice(last, m.index), values);
    const url = m[2];
    if (SAFE_URL.test(url)) {
      const ext = /^https:/i.test(url);
      out += `<a href="${esc(url)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${fmt(m[1], values)}</a>`;
    } else out += fmt(m[0], values);
    last = m.index + m[0].length;
  }
  return out + fmt(raw.slice(last), values);
}
function fmt(raw, values) {
  return esc(raw)
    .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\{([a-zA-Z]+)\}/g, (all, k) => (k in values ? esc(values[k] || '—') : all));
}

function valuesFrom(settings) {
  const v = {};
  for (const [k, [, get]] of Object.entries(PLACEHOLDERS)) v[k] = String(get(settings) ?? '').trim();
  return v;
}
const hidden = (raw, values) => HIDE_WHEN_EMPTY.some((k) => raw.includes(`{${k}}`) && !values[k]);

/** Turns the admin's plain text into safe HTML. */
export function renderPolicy(text, settings = getSettings()) {
  const values = valuesFrom(settings);
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  let para = [], list = [];
  const flushPara = () => { if (para.length) html.push(`<p>${para.map((l) => inline(l, values)).join('<br>')}</p>`); para = []; };
  const flushList = () => { if (list.length) html.push(`<ul>${list.map((l) => `<li>${inline(l, values)}</li>`).join('')}</ul>`); list = []; };
  for (const line0 of lines) {
    const line = line0.trim();
    if (!line) { flushPara(); flushList(); continue; }
    if (hidden(line, values)) continue;
    const h = /^#{2,3}\s+(.+)$/.exec(line);
    const li = /^[-*•]\s+(.+)$/.exec(line);
    if (h) { flushPara(); flushList(); html.push(`<h2>${inline(h[1], values)}</h2>`); }
    else if (li) { flushPara(); list.push(li[1]); }
    else { flushList(); para.push(line); }
  }
  flushPara(); flushList();
  return html.join('\n');
}

/** The saved policy (or the default), with its last-updated date (YYYY-MM-DD). */
export function getPolicy(key, settings = getSettings()) {
  const def = POLICIES[key];
  if (!def) return null;
  const saved = settings.policies?.[key];
  const custom = saved && typeof saved.text === 'string';
  return { key, title: def.title, page: def.page, text: custom ? saved.text : def.text, updatedAt: custom ? saved.updatedAt : (def.updated || DEFAULT_DATE), isDefault: !custom, defaultText: def.text };
}

const slToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
export function savePolicy(key, text) {
  const all = { ...(getSettings().policies || {}) };
  all[key] = { text, updatedAt: slToday() };
  saveSettings({ policies: all });
}
export function resetPolicy(key) {
  const all = { ...(getSettings().policies || {}) };
  delete all[key];
  saveSettings({ policies: all });
}

export const prettyDate = (ymd) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};
