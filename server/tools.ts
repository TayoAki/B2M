import { esc, shell, SITE } from './blog';

/**
 * Free calculators at /tools/... Each works with no account and no JavaScript framework, shows its
 * math, and ends with two quiet next steps: keep the number in Leftover, or get the 7-day email course.
 */

export type Tool = { id: string; path: string; name: string; short: string; title: string; description: string; guide: string };

export const TOOLS: Tool[] = [
  {
    id: 'daily-spending',
    path: '/tools/daily-spending-calculator',
    name: 'Daily spending calculator',
    short: 'What you can spend each day until payday, after bills and saving.',
    title: 'Daily spending calculator: how much can I spend a day?',
    description: 'Free daily spending calculator. Enter your take-home pay, pay frequency and bills to see how much you can spend per day and per week.',
    guide: 'how-to-budget-by-paycheck',
  },
  {
    id: 'savings-goal',
    path: '/tools/savings-goal-calculator',
    name: 'Savings goal calculator',
    short: 'The date you reach a goal saving a set amount each paycheck, or what to save to hit a date.',
    title: 'Savings goal calculator: how long to save, per paycheck',
    description: 'Free savings goal calculator by paycheck. See when you reach your goal, or how much to save each paycheck to reach it by a date.',
    guide: 'pay-yourself-first',
  },
  {
    id: 'lean-month',
    path: '/tools/lean-month-calculator',
    name: 'Lean month calculator',
    short: 'For pay that changes: the baseline to budget on and the buffer to aim for.',
    title: 'Irregular income budget calculator (lean month method)',
    description: 'Budget on a variable income: enter your recent monthly pay and essentials to get a baseline to budget on and a buffer target.',
    guide: 'budget-when-your-pay-changes',
  },
  {
    id: 'debt-free',
    path: '/tools/debt-free-calculator',
    name: 'Debt-free date calculator',
    short: 'Avalanche vs snowball: your debt-free date and the interest each way costs.',
    title: 'Debt payoff calculator: avalanche vs snowball',
    description: 'Free debt payoff calculator. Compare avalanche and snowball, see your debt-free date and total interest, and what extra per paycheck saves.',
    guide: 'pay-off-debt-without-breaking-your-budget',
  },
  {
    id: 'fair-split',
    path: '/tools/fair-split-calculator',
    name: 'Fair split calculator',
    short: 'Split rent and shared bills 50/50 or by income, and see what each person pays.',
    title: 'Fair split calculator: split rent and bills by income',
    description: 'Split rent and shared bills fairly. Compare 50/50 with splitting by income and see what each person pays and keeps.',
    guide: 'budgeting-as-a-couple',
  },
];

export const toolById = (id: string) => TOOLS.find((t) => t.id === id);

/** The card a post shows for {{tool:id}}. */
export function toolCard(id: string) {
  const t = toolById(id) ?? TOOLS[0];
  return `<aside class="cta"><b>${esc(t.name)}</b><p>${esc(t.short)}</p><a class="btn" href="${t.path}" data-umami-event="tool_card" data-umami-event-tool="${esc(t.id)}">Open the ${esc(t.name.toLowerCase())}</a></aside>`;
}

/** Email signup: the 7-day course. Used under tool results and at the end of posts. */
export function signupBox(source: string, heading = 'Get to payday with money left', line = 'A free 7-day email course: one short email a day, each with one thing to do with your next paycheck. Unsubscribe any time.') {
  return `<form class="cta signup" data-source="${esc(source)}" onsubmit="return leftoverSignup(this)">
<b>${esc(heading)}</b><p>${esc(line)}</p>
<div style="display:flex;gap:8px;flex-wrap:wrap"><label class="sr" for="em-${esc(source)}">Email</label><input id="em-${esc(source)}" type="email" name="email" required autocomplete="email" placeholder="you@example.com" style="flex:1 1 220px">
<button class="btn" type="submit">Send me day 1</button></div><p class="ok" role="status" style="margin:10px 0 0"></p></form>`;
}

export const SIGNUP_SCRIPT = `function leftoverSignup(f){const b=f.querySelector('button'),o=f.querySelector('.ok');b.disabled=true;o.textContent='';
fetch('/api/subscribe',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:f.email.value,source:f.dataset.source,page:location.pathname})})
.then(r=>r.json().then(j=>{if(!r.ok)throw new Error(j.error||'Could not sign up. Try again.');o.textContent='Done. Day 1 is on its way: check your inbox.';f.email.value='';try{window.umami&&umami.track('email_signup',{source:f.dataset.source})}catch(x){}}))
.catch(e=>{o.textContent=e.message;b.disabled=false});return false}`;

const STYLE = `<style>label{display:grid;gap:6px;font-weight:700;font-size:15px}input,select,textarea{font:inherit;font-weight:400;font-size:17px;padding:12px 14px;border-radius:12px;border:1.5px solid var(--line);background:var(--bg);color:var(--ink);width:100%}
.big{font-size:44px;font-weight:800;line-height:1.1;margin:4px 0}.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}.sr{position:absolute;left:-9999px}
.res{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}.res>div{border:1px solid var(--line);border-radius:16px;padding:14px}.res b{display:block;font-size:26px}
.debt{display:grid;grid-template-columns:2fr 1.2fr 1fr 1fr;gap:8px;margin-bottom:8px}@media (max-width:560px){.debt{grid-template-columns:1fr 1fr}}</style>`;

const COMMON = `const $=(i)=>document.getElementById(i);const num=(v)=>{const n=parseFloat(String(v??'').replace(/[^0-9.\\-]/g,''));return isFinite(n)?n:0};
const fmt=(n)=>(n<0?'-':'')+'$'+Math.round(Math.abs(n)).toLocaleString('en-US');let used=false;
function done(tool){if(used)return;used=true;try{window.umami&&umami.track('calculator_used',{tool})}catch(x){}}
function keep(){try{window.umami&&umami.track('keep_number')}catch(x){}}
const when=(days)=>{const d=new Date();d.setDate(d.getDate()+Math.round(days));return d.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})};`;

const keepBtn = (campaign: string, label = 'Keep this in Leftover') =>
  `<a class="btn" href="/?utm_source=calculator&utm_medium=tool&utm_campaign=${campaign}" onclick="keep()">${label}</a>`;

function page(t: Tool, form: string, explain: string, script: string) {
  const others = TOOLS.filter((x) => x.id !== t.id)
    .map((x) => `<a class="card" href="${x.path}"><b>${esc(x.name)}</b><span>${esc(x.short)}</span></a>`)
    .join('');
  const body = `${STYLE}<span class="tag">Free calculator</span><h1>${esc(t.name)}</h1>${form}<div id="out" class="cta" hidden aria-live="polite"></div>
<div id="after" hidden>${signupBox(t.id, 'Get your number every payday', 'Get the free 7-day "Get to Payday" email course: one short email a day with one thing to do with your next paycheck. Unsubscribe any time.')}</div>
${explain}<p>Read the full guide: <a href="/blog/${t.guide}">${esc(guideTitle(t.guide))}</a>.</p>
<h2>More free calculators</h2><div class="cards">${others}</div>`;
  const ld = { '@context': 'https://schema.org', '@type': 'WebApplication', name: t.name, applicationCategory: 'FinanceApplication', operatingSystem: 'Any', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, url: SITE() + t.path, description: t.description };
  return shell({
    title: `${t.title} | Leftover`,
    description: t.description,
    path: t.path,
    body,
    script: `${COMMON}${SIGNUP_SCRIPT}${script}`,
    head: `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
  });
}

const GUIDES: Record<string, string> = {
  'how-to-budget-by-paycheck': 'How to budget by paycheck',
  'pay-yourself-first': 'Pay yourself first',
  'budget-when-your-pay-changes': 'How to budget when your pay changes',
  'pay-off-debt-without-breaking-your-budget': 'Pay off debt without breaking your budget',
  'budgeting-as-a-couple': 'Budgeting as a couple',
};
const guideTitle = (s: string) => GUIDES[s] ?? 'the guide';

const FREQ = `<select id="freq"><option value="52">Every week</option><option value="26" selected>Every two weeks</option><option value="24">Twice a month</option><option value="12">Once a month</option></select>`;

function dailySpending(t: Tool) {
  const form = `<p class="sub">How much can you spend a day? Put in your take-home pay, how often you're paid, your monthly bills and what you save. You'll see what's left for each day and each week.</p>
<form id="f" class="cta" style="display:grid;gap:14px">
<label>Take-home pay per paycheck ($)<input id="pay" inputmode="decimal" required placeholder="1,600" autocomplete="off"></label>
<label>How often you're paid${FREQ}</label>
<label>Bills per month: rent, phone, insurance, subscriptions, minimum debt payments ($)<input id="bills" inputmode="decimal" required placeholder="1,900" autocomplete="off"></label>
<label>Saving per paycheck ($, optional)<input id="save" inputmode="decimal" placeholder="100" autocomplete="off"></label>
<button class="btn" type="submit">Show my daily number</button></form>`;
  const explain = `<h2>How it works</h2>
<p>Each paycheck has to cover the days until the next one. The calculator works out what one paycheck needs to set aside for bills and saving, then splits what's left across the days it has to last.</p>
<ol><li><b>Bills per paycheck</b> = monthly bills × 12 ÷ paychecks a year.</li><li><b>Left to spend</b> = pay − bills per paycheck − saving.</li><li><b>Per day</b> = left to spend ÷ days between paychecks (365 ÷ paychecks a year).</li></ol>
<p>Spending money is everything that isn't a fixed bill: groceries, gas, eating out, shopping, fun. Spend less than your number today and the difference is there tomorrow.</p>`;
  const script = `$('f').onsubmit=(e)=>{e.preventDefault();const pay=num($('pay').value),per=num($('freq').value),bills=num($('bills').value),save=num($('save').value);
const billsPer=bills*12/per,left=pay-billsPer-save,days=365/per,daily=left/days;const out=$('out');out.hidden=false;
if(!pay){out.innerHTML='<b>Add your take-home pay to see your number.</b>';return}done('daily-spending');$('after').hidden=false;
if(left<=0){out.innerHTML='<b>Your bills and saving are more than one paycheck covers</b><p>Each paycheck needs '+fmt(billsPer)+' for bills'+(save?' and '+fmt(save)+' for saving':'')+', but brings in '+fmt(pay)+'. Try lowering saving for now, or see which bills you can move to a different paycheck.</p><a class="btn" href="/blog/which-bills-from-which-paycheck">Which bills come out of which paycheck</a>';return}
out.innerHTML='<span class="tag">You can spend about</span><div class="big">'+fmt(daily)+' a day</div><p>That is '+fmt(daily*7)+' a week, or '+fmt(left)+' each paycheck after '+fmt(billsPer)+' for bills'+(save?' and '+fmt(save)+' saved':'')+'.</p><p>Leftover keeps this number up to date as you spend, counts down to payday, and carries what you don\\'t spend into tomorrow.</p>${keepBtn('daily-spending', 'Keep this number in Leftover')}'};`;
  return page(t, form, explain, script);
}

function savingsGoal(t: Tool) {
  const form = `<p class="sub">See the date you'll reach a savings goal saving a set amount from each paycheck, or how much to save each paycheck to reach it by a date.</p>
<form id="f" class="cta" style="display:grid;gap:14px">
<label>What you're saving for (optional)<input id="name" placeholder="Emergency fund, Christmas, a trip…" autocomplete="off" maxlength="40"></label>
<div class="row"><label>Goal ($)<input id="goal" inputmode="decimal" required placeholder="1,000"></label><label>Saved already ($)<input id="have" inputmode="decimal" placeholder="0"></label></div>
<label>How often you're paid${FREQ}</label>
<div class="row"><label>Saving per paycheck ($)<input id="per" inputmode="decimal" placeholder="50"></label><label>Or: reach it by (date)<input id="by" type="date"></label></div>
<button class="btn" type="submit">Show my date</button></form>`;
  const explain = `<h2>How it works</h2><ol><li><b>Still to save</b> = goal − saved already.</li><li><b>Paychecks needed</b> = still to save ÷ saving per paycheck, rounded up.</li><li><b>Date</b> = today + paychecks needed × days between paychecks.</li><li>With a target date: <b>per paycheck</b> = still to save ÷ paychecks between now and that date.</li></ol>
<p>Saving the same amount from every paycheck, automatically, on payday, is what makes it stick: it leaves before you can spend it.</p>`;
  const script = `$('f').onsubmit=(e)=>{e.preventDefault();const goal=num($('goal').value),have=num($('have').value),per=num($('per').value),n=num($('freq').value),gap=365/n,by=$('by').value,name=$('name').value.trim()||'your goal';
const left=Math.max(0,goal-have);const out=$('out');out.hidden=false;if(!goal){out.innerHTML='<b>Add your goal amount.</b>';return}
if(left===0){out.innerHTML='<b>You already have it.</b><p>Saved already covers the goal. Time for the next one.</p>';return}
let html='';if(by){const days=(new Date(by+'T12:00:00')-new Date())/864e5;const checks=Math.max(1,Math.floor(days/gap));
html+='<span class="tag">To reach '+name.replace(/[<>&]/g,'')+' by '+new Date(by+'T12:00:00').toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})+'</span><div class="big">'+fmt(Math.ceil(left/checks))+' a paycheck</div><p>'+checks+' paychecks to go, '+fmt(left)+' still to save.</p>'}
if(per>0){const checks=Math.ceil(left/per);html+=(html?'<hr style="border:0;border-top:1px solid var(--line);margin:16px 0">':'')+'<span class="tag">Saving '+fmt(per)+' a paycheck</span><div class="big">'+when(checks*gap)+'</div><p>That is '+checks+' paycheck'+(checks>1?'s':'')+' (about '+Math.round(checks*gap/30.4)+' months). Add '+fmt(per*0.5)+' more a paycheck and you get there around '+when(Math.ceil(left/(per*1.5))*gap)+'.</p>'}
if(!html){out.innerHTML='<b>Add a saving per paycheck or a date.</b>';return}done('savings-goal');$('after').hidden=false;
out.innerHTML=html+'<p>Leftover takes your goal out of each paycheck before it shows what you can spend, and tracks how close you are.</p>${keepBtn('savings-goal', 'Track this goal in Leftover')}'};`;
  return page(t, form, explain, script);
}

function leanMonth(t: Tool) {
  const months = [1, 2, 3, 4, 5, 6].map((i) => `<label>Month ${i}<input class="m" inputmode="decimal" placeholder="${[3100, 2400, 3800, 2900, 2200, 3300][i - 1].toLocaleString('en-US')}"></label>`).join('');
  const form = `<p class="sub">When your pay changes (tips, commission, gig work, shifts), budget on what a lean month brings in, not an average. Put in your take-home pay for recent months and what your essentials cost.</p>
<form id="f" class="cta" style="display:grid;gap:14px">
<div class="row">${months}</div>
<label>Essentials per month: rent, utilities, groceries, transport, insurance, minimum debt payments ($)<input id="ess" inputmode="decimal" required placeholder="2,300"></label>
<label>Buffer to aim for<select id="bufm"><option value="1">1 month of essentials</option><option value="2" selected>2 months of essentials</option><option value="3">3 months of essentials</option></select></label>
<button class="btn" type="submit">Show my baseline</button></form>`;
  const explain = `<h2>How it works</h2><ol><li><b>Baseline</b> = your lowest month. You budget everyday spending on this, so a lean month never surprises you.</li><li><b>Average</b> shows what a typical month brings. Everything above the baseline is extra.</li><li><b>Buffer</b> = months of essentials you keep aside, so a month below the baseline is covered.</li><li><b>Extra</b> goes to the buffer first, then to goals.</li></ol>`;
  const script = `$('f').onsubmit=(e)=>{e.preventDefault();const ms=[...document.querySelectorAll('.m')].map(i=>num(i.value)).filter(x=>x>0),ess=num($('ess').value),bm=num($('bufm').value);const out=$('out');out.hidden=false;
if(ms.length<2){out.innerHTML='<b>Add at least two months of pay.</b>';return}done('lean-month');$('after').hidden=false;
const low=Math.min(...ms),avg=ms.reduce((a,b)=>a+b,0)/ms.length,buf=ess*bm,extra=avg-low,gap=ess-low;
let html='<div class="res"><div><span class="tag">Budget on</span><b>'+fmt(low)+' a month</b>your lowest month</div><div><span class="tag">Typical month</span><b>'+fmt(avg)+'</b>'+fmt(extra)+' above the baseline</div><div><span class="tag">Buffer target</span><b>'+fmt(buf)+'</b>'+bm+' month'+(bm>1?'s':'')+' of essentials</div></div>';
if(gap>0)html+='<p><b>A lean month is '+fmt(gap)+' short of your essentials.</b> Until the buffer is built, put every dollar above '+fmt(low)+' toward it, and look at which essentials can shrink.</p>';
else html+='<p>After essentials, a lean month leaves '+fmt(low-ess)+' for everyday spending: about '+fmt((low-ess)/30.4)+' a day. In a typical month, about '+fmt(extra)+' is extra: send it to the buffer until it reaches '+fmt(buf)+', at roughly '+(extra>0?Math.ceil(buf/extra)+' typical months':'—')+'.</p>';
out.innerHTML=html+'<p>Leftover handles changing pay: it budgets on your baseline and asks what came in each payday.</p>${keepBtn('lean-month', 'Budget on my baseline in Leftover')}'};`;
  return page(t, form, explain, script);
}

function debtFree(t: Tool) {
  const rows = [
    ['Credit card', '3,200', '24.99', '96'],
    ['Store card', '850', '29.99', '35'],
    ['Car loan', '9,400', '7.9', '310'],
    ['', '', '', ''],
  ]
    .map(
      (r, i) =>
        `<div class="debt"><input aria-label="Debt ${i + 1} name" class="dn" placeholder="${r[0] || 'Another debt'}"><input aria-label="Balance" class="db" inputmode="decimal" placeholder="${r[1] ? '$' + r[1] : 'Balance $'}"><input aria-label="Interest rate (APR %)" class="dr" inputmode="decimal" placeholder="${r[2] ? r[2] + '%' : 'APR %'}"><input aria-label="Minimum payment" class="dm" inputmode="decimal" placeholder="${r[3] ? '$' + r[3] + '/mo' : 'Min $/mo'}"></div>`,
    )
    .join('');
  const form = `<p class="sub">Put in each debt's balance, interest rate (APR) and monthly minimum, plus what extra you can pay each month. See your debt-free date with the avalanche method (highest rate first) and the snowball method (smallest balance first).</p>
<form id="f" class="cta" style="display:grid;gap:14px"><div class="debt" style="font-size:13px;font-weight:700;color:var(--sub)"><span>Debt</span><span>Balance</span><span>APR %</span><span>Minimum / month</span></div>${rows}
<label>Extra you can pay each month, on top of minimums ($)<input id="extra" inputmode="decimal" placeholder="100"></label>
<button class="btn" type="submit">Show my debt-free date</button></form>`;
  const explain = `<h2>How it works</h2><p>Each month, every debt grows by its interest (APR ÷ 12) and gets its minimum. Your extra goes to one target debt: the highest rate (avalanche) or the smallest balance (snowball). When a debt is paid off, its minimum joins the extra for the next one. Results are estimates: real interest is usually charged daily and minimums can change.</p>
<p><b>Avalanche</b> usually costs the least interest. <b>Snowball</b> pays off a first debt sooner, which keeps many people going. Both beat paying only the minimums.</p>`;
  const script = `function sim(ds,extra,order){ds=ds.map(d=>({...d}));let m=0,interest=0;const first=[];while(ds.some(d=>d.b>0.005)&&m<600){m++;let pool=extra;
for(const d of ds){if(d.b<=0)continue;const i=d.b*d.r/1200;interest+=i;d.b+=i;const p=Math.min(d.b,d.m);d.b-=p;pool+=d.m-p}
const live=ds.filter(d=>d.b>0.005).sort(order);for(const d of live){if(pool<=0)break;const p=Math.min(d.b,pool);d.b-=p;pool-=p}
for(const d of ds)if(d.b<=0.005&&!d.done){d.done=m;first.push(d.n)}}return{m:m>=600?Infinity:m,interest,first:first[0]}}
$('f').onsubmit=(e)=>{e.preventDefault();const ds=[...document.querySelectorAll('.debt')].slice(1).map((r,i)=>({n:(r.querySelector('.dn').value.trim()||'Debt '+(i+1)).replace(/[<>&]/g,''),b:num(r.querySelector('.db').value),r:num(r.querySelector('.dr').value),m:num(r.querySelector('.dm').value)})).filter(d=>d.b>0);
const extra=num($('extra').value);const out=$('out');out.hidden=false;if(!ds.length){out.innerHTML='<b>Add at least one debt with a balance.</b>';return}
if(ds.some(d=>d.m<=d.b*d.r/1200)&&!extra){out.innerHTML='<b>A minimum payment doesn\\'t cover the interest on one debt</b><p>That balance would keep growing. Add an extra amount, or call the lender about a hardship plan.</p>';return}
done('debt-free');$('after').hidden=false;const av=sim(ds,extra,(a,b)=>b.r-a.r),sn=sim(ds,extra,(a,b)=>a.b-b.b),mn=sim(ds,0,(a,b)=>b.r-a.r);
const show=(x)=>x.m===Infinity?'Not within 50 years':when(x.m*30.44);const yrs=(x)=>x.m===Infinity?'':(x.m<12?x.m+' months':(x.m/12).toFixed(1)+' years');
out.innerHTML='<div class="res"><div><span class="tag">Avalanche</span><b>'+show(av)+'</b>'+yrs(av)+' · '+fmt(av.interest)+' interest</div><div><span class="tag">Snowball</span><b>'+show(sn)+'</b>'+yrs(sn)+' · '+fmt(sn.interest)+' interest · first payoff: '+(sn.first||'—')+'</div><div><span class="tag">Minimums only</span><b>'+show(mn)+'</b>'+yrs(mn)+' · '+fmt(mn.interest)+' interest</div></div>'
+(extra&&mn.m!==Infinity?'<p>Your extra '+fmt(extra)+' a month saves about '+fmt(mn.interest-av.interest)+' in interest with the avalanche method.</p>':'')+'<p>Leftover puts your debt payments into each paycheck\\'s plan, so the extra goes out on payday before it gets spent.</p>${keepBtn('debt-free', 'Plan my payoff in Leftover')}'};`;
  return page(t, form, explain, script);
}

function fairSplit(t: Tool) {
  const form = `<p class="sub">Split rent and shared bills two ways: 50/50, or in proportion to what each of you earns. See what each person pays and what's left of their own pay.</p>
<form id="f" class="cta" style="display:grid;gap:14px">
<div class="row"><label>Your name<input id="an" placeholder="You" maxlength="20"></label><label>Your take-home pay per month ($)<input id="a" inputmode="decimal" required placeholder="4,200"></label></div>
<div class="row"><label>Their name<input id="bn" placeholder="Partner" maxlength="20"></label><label>Their take-home pay per month ($)<input id="b" inputmode="decimal" required placeholder="2,800"></label></div>
<label>Shared bills per month: rent, utilities, groceries, internet ($)<input id="s" inputmode="decimal" required placeholder="2,400"></label>
<button class="btn" type="submit">Show the split</button></form>`;
  const explain = `<h2>How it works</h2><ul><li><b>50/50:</b> each pays half of the shared bills.</li><li><b>By income:</b> each pays the same share of their pay. Your share = your pay ÷ both pays combined.</li></ul><p>Splitting by income means you both keep the same <i>percentage</i> of your pay for yourselves. Many couples land in between, for example 50/50 on rent and by income on everything else. Whatever you pick, agree on it out loud and review it when pay changes.</p>`;
  const script = `$('f').onsubmit=(e)=>{e.preventDefault();const a=num($('a').value),b=num($('b').value),s=num($('s').value),an=($('an').value.trim()||'You').replace(/[<>&]/g,''),bn=($('bn').value.trim()||'Partner').replace(/[<>&]/g,'');const out=$('out');out.hidden=false;
if(!a||!b||!s){out.innerHTML='<b>Add both pays and the shared bills.</b>';return}done('fair-split');$('after').hidden=false;const pa=a/(a+b);
const row=(t,x,y)=>'<div><span class="tag">'+t+'</span><b>'+an+' '+fmt(x)+' · '+bn+' '+fmt(y)+'</b>'+an+(an==='You'?' keep ':' keeps ')+fmt(a-x)+' ('+Math.round((a-x)/a*100)+'%) · '+bn+' keeps '+fmt(b-y)+' ('+Math.round((b-y)/b*100)+'%)</div>';
out.innerHTML='<div class="res">'+row('50/50',s/2,s/2)+row('By income ('+Math.round(pa*100)+'/'+Math.round((1-pa)*100)+')',s*pa,s*(1-pa))+'</div>'+(s>a+b?'<p><b>Shared bills are more than you both bring in.</b></p>':'')+'<p>Leftover\\'s shared budget splits shared bills your way and keeps each person\\'s own spending private.</p>${keepBtn('fair-split', 'Set up a shared budget in Leftover')}'};`;
  return page(t, form, explain, script);
}

const BUILDERS: Record<string, (t: Tool) => string> = { 'daily-spending': dailySpending, 'savings-goal': savingsGoal, 'lean-month': leanMonth, 'debt-free': debtFree, 'fair-split': fairSplit };

export function toolPage(path: string) {
  const t = TOOLS.find((x) => x.path === path);
  return t ? BUILDERS[t.id](t) : null;
}

export function toolsIndex() {
  const body = `<h1>Free budgeting calculators</h1><p class="sub">Work out your own numbers in a minute. No account, no email needed.</p>
<div class="cards">${TOOLS.map((t) => `<a class="card" href="${t.path}"><b>${esc(t.name)}</b><span>${esc(t.short)}</span></a>`).join('')}</div>`;
  return shell({ title: 'Free budgeting calculators by paycheck | Leftover', description: 'Free calculators for budgeting by paycheck: daily spending, savings goals, irregular income, debt payoff and splitting bills.', path: '/tools', body });
}
