/**
 * Checks every post in content/blog before it ships: front matter, title and description length,
 * internal links that point to real posts or tools, tool shortcodes that exist, a FAQ, and no raw HTML.
 * Run: npx tsx scripts/check-blog.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { faqOf, headingId, parseFile, PILLARS } from '../server/blog';
import { TOOLS } from '../server/tools';

const dir = path.join(__dirname, '..', 'content', 'blog');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
const slugs = new Set(files.map((f) => f.replace(/\.md$/, '')));
const toolPaths = new Set(['/tools', ...TOOLS.map((t) => t.path)]);
const toolIds = new Set(TOOLS.map((t) => t.id));
let problems = 0;
const inbound = new Map<string, number>();
const report: string[] = [];

for (const f of files) {
  const slug = f.replace(/\.md$/, '');
  const raw = fs.readFileSync(path.join(dir, f), 'utf8');
  const p = parseFile(raw, slug);
  const bad = (m: string) => {
    problems++;
    report.push(`  ${slug}: ${m}`);
  };
  if (!p) {
    bad('front matter missing title or date');
    continue;
  }
  if (p.title.length > 62) bad(`title is ${p.title.length} characters`);
  if (!p.description || p.description.length > 155) bad(`description is ${p.description.length} characters`);
  if (!(p.pillar in PILLARS)) bad(`unknown pillar ${p.pillar}`);
  if (/^# /m.test(p.body)) bad('has an H1');
  if (/<[a-z][^>]*>/i.test(p.body)) bad('has raw HTML');
  for (const m of p.body.matchAll(/\]\((\/[^)\s#]*)(#[^)]*)?\)/g)) {
    const href = m[1].replace(/\/$/, '');
    const b = href.match(/^\/blog\/([a-z0-9-]+)$/);
    if (b) {
      if (!slugs.has(b[1])) bad(`link to missing post ${href}`);
      else inbound.set(b[1], (inbound.get(b[1]) ?? 0) + 1);
    } else if (!toolPaths.has(href) && !['', '/blog', '/privacy', '/support'].includes(href)) bad(`link to unknown page ${href}`);
  }
  const ids = new Set([...p.body.matchAll(/^## (.+)$/gm)].map((m) => headingId(m[1])));
  for (const m of p.body.matchAll(/\]\(#([^)]+)\)/g)) if (!ids.has(m[1])) bad(`contents link #${m[1]} has no matching heading`);
  for (const m of p.body.matchAll(/\{\{tool:([a-z-]+)\}\}/g)) if (!toolIds.has(m[1])) bad(`unknown tool ${m[1]}`);
  if (p.kind !== 'page') {
    if (!/\{\{(calculator|tool:[a-z-]+)\}\}/.test(p.body)) bad('no tool shortcode');
    if (faqOf(p.body).length < 3) bad(`FAQ has ${faqOf(p.body).length} questions`);
    const words = p.body.split(/\s+/).length;
    if (words < (p.kind === 'guide' ? 1800 : 800)) bad(`only ${words} words`);
  }
}
for (const s of slugs) if (s !== 'editorial-policy' && !inbound.get(s)) {
  problems++;
  report.push(`  ${s}: no other post links to it`);
}
console.log(`${files.length} files checked`);
console.log(report.join('\n') || '  no problems');
process.exit(problems ? 1 : 0);
