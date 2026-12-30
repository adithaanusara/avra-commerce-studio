import nodemailer from 'nodemailer';
import { config } from './config.js';

let transport = null;

/** True when the server can send email (SMTP set in .env, or the dev console log). */
export const mailReady = () => config.mail.enabled || config.mail.devLog;

export async function sendMail({ to, subject, text, html, attachments, replyTo }) {
  if (config.mail.devLog && !config.mail.enabled) {
    console.log(`[mail:dev] to=${to} subject=${subject}${attachments?.length ? ` attachments=${attachments.map((a) => a.filename).join(',')}` : ''}\n${text}`);
    return;
  }
  if (!config.mail.enabled) throw new Error('Email is not set up on the server.');
  transport ||= nodemailer.createTransport({
    host: config.mail.host, port: config.mail.port, secure: config.mail.port === 465,
    auth: { user: config.mail.user, pass: config.mail.pass },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
  });
  await transport.sendMail({ from: config.mail.from, to, subject, text, html, ...(replyTo ? { replyTo } : {}), ...(attachments ? { attachments } : {}) });
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Simple branded email body. `lines` are plain text paragraphs; `code` is shown large. */
export function brandedMail({ title, lines = [], code, link, note }) {
  const text = [title, '', ...lines, ...(code ? ['', `Code: ${code}`] : []), ...(link ? ['', link.url] : []), '', '— TUUTOO Clothing'].join('\n');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#141414">
  <p style="font-size:20px;font-weight:700;letter-spacing:.14em;margin:0 0 4px">TUUTOO</p>
  <p style="font-size:11px;letter-spacing:.22em;color:#7a7a76;margin:0 0 24px">CLOTHING · ADMIN</p>
  <h1 style="font-size:18px;margin:0 0 12px">${esc(title)}</h1>
  ${lines.map((l) => `<p style="font-size:14px;line-height:1.55;margin:0 0 12px">${esc(l)}</p>`).join('')}
  ${code ? `<p style="font-size:32px;font-weight:700;letter-spacing:.3em;background:#fff6d6;border-left:4px solid #ffcc2c;padding:14px 18px;margin:18px 0">${esc(code)}</p>` : ''}
  ${link ? `<p style="margin:22px 0"><a href="${esc(link.url)}" style="display:inline-block;background:#141414;color:#fff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:8px">${esc(link.label)}</a></p>
  <p style="font-size:12px;color:#7a7a76;word-break:break-all;margin:0 0 12px">${esc(link.url)}</p>` : ''}
  <p style="font-size:12px;color:#7a7a76;margin-top:24px">${esc(note || 'If you did not ask for this, someone may know your admin password. Sign in and change it now.')}</p>
</div>`;
  return { text, html };
}
