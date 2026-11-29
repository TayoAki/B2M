import type { AdminUser } from './admin';
import { verifyOAuthQueryParams } from '@better-auth/oauth-provider';

/**
 * The pages an AI app opens when someone connects it: sign in with an email link (or the code in
 * the same email), then allow access. Also the small page the email link opens on a phone.
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function shell(title: string, body: string, script = '', wide = false) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Leftover</title><meta name="color-scheme" content="light dark"><meta name="robots" content="noindex">
<style>
:root{--bg:#F6F4EE;--card:#fff;--ink:#15150F;--sub:#6B6B5E;--line:#E4E1D6;--strong:#15150F;--on:#fff;--lime:#C8F169;--coral:#D8432F}
@media (prefers-color-scheme:dark){:root{--bg:#0F0F0B;--card:#1C1C17;--ink:#F3F1EA;--sub:#A3A397;--line:#2E2E26;--strong:#C8F169;--on:#15150F;--coral:#FF7B66}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px 16px}
main{width:100%;max-width:420px;background:var(--card);border:1px solid var(--line);border-radius:24px;padding:28px 24px}
.logo{display:flex;align-items:center;gap:10px;font-weight:800;font-size:18px;margin-bottom:20px}.dot{width:28px;height:28px;border-radius:9px;background:var(--lime);display:inline-flex;align-items:center;justify-content:center;color:#15150F;font-size:16px}
h1{font-size:24px;line-height:1.25;margin:0 0 8px}p{margin:0 0 16px;color:var(--sub)}
label{display:block;font-weight:700;font-size:14px;margin:0 0 6px}
input{width:100%;font:inherit;font-size:17px;padding:14px 16px;border-radius:14px;border:1.5px solid var(--line);background:var(--bg);color:var(--ink);outline:none}input:focus{border-color:var(--ink)}
button,.btn{display:flex;width:100%;align-items:center;justify-content:center;min-height:52px;margin-top:14px;border:0;border-radius:999px;background:var(--strong);color:var(--on);font:inherit;font-weight:700;font-size:16px;cursor:pointer;text-decoration:none}
button.ghost{background:transparent;color:var(--ink);border:1.5px solid var(--line)}button:disabled{opacity:.5;cursor:default}
.err{color:var(--coral);font-weight:600;margin:12px 0 0;min-height:1em}.small{font-size:13px}.hide{display:none}
ul{padding-left:20px;margin:0 0 16px}li{margin:4px 0}.code{letter-spacing:.3em;text-align:center;font-weight:700}
${wide ? 'body{display:block}main{max-width:1100px;margin:0 auto}' : ''}</style></head><body><main><div class="logo"><span class="dot">L</span>Leftover</div>${body}</main>${script ? `<script>${script}</script>` : ''}</body></html>`;
}

/** The authorize request to go back to once signed in, without the signature and the login prompt. */
export async function resumeUrl(search: string, secret: string) {
  const query = search.replace(/^\?/, '');
  if (!query || !(await verifyOAuthQueryParams(query, secret))) return null;
  const p = new URLSearchParams(query);
  for (const k of ['sig', 'exp', 'ba_iat', 'ba_pl', 'ba_param']) p.delete(k);
  const prompt = (p.get('prompt') || '').split(' ').filter((x) => x && x !== 'login');
  if (prompt.length) p.set('prompt', prompt.join(' '));
  else p.delete('prompt');
  return `/api/auth/oauth2/authorize?${p.toString()}`;
}

export function signInPage(resume: string | null, heading = 'Sign in to connect your AI', sub = 'Use the email you use in the Leftover app, so your AI sees your budget.') {
  if (!resume)
    return shell(
      'Link expired',
      `<h1>This sign-in link has expired</h1><p>Go back to your AI app and connect Leftover again.</p>`,
    );
  const body = `
<div id="ask"><h1>${esc(heading)}</h1>
<p>${esc(sub)}</p>
<form id="f"><label for="email">Email</label><input id="email" type="email" autocomplete="email" inputmode="email" required placeholder="you@example.com" autofocus>
<button id="go" type="submit">Email me a sign-in link</button><p class="err" id="err" role="alert"></p></form></div>
<div id="sent" class="hide"><h1>Check your email</h1>
<p>We sent a link to <b id="to"></b>. Open it on this device to carry on, or type the 6-digit code from the email here.</p>
<form id="c"><label for="code">Code</label><input id="code" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required placeholder="000000">
<button type="submit">Continue</button><p class="err" id="cerr" role="alert"></p></form>
<button class="ghost" id="again" type="button">Use a different email</button></div>`;
  const script = `
const resume=${JSON.stringify(resume)};const $=(i)=>document.getElementById(i);let email='';
$('f').onsubmit=async(e)=>{e.preventDefault();email=$('email').value.trim();$('go').disabled=true;$('err').textContent='';
try{const r=await fetch('/api/auth/sign-in/magic-link',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({email,callbackURL:resume})});
if(r.status===429)throw new Error('Too many tries. Wait a few minutes and try again.');if(!r.ok)throw new Error('Could not send the email. Check the address and try again.');
$('to').textContent=email;$('ask').classList.add('hide');$('sent').classList.remove('hide');$('code').focus();}catch(x){$('err').textContent=x.message}finally{$('go').disabled=false}};
$('c').onsubmit=async(e)=>{e.preventDefault();$('cerr').textContent='';
try{const r=await fetch('/api/signin/code',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,code:$('code').value.trim()})});const j=await r.json();
if(!r.ok)throw new Error(j.error||'That code did not work.');location.href='/api/auth/magic-link/verify?token='+encodeURIComponent(j.token)+'&callbackURL='+encodeURIComponent(resume);}catch(x){$('cerr').textContent=x.message}};
$('again').onclick=()=>{$('sent').classList.add('hide');$('ask').classList.remove('hide');$('email').focus()};`;
  return shell('Sign in', body, script);
}

export function consentPage() {
  const body = `
<h1 id="title">Allow access to your budget?</h1>
<p id="who">An AI app wants to connect to your Leftover account.</p>
<p>It will be able to:</p>
<ul><li>See what you can spend, your spending, bills, savings, debts and investments</li>
<li>Log spending for you, only if you turn that on in the app (Settings, Connect your AI)</li></ul>
<p class="small">You can disconnect it any time in the app. Signed in as <b id="me">you</b>.</p>
<button id="yes" type="button">Allow</button><button id="no" class="ghost" type="button">Don't allow</button><p class="err" id="err" role="alert"></p>`;
  const script = `
const $=(i)=>document.getElementById(i);const q=location.search.slice(1);const p=new URLSearchParams(q);
fetch('/api/auth/oauth2/public-client?client_id='+encodeURIComponent(p.get('client_id')||''),{credentials:'include'}).then(r=>r.ok?r.json():null).then(c=>{const n=c&&(c.client_name||c.name);if(n){$('title').textContent='Allow '+n+' to see your budget?';$('who').textContent=n+' wants to connect to your Leftover account.'}}).catch(()=>{});
fetch('/api/auth/get-session',{credentials:'include'}).then(r=>r.json()).then(s=>{if(s&&s.user)$('me').textContent=s.user.email}).catch(()=>{});
async function send(accept){$('yes').disabled=$('no').disabled=true;$('err').textContent='';
try{const r=await fetch('/api/auth/oauth2/consent',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({accept,oauth_query:q})});const j=await r.json();
if(j&&j.url){location.href=j.url;return}throw new Error((j&&(j.error_description||j.message))||'Something went wrong. Go back to your AI app and try again.')}catch(x){$('err').textContent=x.message;$('yes').disabled=$('no').disabled=false}}
$('yes').onclick=()=>send(true);$('no').onclick=()=>send(false);`;
  return shell('Allow access', body, script);
}

/** The email link on a phone: hand the token to the app. */
export function linkPage(token: string) {
  const app = `leftover://signin?token=${encodeURIComponent(token)}`;
  const body = `
<h1>Opening Leftover…</h1>
<p>If the app did not open, tap the button. On a computer? Open the email on your phone, or type the 6-digit code from the email into the app.</p>
<a class="btn" id="open" href="${esc(app)}">Open Leftover</a>
<a class="btn" style="background:transparent;color:var(--ink);border:1.5px solid var(--line)" href="/signin?token=${esc(encodeURIComponent(token))}">Sign in on the web instead</a>`;
  return shell('Sign in', body, `setTimeout(()=>{location.href=${JSON.stringify(app)}},50);`);
}

// ---- Admin ----


export const adminDeniedPage = (email: string) =>
  shell('Admin', `<h1>Not an admin account</h1><p>You are signed in as <b>${esc(email)}</b>, which is not on the admin list.</p>
<button id="out" type="button" class="ghost">Sign out</button>`, `document.getElementById('out').onclick=async()=>{await fetch('/api/auth/sign-out',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:'{}'});location.reload()}`);

export const adminEnrollPage = () =>
  shell('Admin', `<h1>Turn on two-step sign-in first</h1><p>The admin dashboard needs an authenticator app. In Leftover, go to Settings, then Account, then Two-step sign-in, and add an authenticator app with this same email. Then reload this page.</p>`);

export const adminMfaPage = () =>
  shell('Admin', `<h1>Enter your code</h1><p>Type the 6-digit code from your authenticator app, or a backup code.</p>
<form id="f"><label for="code">Code</label><input id="code" class="code" autocomplete="one-time-code" maxlength="12" required autofocus placeholder="000000">
<button type="submit">Open the dashboard</button><p class="err" id="err" role="alert"></p></form>`,
`const $=(i)=>document.getElementById(i);$('f').onsubmit=async(e)=>{e.preventDefault();$('err').textContent='';const code=$('code').value.trim();
const path=/^[0-9]{6}$/.test(code)?'/api/mfa/authenticator/verify':'/api/mfa/backup/verify';
try{const r=await fetch(path,{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({code})});const j=await r.json();
if(!r.ok)throw new Error(j.error||'That code did not work.');location.reload()}catch(x){$('err').textContent=x.message}}`);

const ago = (d: Date | null) => {
  if (!d) return '—';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 60) return `${Math.round(s / 86400)} days ago`;
  return new Date(d).toISOString().slice(0, 10);
};
const date = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : '—');

export function adminDashboard(me: string, data: { totals: Record<string, number>; days: { day: string; signups: number; seen: number }[]; users: AdminUser[] }, umamiUrl: string) {
  const t = data.totals;
  const tile = (label: string, value: number, note = '') =>
    `<div class="tile"><div class="tl">${esc(label)}</div><div class="tv">${value.toLocaleString('en-US')}</div>${note ? `<div class="tn">${esc(note)}</div>` : ''}</div>`;
  const max = Math.max(1, ...data.days.map((d) => Math.max(d.signups, d.seen)));
  const bars = data.days
    .map(
      (d) =>
        `<div class="bar" title="${esc(d.day)}: ${d.signups} sign-ups, ${d.seen} active"><span class="b1" style="height:${(d.seen / max) * 100}%"></span><span class="b2" style="height:${(d.signups / max) * 100}%"></span></div>`,
    )
    .join('');
  const pct = (n: number) => (t.users ? ` · ${Math.round((n / t.users) * 100)}%` : '');
  const rows = data.users
    .map(
      (u) => `<tr><td>${esc(u.email)}</td><td>${date(u.created)}</td><td>${ago(u.lastSignIn)}</td><td><b>${ago(u.lastSeen)}</b></td><td>${esc(u.platform || '—')}</td>
<td>${u.budget ? 'Yes' : '—'}</td><td>${u.bank ? `${u.bank}` : '—'}</td><td>${u.insights ? 'On' : '—'}</td><td>${u.mfa ? 'On' : '—'}</td></tr>`,
    )
    .join('');
  const body = `
<style>
.top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}.top p{margin:0}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:0 0 20px}
.tile{border:1px solid var(--line);border-radius:16px;padding:12px 14px}.tl{font-size:13px;color:var(--sub);font-weight:600}.tv{font-size:26px;font-weight:800}.tn{font-size:12px;color:var(--sub)}
h2{font-size:17px;margin:24px 0 8px}
.chart{display:flex;align-items:flex-end;gap:3px;height:120px;border-bottom:1px solid var(--line);padding-bottom:2px}
.bar{flex:1;height:100%;position:relative;display:flex;align-items:flex-end;justify-content:center}.bar span{position:absolute;bottom:0;border-radius:3px 3px 0 0}
.b1{left:0;right:0;background:var(--line)}.b2{left:25%;right:25%;background:var(--strong)}
.key{font-size:13px;color:var(--sub);margin:6px 0 0}.key i{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 4px 0 10px;vertical-align:-1px}
.scroll{overflow-x:auto;border:1px solid var(--line);border-radius:16px}
table{border-collapse:collapse;width:100%;font-size:14px;white-space:nowrap}th,td{text-align:left;padding:9px 12px;border-bottom:1px solid var(--line)}th{font-size:12px;color:var(--sub);text-transform:uppercase;letter-spacing:.04em;position:sticky;top:0;background:var(--card)}
tr:last-child td{border-bottom:0}
.links{display:flex;gap:8px;flex-wrap:wrap}.links a,.links button{width:auto;min-height:40px;margin:0;padding:0 16px;font-size:14px}
</style>
<div class="top"><div><h1 style="margin:0">Admin</h1><p class="small">Signed in as ${esc(me)}. Accounts only: people using Leftover without an account aren't on the server${umamiUrl ? ', so see Umami for all visits' : ''}.</p></div>
<div class="links">${umamiUrl ? `<a class="btn" href="${esc(umamiUrl)}" target="_blank" rel="noopener">Open Umami</a>` : ''}<button class="ghost" id="out" type="button">Sign out</button></div></div>
<div class="tiles">
${tile('Accounts', t.users)}${tile('New today', t.new1)}${tile('New, 7 days', t.new7)}${tile('New, 30 days', t.new30)}
${tile('Active today', t.active1)}${tile('Active, 7 days', t.active7, t.users ? `${Math.round((t.active7 / t.users) * 100)}% of accounts` : '')}${tile('Active, 30 days', t.active30)}
${tile('Budget synced', t.synced, pct(t.synced).slice(3))}${tile('Bank connected', t.bank, pct(t.bank).slice(3))}${tile('AI insights on', t.insights)}${tile('Two-step on', t.mfa)}
</div>
<h2>Last 30 days</h2>
<div class="chart">${bars}</div>
<p class="key"><i style="background:var(--strong)"></i>Sign-ups<i style="background:var(--line)"></i>Active accounts</p>
<h2>Accounts (${data.users.length.toLocaleString('en-US')}${t.users > data.users.length ? ` of ${t.users.toLocaleString('en-US')}` : ''}, most recent first)</h2>
<div class="scroll"><table><thead><tr><th>Email</th><th>Signed up</th><th>Last sign-in</th><th>Last used</th><th>Using on</th><th>Budget</th><th>Banks</th><th>Insights</th><th>Two-step</th></tr></thead>
<tbody>${rows || '<tr><td colspan="9">No accounts yet.</td></tr>'}</tbody></table></div>
<p class="small" style="margin-top:12px">"Last used" is the latest of: the app talking to the server, a budget sync, or a sign-in refresh. No amounts or bank details are shown here.</p>`;
  return shell('Admin', body, `document.getElementById('out').onclick=async()=>{await fetch('/api/auth/sign-out',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:'{}'});location.reload()}`, true);
}
