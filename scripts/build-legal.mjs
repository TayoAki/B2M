// Writes docs/privacy.html and docs/terms.html from src/lib/legal.ts so the
// hosted pages (needed for App Store Connect) always match the in-app text.
// Run: EXPO_PUBLIC_SUPPORT_EMAIL=you@example.com node scripts/build-legal.mjs
import fs from 'node:fs';
import { privacy, terms } from '../src/lib/legal.ts';
import { config } from '../src/lib/config.ts';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const page = (title, sections) => `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · ${config.appName}</title>
<style>body{font:16px/1.6 -apple-system,system-ui,sans-serif;color:#14171F;background:#F6F3EE;max-width:680px;margin:0 auto;padding:32px 20px}h1{font:400 40px/1.1 Georgia,serif}h2{font-size:18px;margin-top:32px}small{color:#767B85}</style>
<h1>${title}</h1><small>${config.appName} · Last updated ${config.policyUpdated}</small>
${sections.map((s) => `<h2>${esc(s.title)}</h2>${s.body.map((p) => `<p>${esc(p)}</p>`).join('')}`).join('\n')}
</html>
`;
fs.mkdirSync('docs', { recursive: true });
fs.writeFileSync('docs/privacy.html', page('Privacy Policy', privacy));
fs.writeFileSync('docs/terms.html', page('Terms of Use', terms));
console.log('wrote docs/privacy.html, docs/terms.html');
