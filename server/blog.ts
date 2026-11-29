import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';
import { pool } from './db';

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
  kind: 'news',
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

/** Markdown to HTML. Raw HTML in Markdown is dropped (drafts come from an AI reading the news). */
export function md(body: string) {
  const renderer = new marked.Renderer();
  renderer.html = () => '';
  renderer.link = ({ href, text }) => {
    const safe = /^(https?:\/\/|\/|#|mailto:)/i.test(href) ? href : '#';
    const external = /^https?:\/\//i.test(safe) && !safe.startsWith(SITE());
    return `<a href="${esc(safe)}"${external ? ' rel="nofollow noopener" target="_blank"' : ''}>${text}</a>`;
  };
  const withCta = body.replace(/^\{\{calculator\}\}$/gm, CALC_CARD_MARK);
  const html = marked.parse(withCta, { renderer, async: false, gfm: true }) as string;
  return html.replace(new RegExp(`<p>${CALC_CARD_MARK}</p>`, 'g'), calcCard());
}
const CALC_CARD_MARK = 'LEFTOVERCALCULATORCARD';
const calcCard = () =>
  `<aside class="cta"><b>See your own number</b><p>Put in your pay, how often you're paid and your bills, and see what you can spend each day.</p><a class="btn" href="/tools/daily-spending-calculator">Open the daily spending calculator</a></aside>`;

/** Questions from a "## FAQ" section with "### question" headings, for FAQ structured data. */
export function faqOf(body: string) {
  const sec = body.split(/^## FAQ\s*$/m)[1];
  if (!sec) return [];
  const part = sec.split(/^## /m)[0];
  return [...part.matchAll(/^### (.+)\n+([\s\S]*?)(?=^### |\s*$(?![\s\S]))/gm)].map((m) => ({ q: m[1].trim(), a: m[2].trim().replace(/\s+/g, ' ') })).filter((f) => f.q && f.a);
}

export const SITE = () => (process.env.BETTER_AUTH_URL || 'https://budget.hireshelby.com').replace(/\/$/, '');

const ldJson = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

export function shell(o: { title: string; description: string; path: string; body: string; head?: string; script?: string; noindex?: boolean; type?: string }) {
  const url = SITE() + o.path;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(o.title)}</title><meta name="description" content="${esc(o.description)}"><link rel="canonical" href="${esc(url)}">
<meta property="og:title" content="${esc(o.title)}"><meta property="og:description" content="${esc(o.description)}"><meta property="og:url" content="${esc(url)}"><meta property="og:type" content="${o.type || 'website'}"><meta property="og:site_name" content="Leftover"><meta name="twitter:card" content="summary">
${o.noindex ? '<meta name="robots" content="noindex">' : ''}<meta name="color-scheme" content="light dark"><link rel="alternate" type="application/rss+xml" title="Leftover blog" href="/rss.xml"><link rel="icon" href="/favicon.ico">
<style>
:root{--bg:#F6F4EE;--card:#fff;--ink:#15150F;--sub:#5F5F53;--line:#E4E1D6;--strong:#15150F;--on:#fff;--lime:#C8F169;--link:#3B5B00}
@media (prefers-color-scheme:dark){:root{--bg:#0F0F0B;--card:#1C1C17;--ink:#F3F1EA;--sub:#A3A397;--line:#2E2E26;--strong:#C8F169;--on:#15150F;--link:#C8F169}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--ink);font:18px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
a{color:var(--link)}header,footer,main{max-width:760px;margin:0 auto;padding:0 16px}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:18px;padding-bottom:18px}
.logo{display:flex;align-items:center;gap:10px;font-weight:800;font-size:19px;color:var(--ink);text-decoration:none}.dot{width:30px;height:30px;border-radius:9px;background:var(--lime);display:inline-flex;align-items:center;justify-content:center;color:#15150F;font-size:16px}
nav{display:flex;align-items:center;gap:16px;font-size:15px;font-weight:600}nav a{color:var(--ink);text-decoration:none}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 20px;border-radius:999px;background:var(--strong);color:var(--on)!important;font-weight:700;font-size:16px;text-decoration:none;border:0;cursor:pointer;font-family:inherit}
nav .btn{min-height:38px;padding:0 14px;font-size:14px}
h1{font-size:clamp(30px,5vw,42px);line-height:1.15;margin:12px 0 12px;letter-spacing:-.01em}h2{font-size:26px;line-height:1.25;margin:40px 0 10px}h3{font-size:20px;margin:28px 0 6px}
p,li{color:var(--ink)}.sub,.meta{color:var(--sub)}.meta{font-size:15px;margin:0 0 28px}
article img{max-width:100%}table{border-collapse:collapse;width:100%;font-size:16px;margin:16px 0}th,td{border-bottom:1px solid var(--line);padding:8px 10px;text-align:left}
.tablewrap{overflow-x:auto}blockquote{margin:16px 0;padding:4px 18px;border-left:4px solid var(--lime);background:var(--card);border-radius:0 12px 12px 0}
.cta{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:20px;margin:28px 0}.cta p{margin:6px 0 14px;color:var(--sub)}
.cards{display:grid;gap:12px;margin:12px 0 28px}.card{display:block;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px 18px;text-decoration:none;color:var(--ink)}
.card b{display:block;font-size:19px;line-height:1.3}.card span{color:var(--sub);font-size:15px}
.tag{display:inline-block;font-size:13px;font-weight:700;color:var(--sub);text-transform:uppercase;letter-spacing:.05em}
footer{border-top:1px solid var(--line);margin-top:56px;padding-top:20px;padding-bottom:40px;font-size:14px;color:var(--sub)}footer a{color:var(--sub)}
@media (max-width:520px){nav .hide-sm{display:none}body{font-size:17px}}
</style>${o.head || ''}</head><body>
<header><a class="logo" href="/blog"><span class="dot">L</span>Leftover</a><nav><a class="hide-sm" href="/blog">Blog</a><a class="hide-sm" href="/tools/daily-spending-calculator">Calculator</a><a class="btn" href="/" data-umami-event="open_app_nav">Open Leftover</a></nav></header>
<main>${o.body}</main>
<footer><p>Leftover is a planning tool, not financial advice. <a href="/blog/editorial-policy">How we write and review</a> · <a href="/privacy">Privacy</a> · <a href="/rss.xml">RSS</a></p></footer>
${o.script ? `<script>${o.script}</script>` : ''}</body></html>`;
}

const longDate = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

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
      author: { '@type': 'Person', name: AUTHOR.name },
      publisher: { '@type': 'Organization', name: 'Leftover', url: SITE() },
      mainEntityOfPage: SITE() + pathName,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Blog', item: SITE() + '/blog' },
        { '@type': 'ListItem', position: 2, name: p.title, item: SITE() + pathName },
      ],
    },
    ...(faq.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }] : []),
  ];
  const isPage = p.kind === 'page';
  const body = `<article>
${isPage ? '' : `<span class="tag">${esc(PILLARS[p.pillar] || '')}</span>`}
<h1>${esc(p.title)}</h1>
${isPage ? '' : `<p class="meta">By ${esc(AUTHOR.name)} · ${p.updated !== p.date ? `Updated ${longDate(p.updated)}` : longDate(p.date)}</p>`}
${md(p.body).replace(/<table>/g, '<div class="tablewrap"><table>').replace(/<\/table>/g, '</table></div>')}
</article>
${isPage ? '' : `<aside class="cta"><b>Know what you can spend today</b><p>Leftover turns your paycheck, bills and payday into one number: what's left to spend each day until you're paid again. Free, and it works in your browser.</p><a class="btn" href="/?utm_source=blog&utm_medium=post&utm_campaign=${esc(p.slug)}" data-umami-event="open_app_post">Get my daily number</a></aside>
<p class="sub" style="font-size:15px"><b>About the author.</b> ${esc(AUTHOR.bio)}</p>`}
${related.length ? `<h2>Keep reading</h2><div class="cards">${related.map(card).join('')}</div>` : ''}`;
  return shell({ title: `${p.title} | Leftover`, description: p.description, path: pathName, body, head: ldJson(ld), noindex: preview, type: 'article' });
}

const card = (p: Post) => `<a class="card" href="/blog/${esc(p.slug)}"><b>${esc(p.title)}</b><span>${esc(p.description)}</span></a>`;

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
      const list = posts.filter((p) => p.pillar === k && p.kind !== 'news').sort((a, b) => (a.kind === 'guide' ? -1 : b.kind === 'guide' ? 1 : 0));
      return list.length ? `<h2>${esc(name)}</h2><div class="cards">${list.map(card).join('')}</div>` : '';
    })
    .join('');
  const body = `<h1>Budgeting for people paid by the paycheck</h1>
<p class="sub">Plain guides to making each paycheck last until the next one: what you can spend today, which bills come out of which check, and what to do when pay changes.</p>
${calcCard()}
${news.length ? `<h2>In the news</h2><div class="cards">${news.map(card).join('')}</div>` : ''}
${groups}`;
  return shell({ title: 'Leftover blog: paycheck budgeting, made simple', description: 'Guides and calculators for budgeting by paycheck: what you can spend each day, biweekly budgets, bills and irregular income.', path: '/blog', body });
}

// ---- The daily spending calculator ----

export function calculatorPage() {
  const body = `<span class="tag">Free calculator</span>
<h1>Daily spending calculator</h1>
<p class="sub">How much can you spend a day? Put in your take-home pay, how often you're paid, your monthly bills and what you save. You'll see what's left for each day and each week.</p>
<form id="calc" class="cta" style="display:grid;gap:14px">
<label>Take-home pay per paycheck ($)<input id="pay" inputmode="decimal" required placeholder="1,600" autocomplete="off"></label>
<label>How often you're paid<select id="freq"><option value="52">Every week</option><option value="26" selected>Every two weeks</option><option value="24">Twice a month</option><option value="12">Once a month</option></select></label>
<label>Bills per month: rent, phone, insurance, subscriptions, minimum debt payments ($)<input id="bills" inputmode="decimal" required placeholder="1,900" autocomplete="off"></label>
<label>Saving per paycheck ($, optional)<input id="save" inputmode="decimal" placeholder="100" autocomplete="off"></label>
<button class="btn" type="submit">Show my daily number</button>
</form>
<div id="out" class="cta" hidden aria-live="polite"></div>
<h2>How it works</h2>
<p>Each paycheck has to cover the days until the next one. The calculator works out what one paycheck needs to set aside for bills and saving, then splits what's left across the days the paycheck has to last.</p>
<ol><li><b>Bills per paycheck</b> = monthly bills × 12 ÷ paychecks a year.</li><li><b>Left to spend</b> = pay − bills per paycheck − saving.</li><li><b>Per day</b> = left to spend ÷ days between paychecks (365 ÷ paychecks a year).</li></ol>
<p>Spending money means everything that isn't a fixed bill: groceries, gas, eating out, shopping, fun. If you spend less than your daily number today, the difference is there for tomorrow.</p>
<p>Want the number to follow you, with your real payday and bills on the right dates? <a href="/blog/how-to-budget-by-paycheck">Read the full guide to budgeting by paycheck</a>.</p>
<style>label{display:grid;gap:6px;font-weight:700;font-size:15px}input,select{font:inherit;font-weight:400;font-size:17px;padding:12px 14px;border-radius:12px;border:1.5px solid var(--line);background:var(--bg);color:var(--ink);width:100%}.big{font-size:44px;font-weight:800;line-height:1.1;margin:4px 0}</style>`;
  const script = `
const $=(i)=>document.getElementById(i);const num=(v)=>{const n=parseFloat(String(v).replace(/[^0-9.]/g,''));return isFinite(n)?n:0};
const fmt=(n)=>'$'+Math.round(n).toLocaleString('en-US');let tracked=false;
$('calc').onsubmit=(e)=>{e.preventDefault();const pay=num($('pay').value),per=num($('freq').value),bills=num($('bills').value),save=num($('save').value);
const billsPer=bills*12/per,left=pay-billsPer-save,days=365/per,daily=left/days;const out=$('out');out.hidden=false;
if(!pay){out.innerHTML='<b>Add your take-home pay to see your number.</b>';return}
if(left<=0){out.innerHTML='<b>Your bills and saving are more than one paycheck covers</b><p>Each paycheck needs '+fmt(billsPer)+' for bills'+(save?' and '+fmt(save)+' for saving':'')+', but brings in '+fmt(pay)+'. Try lowering saving for now, or see which bills you can move to a different paycheck.</p><a class="btn" href="/blog/how-to-budget-by-paycheck">How to budget by paycheck</a>';}
else{out.innerHTML='<span class="tag">You can spend about</span><div class="big">'+fmt(daily)+' a day</div><p>That\\'s '+fmt(daily*7)+' a week, or '+fmt(left)+' each paycheck after '+fmt(billsPer)+' for bills'+(save?' and '+fmt(save)+' saved':'')+'.</p><p>Leftover keeps this number up to date as you spend, counts down to payday and moves unspent money to tomorrow.</p><a class="btn" id="keep" href="/?utm_source=calculator&utm_medium=tool&utm_campaign=daily-spending">Keep this number in Leftover</a>';
$('keep').onclick=()=>{try{window.umami&&umami.track('keep_number')}catch(x){}}}
if(!tracked){tracked=true;try{window.umami&&umami.track('calculator_used')}catch(x){}}};`;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Daily spending calculator',
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Any',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    url: SITE() + '/tools/daily-spending-calculator',
  };
  return shell({
    title: 'Daily spending calculator: how much can I spend a day? | Leftover',
    description: 'Free daily spending calculator. Enter your take-home pay, pay frequency and bills to see how much you can spend per day and per week.',
    path: '/tools/daily-spending-calculator',
    body,
    script,
    head: ldJson(ld),
  });
}

// ---- Feeds ----

export function sitemap(all: Post[]) {
  const urls = [
    { loc: '/', mod: '' },
    { loc: '/blog', mod: all[0]?.updated ?? '' },
    { loc: '/tools/daily-spending-calculator', mod: '' },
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
