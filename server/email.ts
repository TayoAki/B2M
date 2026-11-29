/**
 * Sends the sign-in email through Resend when RESEND_API_KEY is set.
 * Without a key nothing is sent: the link is only logged, and with DEV_INBOX=1 (tests only)
 * it is kept in memory so a test can read it from /api/dev/inbox.
 */
const KEY = process.env.RESEND_API_KEY || '';
const FROM = process.env.EMAIL_FROM || 'Leftover <signin@leftover.app>';
export const DEV_INBOX = process.env.DEV_INBOX === '1' && process.env.NODE_ENV !== 'production';
export const emailReady = () => Boolean(KEY) || DEV_INBOX;

export const inbox: { to: string; url: string; code: string; at: number }[] = [];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export async function sendSignInEmail(to: string, url: string, code: string) {
  if (DEV_INBOX) {
    inbox.push({ to, url, code, at: Date.now() });
    if (inbox.length > 50) inbox.shift();
  }
  if (!KEY) {
    console.log(`[email] no RESEND_API_KEY, not sent to ${to.replace(/(.).*@/, '$1***@')}`);
    return;
  }
  const html = `<!doctype html><html><body style="margin:0;background:#F6F4EE;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#15150F">
  <div style="max-width:460px;margin:0 auto;padding:32px 24px">
    <p style="font-size:22px;font-weight:800;margin:0 0 12px">Sign in to Leftover</p>
    <p style="font-size:16px;line-height:1.5;margin:0 0 24px">Tap the button to sign in. The link and code work once and expire in 10 minutes.</p>
    <a href="${esc(url)}" style="display:inline-block;background:#15150F;color:#fff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 24px;border-radius:999px">Sign in</a>
    <p style="font-size:15px;line-height:1.5;margin:28px 0 6px">On another device? Type this code instead:</p>
    <p style="font-size:30px;font-weight:800;letter-spacing:6px;margin:0">${esc(code)}</p>
    <p style="font-size:13px;line-height:1.5;color:#6B6B5E;margin:28px 0 0">If you did not ask to sign in, you can ignore this email. Nobody can sign in without this email.</p>
  </div></body></html>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], subject: 'Your Leftover sign-in link', html, text: `Sign in to Leftover: ${url}\n\nOr type this code: ${code}\n\nThe link and code work once and expire in 10 minutes. If you did not ask for it, ignore this email.` }),
  });
  if (!res.ok) {
    console.error('[email] resend failed', res.status, (await res.text()).slice(0, 200));
    throw new Error('email failed');
  }
}

/** A plain notification email (for the admins), through the same Resend account. */
export const devMail: { to: string; subject: string; text: string; at: number }[] = [];
export async function sendEmail(to: string, subject: string, bodyHtml: string, text: string, headers?: Record<string, string>) {
  if (DEV_INBOX) {
    devMail.push({ to, subject, text, at: Date.now() });
    if (devMail.length > 100) devMail.shift();
  }
  if (!KEY) {
    console.log(`[email] no RESEND_API_KEY, "${subject}" not sent`);
    return;
  }
  const html = `<!doctype html><html><body style="margin:0;background:#F6F4EE;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#15150F"><div style="max-width:520px;margin:0 auto;padding:32px 24px">${bodyHtml}</div></body></html>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], subject, html, text, ...(headers ? { headers } : {}) }),
  });
  if (!res.ok) throw new Error(`resend ${res.status}`);
}
