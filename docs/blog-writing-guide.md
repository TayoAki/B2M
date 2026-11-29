# Leftover blog: writing guide

For anyone writing a post for the Leftover blog (people and AI drafts alike). The strategy behind it is in [blog-plan.md](blog-plan.md) and [audience-plan.md](audience-plan.md).

## The promise

**Get to payday with money left.** Every post helps someone paid by the paycheck get from one payday to the next. No investing, crypto, credit card reviews or general money tips.

**Reader:**
- paid weekly, every two weeks or twice a month, often paycheck to paycheck
- aged 20–40; hourly, salaried or gig work
- has tried budgeting apps or spreadsheets and quit

**Voice:**
- plain words and short sentences, warm and direct, never preachy or shaming
- second person ("you"), American English, and dollars

## Rules from the audience-building skill

1. **Be the resource, not an ad.** Teach the method fully, so a reader can do it with a pen and paper. Leftover shows up as the tool that does the math for you, once in the body if it fits naturally. The template adds the closing call to action, so don't write your own.
2. **Lead with a tool.** Every post links to at least one free calculator, using a shortcode on its own line (see below), at the point where the reader wants their own number.
3. **One clear next step.** Use the shortcode once, at most twice. No pop-ups, no "sign up now" lines.
4. **Answer first.** The first two or three sentences answer the question in the title. That's good for readers and for Google's and AI's answer boxes.
5. **Worked examples with round, clearly made-up numbers**, such as "Say you take home $1,600 every two weeks…". Show the math.

## Structure

1. The answer, in 2–3 sentences (no heading).
2. A worked example with real arithmetic.
3. The steps, as `##` sections with short paragraphs, lists and a table where it helps.
4. A tool shortcode where it fits.
5. `## FAQ`, with 3–5 questions people actually type into Google, each a `### Question?` heading followed by a 1–3 sentence answer.
6. **Links in the body:**
   - to the pillar guide, plus two or more related posts, using `/blog/<slug>` from the list below
   - only slugs from the list

**Length:** pillar guides run 2,000–2,800 words, with more sections, a table of contents line near the top and links to every post in the pillar. Cluster posts run 900–1,400 words. Don't pad.

## Facts and sources (money content is held to a higher bar)

- **Never invent a statistic, survey, study, quote, expert or law.** If you're not sure, leave it out.
- Prefer the arithmetic of the worked example to outside figures.
- **Facts about taxes, benefits, interest or the law:** use only primary sources (irs.gov, consumerfinance.gov, studentaid.gov, federalreserve.gov, bls.gov, ssa.gov), and only a page you have opened yourself to confirm the URL and what it says. Then add a `## Sources` section at the end, as a Markdown list of links.
- Tax figures change every year. Name the year and say "check the current figure at irs.gov".
- Don't tell people what to invest in, which debt product to take, or promise results.

## File format

One file per post: `content/blog/<slug>.md`

```
---
title: How to budget a biweekly paycheck
description: One sentence under 155 characters that says what the reader gets. Shown in Google.
date: 2026-11-29
pillar: paycheck
kind: post
tags: biweekly, paycheck budget
---
Body in Markdown. No H1 (the title is printed for you). Start with ## for sections.
```

- `kind`: `guide` for a pillar guide, `post` for a cluster post.
- `pillar`: one of `paycheck`, `saving`, `irregular`, `debt` or `together`.
- **Title:** under 62 characters. Lead with what people search, such as "How to…", "What is…" or "How much…".
- No raw HTML.

## Tool shortcodes

Put each on its own line:
- `{{calculator}}` or `{{tool:daily-spending}}`: what you can spend each day
- `{{tool:savings-goal}}`: the date you reach a goal at a per-paycheck saving
- `{{tool:lean-month}}`: the baseline pay to budget on with a changing income, and the buffer to aim for
- `{{tool:debt-free}}`: debt-free date, avalanche vs snowball
- `{{tool:fair-split}}`: splitting shared bills by income, 50/50 or a set amount

## What Leftover does (describe only these)

- **The daily number:** what you can spend today, counting down to payday, after bills and saving.
- **Leftover from today carries into tomorrow.**
- **Pay schedules:** weekly, every two weeks, twice a month, monthly, plus changing (variable) pay.
- **Bills** on their real due dates, including quarterly and yearly ones. It shows which paycheck each bill comes out of.
- **Savings goals and sinking funds** (money set aside each paycheck for things like Christmas or car insurance).
- **Debt payments** in the budget.
- **A shared budget for couples** that keeps each person's own spending private.
- **For side businesses:** a tax set-aside.
- **Optional bank connection.** Log spending by voice or with a tap.
- It's free and works in the browser and on iPhone.

## All post slugs

| Pillar | Guide | Posts |
|---|---|---|
| paycheck | `how-to-budget-by-paycheck` | `paycheck-teardown-biweekly-1600`, `how-to-budget-a-biweekly-paycheck`, `budgeting-when-paid-twice-a-month`, `three-paycheck-months`, `which-bills-from-which-paycheck`, `how-much-should-i-spend-a-day`, `paycheck-to-paycheck-way-out`, `daily-budget-vs-monthly-budget` |
| saving | `pay-yourself-first` | `sinking-funds-explained`, `save-for-christmas-from-every-paycheck`, `first-1000-emergency-fund`, `55-20-15-10-budget-split`, `saving-for-once-a-year-bills` |
| irregular | `budget-when-your-pay-changes` | `budgeting-with-tips-and-commission`, `gig-work-taxes-what-to-set-aside`, `build-an-income-buffer`, `keep-side-business-money-separate` |
| debt | `pay-off-debt-without-breaking-your-budget` | `cancel-forgotten-subscriptions`, `credit-card-interest-in-dollars`, `when-a-bill-is-bigger-than-usual`, `credit-card-rewards-carrying-a-balance`, `use-your-rewards-dont-hoard-them` |
| together | `budgeting-as-a-couple` | `split-rent-fairly-different-incomes`, `talk-about-money-without-fighting`, `shared-goals-trips-and-moving-in` |

**Other pages:**
- `editorial-policy`
- `/tools`, which lists all calculators

## The paycheck teardown format

A worked case study of one paycheck, start to finish. It's the Leftover version of "do the legwork, then post what you found". See [content-system.md](content-system.md).

- **Kind:** `post`, with the title "Paycheck teardown: …".
- **The person:** label it clearly as either a real reader, shared with permission and with details changed, or an example built for the post. Never present a made-up person as real.
- **Sections:**
  1. The paycheck
  2. Where it goes now, as a table
  3. What's leaking
  4. The fix, with 3 changes
  5. Before and after: the daily number
  6. What you can copy
  7. FAQ
