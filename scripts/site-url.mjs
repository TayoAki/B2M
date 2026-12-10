// Fills the web build's full address into its link-preview tags (they need absolute URLs).
// Run after `expo export`: uses EXPO_PUBLIC_WEB_URL, or the test address until the site has
// its own domain.
import fs from 'node:fs';

const url = (process.env.EXPO_PUBLIC_WEB_URL || 'https://web-production-abecc220.up.railway.app').replace(/\/$/, '');
const file = new URL('../dist/index.html', import.meta.url);
const html = fs.readFileSync(file, 'utf8');
fs.writeFileSync(file, html.replaceAll('__SITE_URL__', url));
console.log(`link previews point at ${url}`);
