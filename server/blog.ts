import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';
import { pool } from './db';
import { signupBox, SIGNUP_SCRIPT, toolCard, TOOLS } from './tools';

/**
 * The blog at /blog. Two kinds of post:
 * - Evergreen guides: Markdown files in content/blog, reviewed in the repo.
 * - Trending posts: drafted every day from the news (server/trends.ts), stored in Postgres, and
 *   published only after a person approves them in /admin/blog.
 * Pages are plain HTML with no JavaScript needed to read, plus a sitemap, RSS and structured data.
 */

export type Post = {
  slug: string;
  title: string;
  description: string;
  date: string; // YYYY-MM-DD, first published
  updated: string;
  pillar: string;
  tags: string[];
  body: string; // Markdown
  kind: 'guide' | 'post' | 'page' | 'news';
  origin: 'file' | 'db';
};

export const PILLARS: Record<string, string> = {
  paycheck: 'Paycheck budgeting',
  saving: 'Saving without feeling it',
  irregular: 'Irregular and gig income',
  debt: 'Debt and bills',
  together: 'Money together',
  news: 'In the news',
};

const AUTHOR = { name: 'Tayo', bio: 'Tayo built Leftover after years of budgeting paycheck to paycheck with spreadsheets that never matched real life.' };

const ROOT = path.resolve(__dirname, '..');
const CONTENT = path.join(ROOT, 'content', 'blog');

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const slugOk = (s: string) => /^[a-z0-9]+(?:-[a-z0-9]+){0,12}$/.test(s) && s.length <= 90;

/** Front matter: `key: value` lines between --- fences. Tags are comma-separated. */
export function parseFile(raw: string, slug: string): Post | null {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const meta: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"(.*)"$/, '$1');
  }
  if (!meta.title || !meta.date || meta.draft === 'true') return null;
  return {
    slug,
    title: meta.title,
    description: meta.description || '',
    date: meta.date,
    updated: meta.updated || meta.date,
    pillar: meta.pillar || 'paycheck',
    tags: (meta.tags || '').split(',').map((t) => t.trim()).filter(Boolean),
    body: m[2].trim(),
    kind: (meta.kind as Post['kind']) || 'post',
    origin: 'file',
  };
}

let filePosts: Post[] | null = null;
function loadFiles(): Post[] {
  if (filePosts) return filePosts;
  const out: Post[] = [];
  if (fs.existsSync(CONTENT)) {
    for (const f of fs.readdirSync(CONTENT)) {
      if (!f.endsWith('.md')) continue;
      const slug = f.replace(/\.md$/, '');
      if (!slugOk(slug)) continue;
      const p = parseFile(fs.readFileSync(path.join(CONTENT, f), 'utf8'), slug);
      if (p) out.push(p);
    }
  }
  filePosts = out;
  return out;
}

// ---- Trending posts in the database ----

export async function ensureBlogTables() {
  if (!pool) return;
  await pool.query(`
    create table if not exists blog_post (
      slug text primary key,
      title text not null,
      description text not null default '',
      body text not null,
      pillar text not null default 'news',
      tags text[] not null default '{}',
      status text not null default 'draft',
      topic text,
      why_now text,
      video_hook text,
      sources jsonb not null default '[]',
      created_at timestamptz not null default now(),
      published_at timestamptz,
      updated_at timestamptz not null default now()
    );
    create table if not exists blog_run (day text primary key, at timestamptz not null default now(), drafts integer not null default 0, note text);
  `);
}

export type DbPost = {
  slug: string;
  title: string;
  description: string;
  body: string;
  pillar: string;
  tags: string[];
  status: 'draft' | 'published' | 'rejected';
  topic: string | null;
  why_now: string | null;
  video_hook: string | null;
  sources: { title: string; url: string }[];
  created_at: Date;
  published_at: Date | null;
  updated_at: Date;
};

const day = (d: Date) => new Date(d).toISOString().slice(0, 10);
const fromDb = (r: DbPost): Post => ({
  slug: r.slug,
  title: r.title,
  description: r.description,
  date: day(r.published_at ?? r.created_at),
  updated: day(r.updated_at),
  pillar: r.pillar in PILLARS ? r.pillar : 'news',
  tags: r.tags,
  body: r.body + (r.sources.length ? `\n\n## Sources\n\n${r.sources.map((s) => `- [${s.title.replace(/[[\]]/g, '')}](${s.url})`).join('\n')}` : ''),
  kind: r.topic === 'teardown' ? 'post' : 'news',
  origin: 'db',
});

async function dbPublished(): Promise<Post[]> {
  if (!pool) return [];
  const r = await pool.query(`select * from blog_post where status = 'published' order by published_at desc limit 500`);
  return r.rows.map(fromDb);
}

export async function allPosts(): Promise<Post[]> {
  const files = loadFiles();
  const taken = new Set(files.map((p) => p.slug));
  const db = (await dbPublished().catch(() => [])).filter((p) => !taken.has(p.slug));
  return [...files, ...db].sort((a, b) => (a.date < b.date ? 1 : -1));
}

export async function getPost(slug: string) {
  return (await allPosts()).find((p) => p.slug === slug) ?? null;
}

export async function getDbPost(slug: string): Promise<DbPost | null> {
  if (!pool) return null;
  return (await pool.query('select * from blog_post where slug = $1', [slug])).rows[0] ?? null;
}

export async function listDbPosts() {
  if (!pool) return [];
  return (await pool.query(`select * from blog_post order by (status = 'draft') desc, created_at desc limit 200`)).rows as DbPost[];
}

export async function usedSlugs() {
  const s = new Set(loadFiles().map((p) => p.slug));
  if (pool) for (const r of (await pool.query('select slug from blog_post')).rows) s.add(r.slug);
  return s;
}

// ---- Rendering ----

/** GitHub-style heading anchor: lowercase, punctuation dropped, spaces to hyphens. */
export const headingId = (text: string) => text.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^a-z0-9 _-]/g, '').trim().replace(/ /g, '-');

/** Markdown to HTML. Raw HTML in Markdown is dropped (drafts come from an AI reading the news). */
export function md(body: string) {
  const renderer = new marked.Renderer();
  renderer.html = () => '';
  renderer.link = ({ href, text }) => {
    const safe = /^(https?:\/\/|\/|#|mailto:)/i.test(href) ? href : '#';
    const external = /^https?:\/\//i.test(safe) && !safe.startsWith(SITE());
    return `<a href="${esc(safe)}"${external ? ' rel="nofollow noopener" target="_blank"' : ''}>${text}</a>`;
  };
  // ## headings get ids, so a guide's contents line can link to its sections (#which-bills).
  renderer.heading = function ({ tokens, depth, text }) {
    const id = headingId(text);
    return `<h${depth}${depth === 2 ? ` id="${id}"` : ''}>${this.parser.parseInline(tokens)}</h${depth}>`;
  };
  const withCta = body.replace(/^[ \t]*\{\{calculator\}\}[ \t]*$/gm, '\n\nLEFTOVERTOOL-daily-spending\n\n').replace(/^[ \t]*\{\{tool:([a-z-]+)\}\}[ \t]*$/gm, '\n\nLEFTOVERTOOL-$1\n\n');
  const html = marked.parse(withCta, { renderer, async: false, gfm: true }) as string;
  return html.replace(/<p>LEFTOVERTOOL-([a-z-]+)<\/p>/g, (_, id: string) => toolCard(id));
}

/** Questions from a "## FAQ" section with "### question" headings, for FAQ structured data. */
export function faqOf(body: string) {
  const sec = body.split(/^## FAQ\s*$/m)[1];
  if (!sec) return [];
  const part = sec.split(/^## /m)[0];
  return [...part.matchAll(/^### (.+)\n+([\s\S]*?)(?=^### |\s*$(?![\s\S]))/gm)].map((m) => ({ q: m[1].trim(), a: m[2].trim().replace(/\s+/g, ' ') })).filter((f) => f.q && f.a);
}

export const SITE = () => (process.env.BETTER_AUTH_URL || 'https://budget.hireshelby.com').replace(/\/$/, '');

const ldJson = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

/** Each pillar's accent, used on chips and card edges (dark text on all of them, in both themes). */
export const PILLAR_COLOR: Record<string, string> = { paycheck: '#C8F169', saving: '#9EE6CF', irregular: '#FFD27A', debt: '#FFB4A6', together: '#CDBDFF', news: '#A9D8FF' };
const chip = (pillar: string) => `<a class="chip" href="/blog#${esc(pillar)}" style="--c:${PILLAR_COLOR[pillar] || '#C8F169'}">${esc(PILLARS[pillar] || '')}</a>`;

export function shell(o: { title: string; description: string; path: string; body: string; head?: string; script?: string; noindex?: boolean; type?: string; wide?: boolean }) {
  const url = SITE() + o.path;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(o.title)}</title><meta name="description" content="${esc(o.description)}"><link rel="canonical" href="${esc(url)}">
<meta property="og:title" content="${esc(o.title)}"><meta property="og:description" content="${esc(o.description)}"><meta property="og:url" content="${esc(url)}"><meta property="og:type" content="${o.type || 'website'}"><meta property="og:site_name" content="Leftover"><meta name="twitter:card" content="summary">
${o.noindex ? '<meta name="robots" content="noindex">' : ''}<meta name="color-scheme" content="light dark"><meta name="theme-color" content="#F6F4EE"><link rel="alternate" type="application/rss+xml" title="Leftover blog" href="/rss.xml"><link rel="icon" href="/favicon.ico">
<style>
:root{--bg:#F6F4EE;--card:#fff;--soft:#EFECE2;--ink:#15150F;--sub:#5F5F53;--line:#E4E1D6;--strong:#15150F;--on:#fff;--lime:#C8F169;--link:#3B5B00;--shadow:0 1px 2px rgba(21,21,15,.04),0 8px 24px rgba(21,21,15,.06)}
@media (prefers-color-scheme:dark){:root{--bg:#0F0F0B;--card:#1C1C17;--soft:#23231C;--ink:#F3F1EA;--sub:#A3A397;--line:#2E2E26;--strong:#C8F169;--on:#15150F;--link:#C8F169;--shadow:none}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;scroll-behavior:smooth;scroll-padding-top:84px}body{margin:0;background:var(--bg);color:var(--ink);font:18px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",sans-serif}
a{color:var(--link);text-underline-offset:3px}.wrap{max-width:${o.wide ? 1160 : 760}px;margin:0 auto;padding:0 16px}
.top{position:sticky;top:0;z-index:5;background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:saturate(1.4) blur(10px);-webkit-backdrop-filter:saturate(1.4) blur(10px);border-bottom:1px solid var(--line)}
.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:12px;height:64px;max-width:1160px}
.logo{display:flex;align-items:center;gap:10px;font-weight:800;font-size:19px;color:var(--ink);text-decoration:none}.dot{width:32px;height:32px;border-radius:10px;background:var(--lime);display:inline-flex;align-items:center;justify-content:center;color:#15150F;font-size:16px;font-weight:900}
nav{display:flex;align-items:center;gap:18px;font-size:15px;font-weight:650}nav a{color:var(--ink);text-decoration:none}nav a:hover{color:var(--link)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 22px;border-radius:999px;background:var(--strong);color:var(--on)!important;font-weight:750;font-size:16px;text-decoration:none;border:0;cursor:pointer;font-family:inherit;transition:transform .12s}.btn:hover{transform:translateY(-1px)}
nav .btn{min-height:40px;padding:0 16px;font-size:14px}
h1{font-size:clamp(32px,5.2vw,50px);line-height:1.08;margin:14px 0 14px;letter-spacing:-.02em;font-weight:850}h2{font-size:clamp(24px,3vw,29px);line-height:1.22;margin:48px 0 12px;letter-spacing:-.01em;font-weight:800}h3{font-size:20px;line-height:1.3;margin:30px 0 6px}
p,li{color:var(--ink)}li{margin:4px 0}.sub,.meta{color:var(--sub)}
.chip{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:800;color:#15150F;background:var(--c);padding:4px 12px;border-radius:999px;text-decoration:none;letter-spacing:.01em}
.crumbs{font-size:14px;color:var(--sub);margin:28px 0 14px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}.crumbs a{color:var(--sub);text-decoration:none}.crumbs a:hover{color:var(--ink)}
.lead{font-size:clamp(19px,2.2vw,22px);line-height:1.5;color:var(--sub);margin:0 0 22px;max-width:680px}
.byline{display:flex;align-items:center;gap:12px;font-size:15px;color:var(--sub);padding:16px 0 24px;border-bottom:1px solid var(--line);margin-bottom:8px}
.avatar{width:40px;height:40px;border-radius:50%;background:var(--strong);color:var(--on);display:inline-flex;align-items:center;justify-content:center;font-weight:800;flex:none}.byline b{color:var(--ink)}
.answer{background:var(--card);border:1px solid var(--line);border-left:6px solid var(--c,#C8F169);border-radius:18px;padding:18px 22px;margin:28px 0;box-shadow:var(--shadow)}.answer .lbl{font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--sub)}.answer p{margin:6px 0 0;font-size:19px}
.layout{display:grid;grid-template-columns:minmax(0,720px) 280px;gap:56px;justify-content:center}
.side{position:sticky;top:88px;align-self:start;max-height:calc(100vh - 110px);overflow:auto;padding-top:28px}
.toc{display:block;font-size:15px}.toc b{display:block;font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--sub);margin-bottom:10px}.toc ol{list-style:none;margin:0;padding:0;border-left:2px solid var(--line)}
.toc li{margin:0}.toc a{display:block;padding:6px 0 6px 14px;margin-left:-2px;border-left:2px solid transparent;color:var(--sub);text-decoration:none;line-height:1.35}.toc a:hover{color:var(--ink)}.toc a.on{color:var(--ink);border-left-color:var(--ink);font-weight:700}
.mtoc{display:none;background:var(--card);border:1px solid var(--line);border-radius:16px;margin:20px 0;padding:0 18px}.mtoc summary{cursor:pointer;font-weight:750;padding:14px 0;list-style:none}.mtoc summary::after{content:"＋";float:right;color:var(--sub)}.mtoc[open] summary::after{content:"－"}.mtoc ol{margin:0 0 14px;padding-left:20px}.mtoc li{font-size:16px}
.side .mini{margin-top:24px;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px}.side .mini p{font-size:14px;margin:6px 0 12px;color:var(--sub)}.side .mini .btn{min-height:40px;font-size:14px;width:100%}
article img{max-width:100%;border-radius:14px}
.tablewrap{overflow-x:auto;margin:20px 0;border:1px solid var(--line);border-radius:16px;background:var(--card)}table{border-collapse:collapse;width:100%;font-size:16px}th,td{padding:11px 14px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}th{background:var(--soft);font-size:14px;font-weight:800}tr:last-child td{border-bottom:0}td:not(:first-child),th:not(:first-child){font-variant-numeric:tabular-nums}
blockquote{margin:22px 0;padding:14px 20px;border-left:5px solid var(--lime);background:var(--card);border-radius:0 16px 16px 0}blockquote p{margin:4px 0}
article ul,article ol{padding-left:24px}article strong{font-weight:750}article hr{border:0;border-top:1px solid var(--line);margin:36px 0}
.faq details{border:1px solid var(--line);background:var(--card);border-radius:16px;margin:10px 0;padding:0 18px}.faq summary{cursor:pointer;font-weight:750;font-size:18px;padding:16px 28px 16px 0;list-style:none;position:relative}.faq summary::after{content:"＋";position:absolute;right:0;top:16px;color:var(--sub)}.faq details[open] summary::after{content:"－"}.faq details>div{padding:0 0 12px}
.sources{font-size:15px;color:var(--sub)}.sources a{color:var(--sub)}
.cta{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:22px;margin:32px 0;box-shadow:var(--shadow)}.cta>b{font-size:19px}.cta p{margin:6px 0 16px;color:var(--sub)}
.cta.dark{background:var(--strong);border-color:var(--strong);color:var(--on)}.cta.dark p,.cta.dark b{color:var(--on)}.cta.dark p{opacity:.8}.cta.dark .btn{background:var(--lime);color:#15150F!important}
.cards{display:grid;gap:14px;margin:14px 0 28px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}
.card{display:flex;flex-direction:column;gap:6px;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:18px 20px;text-decoration:none;color:var(--ink);transition:transform .12s,box-shadow .12s;border-top:5px solid var(--c,var(--line))}.card:hover{transform:translateY(-2px);box-shadow:var(--shadow)}
.card b{font-size:18px;line-height:1.3}.card span{color:var(--sub);font-size:15px;line-height:1.5}.card small{font-size:13px;font-weight:700;color:var(--sub);margin-top:auto;padding-top:6px}
.card.big{grid-column:1/-1;padding:24px}.card.big b{font-size:24px}
.tag{display:inline-block;font-size:13px;font-weight:800;color:var(--sub);text-transform:uppercase;letter-spacing:.06em}
.hero{padding:40px 0 18px}.hero .lead{max-width:720px}.hero-grid{display:grid;grid-template-columns:1.25fr 1fr;gap:28px;align-items:center}
.pillars{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 0}
.section-h{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:52px 0 6px;scroll-margin-top:84px}.section-h h2{margin:0}.section-h p{margin:0;color:var(--sub);font-size:15px}
#progress{position:fixed;top:0;left:0;height:3px;width:0;background:var(--c,var(--lime));z-index:9}
footer{border-top:1px solid var(--line);margin-top:72px;padding:36px 0 48px;font-size:15px;color:var(--sub)}footer .wrap{max-width:1160px;display:grid;grid-template-columns:1.4fr repeat(3,1fr);gap:24px}footer b{color:var(--ink);display:block;margin-bottom:8px}footer a{color:var(--sub);text-decoration:none;display:block;padding:3px 0}footer a:hover{color:var(--ink)}
.sr{position:absolute;left:-9999px}.signup input{font:inherit;font-size:17px;padding:12px 16px;border-radius:999px;border:1.5px solid var(--line);background:var(--bg);color:var(--ink);min-height:48px}
@media (max-width:1000px){.layout{grid-template-columns:minmax(0,720px)}.side{display:none}.mtoc{display:block}.hero-grid{grid-template-columns:1fr}}
@media (max-width:640px){nav .hide-sm{display:none}body{font-size:17px}footer .wrap{grid-template-columns:1fr 1fr}.card.big b{font-size:20px}}
</style>${o.head || ''}</head><body>
<header class="top"><div class="wrap"><a class="logo" href="/blog"><span class="dot">L</span>Leftover</a><nav><a class="hide-sm" href="/blog">Guides</a><a class="hide-sm" href="/tools">Calculators</a><a class="btn" href="/?utm_source=blog&utm_medium=nav" data-umami-event="open_app_nav">Get my number</a></nav></div></header>
<main class="wrap">${o.body}</main>
<footer><div class="wrap"><div><b>Leftover</b>Get to payday with money left. Leftover is a planning tool, not financial advice.</div>
<div><b>Guides</b><a href="/blog/how-to-budget-by-paycheck">Budget by paycheck</a><a href="/blog/pay-yourself-first">Pay yourself first</a><a href="/blog/budget-when-your-pay-changes">When pay changes</a><a href="/blog/pay-off-debt-without-breaking-your-budget">Pay off debt</a><a href="/blog/budgeting-as-a-couple">Budget as a couple</a></div>
<div><b>Calculators</b>${TOOLS.map((t) => `<a href="${t.path}">${esc(t.name.replace(/ calculator$/, ''))}</a>`).join('')}</div>
<div><b>About</b><a href="/blog/editorial-policy">How we write and review</a><a href="/privacy">Privacy</a><a href="/support">Support</a><a href="/rss.xml">RSS</a></div></div></footer>
${o.script ? `<script>${o.script}</script>` : ''}</body></html>`;
}

const longDate = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const readMins = (body: string) => Math.max(1, Math.round(body.split(/\s+/).length / 230));

/** Shape the rendered body: pull out the short answer, drop hand-written contents lines, FAQ as accordions, small Sources. */
function shapeBody(html: string) {
  let body = html.replace(/<p><strong>In this (?:guide|post):?<\/strong>[\s\S]*?<\/p>\s*/i, '');
  let answer = '';
  const firstH2 = body.indexOf('<h2');
  const intro = firstH2 >= 0 ? body.slice(0, firstH2) : body;
  const m = intro.match(/^\s*(<p>[\s\S]*?<\/p>)/);
  if (m) {
    answer = m[1];
    body = body.replace(m[1], '');
  }
  body = body.replace(/<table>/g, '<div class="tablewrap"><table>').replace(/<\/table>/g, '</table></div>');
  // FAQ: each h3 and what follows it (up to the next h3 or h2) becomes a <details>.
  body = body.replace(/(<h2 id="faq">[\s\S]*?<\/h2>)([\s\S]*?)(?=<h2|$)/, (_, h: string, rest: string) => {
    const items = rest.split(/(?=<h3)/).filter((x) => x.trim());
    const out = items
      .map((it) => {
        const q = it.match(/^<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*)$/);
        return q ? `<details><summary>${q[1]}</summary><div>${q[2]}</div></details>` : it;
      })
      .join('');
    return `${h}<div class="faq">${out}</div>`;
  });
  body = body.replace(/(<h2 id="sources">[\s\S]*?<\/h2>)([\s\S]*?)(?=<h2|$)/, (_, h: string, rest: string) => `${h}<div class="sources">${rest}</div>`);
  const toc = [...body.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)].map((x) => ({ id: x[1], text: x[2].replace(/<[^>]+>/g, '') }));
  return { answer, body, toc };
}

const TOC_SCRIPT = `(function(){var bar=document.getElementById('progress'),art=document.querySelector('article');var links=[].slice.call(document.querySelectorAll('.toc a'));
var hs=links.map(function(a){return document.getElementById(a.getAttribute('href').slice(1))});
function on(){var r=art.getBoundingClientRect(),h=art.offsetHeight-innerHeight;bar.style.width=Math.max(0,Math.min(100,-r.top/h*100))+'%';
var cur=0;hs.forEach(function(h,i){if(h&&h.getBoundingClientRect().top<120)cur=i});links.forEach(function(a,i){a.classList.toggle('on',i===cur)})}
addEventListener('scroll',on,{passive:true});on();
document.querySelectorAll('.mtoc a').forEach(function(a){a.addEventListener('click',function(){a.closest('details').open=false})})})();`;

export function postPage(p: Post, related: Post[], preview = false) {
  const faq = faqOf(p.body);
  const pathName = `/blog/${p.slug}`;
  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': p.kind === 'news' ? 'NewsArticle' : 'Article',
      headline: p.title,
      description: p.description,
      datePublished: p.date,
      dateModified: p.updated,
      author: { '@type': 'Person', name: AUTHOR.name, url: SITE() + '/blog/editorial-policy' },
      publisher: { '@type': 'Organization', name: 'Leftover', url: SITE() },
      mainEntityOfPage: SITE() + pathName,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Guides', item: SITE() + '/blog' },
        { '@type': 'ListItem', position: 2, name: PILLARS[p.pillar] || 'Guides', item: SITE() + '/blog#' + p.pillar },
        { '@type': 'ListItem', position: 3, name: p.title, item: SITE() + pathName },
      ],
    },
    ...(faq.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }] : []),
  ];
  const isPage = p.kind === 'page';
  const color = PILLAR_COLOR[p.pillar] || '#C8F169';
  const { answer, body: shaped, toc } = shapeBody(md(p.body));
  if (isPage) {
    const body = `<article style="max-width:720px;margin:0 auto"><div class="crumbs"><a href="/blog">Guides</a></div><h1>${esc(p.title)}</h1>${answer}${shaped}</article>`;
    return shell({ title: `${p.title} | Leftover`, description: p.description, path: pathName, body, head: ldJson(ld), noindex: preview });
  }
  // t.text is already escaped HTML text (tags stripped), so it isn't escaped again.
  const tocList = toc.map((t) => `<li><a href="#${esc(t.id)}">${t.text}</a></li>`).join('');
  const body = `<div id="progress" style="--c:${color}"></div>
<div class="layout"><article style="--c:${color}">
<div class="crumbs"><a href="/blog">Guides</a><span>›</span>${chip(p.pillar)}</div>
<h1>${esc(p.title)}</h1>
<p class="lead">${esc(p.description)}</p>
<div class="byline"><span class="avatar">${esc(AUTHOR.name[0])}</span><span><b>${esc(AUTHOR.name)}</b>, founder of Leftover<br>${p.updated !== p.date ? `Updated ${longDate(p.updated)}` : longDate(p.date)} · ${readMins(p.body)} min read</span></div>
${answer ? `<div class="answer"><span class="lbl">The short answer</span>${answer}</div>` : ''}
${toc.length > 2 ? `<details class="mtoc"><summary>On this page</summary><ol>${tocList}</ol></details>` : ''}
${shaped}
<aside class="cta dark"><b>Know what you can spend today</b><p>Leftover turns your paycheck, bills and payday into one number: what's left to spend each day until you're paid again. Free, and it works in your browser.</p><a class="btn" href="/?utm_source=blog&utm_medium=post&utm_campaign=${esc(p.slug)}" data-umami-event="open_app_post">Get my daily number</a></aside>
${signupBox('post-' + p.slug)}
<div class="byline" style="border:0;border-top:1px solid var(--line);padding-top:20px"><span class="avatar">${esc(AUTHOR.name[0])}</span><span><b>About ${esc(AUTHOR.name)}.</b> ${esc(AUTHOR.bio)} <a href="/blog/editorial-policy">How we write and review</a>.</span></div>
</article>
<aside class="side">${toc.length > 2 ? `<nav class="toc" aria-label="On this page"><b>On this page</b><ol>${tocList}</ol></nav>` : ''}
<div class="mini"><b>Your daily number</b><p>See what you can spend each day until payday.</p><a class="btn" href="/tools/daily-spending-calculator" data-umami-event="side_calculator">Open the calculator</a></div></aside></div>
${related.length ? `<div class="section-h"><h2>Keep reading</h2></div><div class="cards">${related.map((r) => card(r)).join('')}</div>` : ''}`;
  return shell({ title: `${p.title} | Leftover`, description: p.description, path: pathName, body, head: ldJson(ld), noindex: preview, type: 'article', wide: true, script: SIGNUP_SCRIPT + TOC_SCRIPT });
}

const card = (p: Post, big = false) =>
  `<a class="card${big ? ' big' : ''}" href="/blog/${esc(p.slug)}" style="--c:${PILLAR_COLOR[p.pillar] || '#C8F169'}"><b>${esc(p.title)}</b><span>${esc(p.description)}</span><small>${p.kind === 'guide' ? 'Complete guide' : p.kind === 'news' ? 'In the news' : 'Guide'} · ${readMins(p.body)} min read</small></a>`;

export function relatedTo(p: Post, all: Post[]) {
  const others = all.filter((x) => x.slug !== p.slug && x.kind !== 'page');
  const guide = others.find((x) => x.kind === 'guide' && x.pillar === (p.pillar === 'news' ? 'paycheck' : p.pillar));
  const same = others.filter((x) => x !== guide && x.pillar === p.pillar);
  return [guide, ...same, ...others.filter((x) => x !== guide && !same.includes(x))].filter(Boolean).slice(0, 3) as Post[];
}

export function indexPage(all: Post[]) {
  const posts = all.filter((p) => p.kind !== 'page');
  const news = posts.filter((p) => p.kind === 'news').slice(0, 6);
  const groups = Object.entries(PILLARS)
    .filter(([k]) => k !== 'news')
    .map(([k, name]) => {
      const list = posts.filter((p) => p.pillar === k && p.kind !== 'news');
      const guide = list.find((p) => p.kind === 'guide');
      const rest = list.filter((p) => p !== guide);
      return list.length
        ? `<div class="section-h" id="${k}"><h2>${chip(k).replace('<a ', '<span ').replace('</a>', '</span>')} ${esc(name)}</h2><p>${list.length} guides</p></div><div class="cards">${guide ? card(guide, true) : ''}${rest.map((r) => card(r)).join('')}</div>`
        : '';
    })
    .join('');
  const body = `<section class="hero"><div class="hero-grid"><div>
<span class="tag">The Leftover guides</span>
<h1>Get to payday with money left.</h1>
<p class="lead">Plain, honest guides for people paid by the paycheck: what you can spend today, which bills come out of which check, how to save on a tight budget, and what to do when pay changes.</p>
<div class="pillars">${Object.keys(PILLARS).filter((k) => k !== 'news').map(chip).join('')}</div></div>
<aside class="cta dark" style="margin:0"><b>What can I spend today?</b><p>Put in your pay, how often you're paid and your bills. Get your daily number in under a minute. No account needed.</p><a class="btn" href="/tools/daily-spending-calculator" data-umami-event="hero_calculator">Find my daily number</a></aside></div></section>
<div class="section-h"><h2>Free calculators</h2><p><a href="/tools">See all</a></p></div>
<div class="cards">${TOOLS.map((t) => `<a class="card" href="${t.path}" style="--c:var(--ink)"><b>${esc(t.name)}</b><span>${esc(t.short)}</span><small>Free · no sign-up</small></a>`).join('')}</div>
<aside class="cta" style="display:flex;gap:18px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div><b>Get your paycheck torn down, free</b><p style="margin:4px 0 0">Share your pay and bills. We'll find what's leaking and show your daily number before and after, anonymously.</p></div><a class="btn" href="/share-your-paycheck" data-umami-event="share_paycheck_index">Share my paycheck</a></aside>
${news.length ? `<div class="section-h" id="news"><h2>In the news</h2><p>What this week's money news means for your paycheck</p></div><div class="cards">${news.map((n) => card(n)).join('')}</div>` : ''}
${groups}
${signupBox('blog-index')}`;
  return shell({ script: SIGNUP_SCRIPT, wide: true, title: 'Leftover guides: budgeting by paycheck, made simple', description: 'Guides and free calculators for budgeting by paycheck: what you can spend each day, biweekly budgets, saving, irregular income, debt and couples.', path: '/blog', body });
}

// ---- Feeds ----

export function sitemap(all: Post[]) {
  const urls = [
    { loc: '/', mod: '' },
    { loc: '/blog', mod: all[0]?.updated ?? '' },
    { loc: '/tools', mod: '' },
    { loc: '/share-your-paycheck', mod: '' },
    ...TOOLS.map((t) => ({ loc: t.path, mod: '' })),
    ...all.map((p) => ({ loc: `/blog/${p.slug}`, mod: p.updated })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `<url><loc>${esc(SITE() + u.loc)}</loc>${u.mod ? `<lastmod>${u.mod}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`;
}

export function rss(all: Post[]) {
  const items = all
    .filter((p) => p.kind !== 'page')
    .slice(0, 30)
    .map(
      (p) =>
        `<item><title>${esc(p.title)}</title><link>${esc(SITE())}/blog/${esc(p.slug)}</link><guid>${esc(SITE())}/blog/${esc(p.slug)}</guid><pubDate>${new Date(p.date + 'T12:00:00Z').toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Leftover blog</title><link>${esc(SITE())}/blog</link><description>Budgeting by the paycheck.</description>${items}</channel></rss>`;
}

export const robots = () => `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /oauth/\n\nSitemap: ${SITE()}/sitemap.xml\n`;
