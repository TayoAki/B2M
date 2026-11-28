# Leftover

A budgeting app that does one thing: it tells you what you can spend **today** and still make it to payday.
Logging a purchase is plus button, amount, done.

- No paywall, no ads, no analytics. An account and a bank connection are optional
- All data is stored on the device (AsyncStorage)
- Built with Expo (SDK 58), Expo Router and React Native, TypeScript
- Nia, the mascot, reacts to how the day is going (`src/components/Mascot.tsx`)
- Haptics for every interaction are defined in one place (`src/lib/haptics.ts`)

## How the number works

Money runs from one payday to the next. Pay can be every other week, twice a month (the 15th and the last day), or once a month.

```
free this paycheck = paycheck - paid to you first - bills due before next payday
today's number     = (free this paycheck - spent before today) / days until payday
left today         = today's number - spent today
```

Underspending rolls forward across the remaining days. Overspending is absorbed the same way.

Between paychecks:

- **Overspending carries over:** going over in one paycheck comes out of the next.
- **Leftovers get a job:** when a paycheck ends with money left, Today offers to send it to your goal, your emergency fund, or this paycheck.
- **Bill smoothing:** when a paycheck can't cover its bills, the one before holds back enough that both get the same daily number (switch in Paycheck and payday).
- **Other income:** a second job, side gig or owner's pay, each on its own schedule, is added to the paycheck it lands in.
The logic lives in `src/lib/budget.ts`.

## Features from *Own or Be Owned*

| Teaching | Feature | Where |
| --- | --- | --- |
| Pay yourself first | Savings step comes before bills in onboarding; "Paid to you first" card on Today | `src/screens/Onboarding.tsx`, `src/screens/Today.tsx` |
| Surprise subscriptions | Subscription check: one at a time, keep or cancel, shows the daily boost | `src/screens/SubscriptionCheck.tsx` |
| Financial Fridays | Weekly check-in with a streak, nudged on Today from Friday to Sunday | `src/screens/WeeklyCheckin.tsx` |
| Thirteen-week cash flow | Looking ahead: what each of the next paychecks leaves after its bills | `src/screens/Insights.tsx` |
| Days of cash | Your cushion: how many days your savings would cover | `src/screens/Insights.tsx` |
| Three months side by side | Last three paychecks with your average | `src/screens/Insights.tsx` |
| The seven cash leaks | Leak check: categories up two paychecks in a row, bills unchanged for a year | `src/screens/Insights.tsx` |

## Goals and business mode (from *You Deserve to Be Rich*)

The EYL thesis of wealth is: raise income, lower expenses, invest the difference. Leftover covers both sides.

- **Goal:** save or make a target (default $20,000) by a date. Save goals count your "paid to you first" amount from every paycheck; make goals count business profit. Both accept money you add by hand. For save goals, "Use this in my plan" sets paid to you first to what the goal needs, and "Keep me on track" recalculates it every payday (never more than 70% of what is left after bills). Earlier paychecks are banked at the amount they really set aside, so changing it never rewrites past progress. `src/screens/GoalScreen.tsx`, `src/lib/goal.ts`, `src/components/GoalAutopilot.tsx`
- **Business mode:** a lite CRM run as a pipeline with five tables: marketing, sales, onboarding, fulfillment and retention. It tracks spend per channel, leads, close rate, cost per sale, return per dollar, and profit after marketing and delivery costs. `src/screens/Business.tsx`, `src/lib/business.ts`

### Also from the book

- **Money plan:** the 55 / 20 / 15 / 10 split (spend, invest, save, share), adjustable in 5% steps, with a warning when bills don't fit the spending bucket. Giving logged under the Giving category comes out of the sharing budget. `src/screens/MoneyPlan.tsx`
- **Ready to go full-time?** Six checks: profit covers your cost of living, three steady months, six months of cushion, customers keep finding you, health coverage and a plan B. `src/screens/Readiness.tsx`, `readiness()` in `src/lib/business.ts`
- **Waiting list:** park a purchase for 48 or 72 hours, then buy it or skip it. Skipped money can go toward your goal. `src/screens/WaitList.tsx`

### Money toolkit

Opens from Insights or Settings. Each tool's logic is in `src/lib/tools.ts`.

| Tool | What it does | Screen |
| --- | --- | --- |
| Your year | Twelve-month EYL plan in six phases; steps tick off from your data where possible | `src/screens/YearPlan.tsx` |
| Your baseline | The yearly income your life and goals need, worked backward, with a tax estimate | `src/screens/BaselineScreen.tsx` |
| Emergency fund | Months of living costs covered, with 1, 3 and 6 month milestones | `src/screens/EmergencyScreen.tsx` |
| Debts | Highest interest first, anything over 10% flagged, payoff time and interest at the minimum | `src/screens/DebtsScreen.tsx` |
| Credit habits | Score tracking, card utilisation, five habits and what goes into a score | `src/screens/CreditScreen.tsx` |
| Sharing | Yearly giving limit, requests you sleep on for a day, loans treated as gifts | `src/screens/GivingScreen.tsx` |
| Windfall plan | Pause 30 days, set aside tax, pay high-interest debt, top up the emergency fund, split the rest by your plan | `src/screens/WindfallScreen.tsx` |

## Streak and reminders

- **Streak:** a day counts when you log spending, tap "I spent nothing today", or do the weekly check-in. Seven days in a row earns a streak freeze (up to 2), which covers a missed day automatically. Milestones at 3, 7, 14, 30, 50, 100, 200 and 365 days get a full-screen celebration. `src/lib/streak.ts`, `src/screens/StreakScreen.tsx`
- **Reminders:** local notifications, scheduled on the phone (no server, works in Expo Go). `planNotifications()` in `src/lib/notify.ts` builds the next week of reminders from the app's state; `src/components/NotificationBridge.tsx` cancels and rebuilds them on every change, so reminders for a day you already logged disappear. Tapping one opens the screen it is about.
- **Intensity:** gentle (one reminder), normal (plus a streak-at-risk nudge two hours later), relentless (adds a lunch check and an 11 PM last call). Also morning number, bills due tomorrow, Friday check-in, waiting list and come-back nudges, each with its own switch. Come-back nudges stop after two weeks.
- **App Store:** reminders are opt-in, asked for in-app before the system prompt, and every type can be turned off. The plugin is set to local notifications only (`enableRemoteNotifications: false`), so no APNs entitlement is added.

## Investing

Track crypto, stocks and funds, and accounts like a 401(k) or IRA in one place (Money toolkit → Investing, or the Investing card on Insights).

- **Crypto has live prices.** The app asks the price server for the coins you hold, in your currency, every few minutes while it is open. Only coin names and the currency are sent, never amounts. Coins under a cent keep their precision; stablecoins count as cash in your mix.
- **Stocks and accounts are typed in.** You enter shares and today's price, or an account's value; the app nudges you after a month to update it.
- **What you paid is optional.** Add it to see your gain per holding and overall.
- **Ties into the plan.** It shows what your 55 / 20 / 15 / 10 plan has set aside to invest, Nia speaks up when crypto passes 10% of what you own, and a save goal can count your investments.
- One value a day feeds the chart (1M, 3M, 1Y, All), kept on the phone.

The math is in `src/lib/portfolio.ts`, the price calls in `src/lib/crypto.ts`.

### FIRE plan

Money toolkit → FIRE plan, or the lime card on Investing. Your FIRE number is what your life costs a year divided by a safe withdrawal rate (4% by default, so 25 times a year of spending). The yearly cost starts from your bills and everyday spending.

- **Date:** when your investments plus what your plan invests each month reach the number, growing at 5% a year after inflation (4–7% to choose). Shown as "Work optional at 52".
- **Try it:** steppers for investing a month (±$50) and spending a year (±$1,000) show how many years sooner or later, then "Invest $X a paycheck" puts the new amount into your plan.
- **Flavours:** Lean (0.75×), FIRE, Fat (1.5×) with the age for each, plus Coast FIRE: enough invested that growth alone reaches the number by 65.

The math is in `src/lib/fire.ts`.

### Price server

The server (`server/index.ts`, run with `tsx`) serves the web build and these price endpoints:

- `GET /api/crypto/prices?ids=bitcoin,ethereum&vs=usd` returns prices and 24-hour change, cached for a minute per coin.
- `GET /api/crypto/search?q=sol` returns matching coins, cached for an hour.

Prices come from CoinGecko's public API. For more headroom set `COINGECKO_API_KEY` (a CoinGecko demo key) on the Railway service. The phone apps call the deployed server at `API_BASE` in `src/config.ts`; change it if you move the server.

## Accounts and Connect your AI

Signing in is optional and offered in onboarding (with "Not now"), on the welcome screen ("I already have an account") and in Settings → Account. Everyone signs in with an email link; the same email has a 6-digit code for when the email is opened on another device.

- **Server:** [Better Auth](https://better-auth.com) on Postgres (`server/auth.ts`): magic link, bearer sessions for the app (the token lives in SecureStore), and its MCP plugin as the OAuth server for AI apps, with dynamic client registration and Client ID Metadata Documents.
- **Sync** (`src/components/Account.tsx`): the phone is the source of truth and uploads a copy a few seconds after each change (`PUT /api/me/state`). A device takes the account's copy only if nothing changed on it since the last sync; if both changed, spending is merged purchase by purchase and the device's plan wins (`src/lib/syncMerge.ts`). Prices and the streak settling don't count as changes. The shared-budget key never leaves the phones: only your share of joint spending goes up, without your partner's notes.
- **MCP** (`server/mcp.ts`, at `/mcp`): read tools (`get_today`, `can_i_afford`, `list_spending`, `spending_by_category`, `list_bills`, `get_savings`, `get_debts`, `get_net_worth`, `get_investments`, `get_business`, `list_categories`) run the app's own budget math (`server/budget.ts`) in the person's time zone. `log_spending` works only after "Let AI log spending" is turned on in the app; logged spending waits in `ai_pending` until the phone picks it up.
- **Pages:** `/oauth/sign-in` and `/oauth/consent` are what an AI app opens; `/link` hands an email link to the app (`leftover://signin?token=…`).

Server environment variables:

| Variable | What |
| --- | --- |
| `DATABASE_URL` | Postgres. Without it, accounts, sync and MCP are off. Tables are created on start. |
| `BETTER_AUTH_SECRET` | At least 32 random characters. |
| `BETTER_AUTH_URL` | The public URL, e.g. `https://web-production-20224370.up.railway.app`. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Sends the sign-in emails. Until it is set the app says accounts are unavailable and everything else works. |

## Bank connections (Plaid)

Settings → Connect your bank (signed in, and only when the server has Plaid keys). `server/plaid.ts` creates link tokens (`transactions`, US), exchanges the public token, stores the access token encrypted (AES-256-GCM, key derived from `PLAID_TOKEN_KEY` or `BETTER_AUTH_SECRET`), and syncs with `/transactions/sync`, restarting from the saved cursor on `TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION`. Only posted transactions are kept. Webhooks (`/api/plaid/webhook`) are verified (ES256 JWT from `Plaid-Verification`, body SHA-256) and trigger a sync. Removing a bank, or deleting the account, calls `/item/remove` so billing stops.

Everything from the bank is matched against the plan (`src/lib/bank.ts`, `needsDecision()`), and nothing counts twice: a purchase already logged (same amount, or up to 20% more for a tip, within 3 days) is linked to it; a paycheck is checked against the pay schedule (if it differs, one tap uses the real amount for that paycheck); rent, utilities, loans and subscriptions are matched to their bill and marked paid on the Bills screen (one tap updates a changed amount, or adds a bill that is not in the plan yet); transfers and card payments are listed but not counted, with "Count it" for exceptions. New purchases wait on the bank screen (`src/screens/BankScreen.tsx`) and on Today for Add or Skip. The app uses `react-native-plaid-link-sdk` (needs a development or store build, not Expo Go) and Plaid's web script on the web. AI apps can read balances with `get_bank_balances`.

| Variable | What |
| --- | --- |
| `PLAID_CLIENT_ID`, `PLAID_SECRET` | From the Plaid dashboard. |
| `PLAID_ENV` | `production` (default) or `sandbox`. |
| `PLAID_REDIRECT_URI` | Only for OAuth banks on iPhone and the web, once Plaid grants full production access (a universal link). |

## Personal insights (Claude)

Opt-in card on the Insights tab ("Nia's take"). `server/insights.ts` sends a summary of the synced budget (the same numbers the MCP tools use, no email or bank data) to Claude Opus 5.5 at low effort with a Zod-checked JSON schema and server-side refusal fallbacks, and caches the result for 6 hours (at most 6 runs a day per person). Needs `ANTHROPIC_API_KEY` on the server; without it the card does not appear. Each insight can link to one of a fixed list of screens.

## Two-step verification

Required before Plaid Link: `/api/bank/link-token`, `/exchange` and removing a bank return 403 unless the session passed a second factor in the last 10 minutes (`server/mfa.ts`). Factors: **this phone** (a random 32-byte key in `expo-secure-store` with `requireAuthentication`, so reading it needs Face ID, Touch ID or the passcode; it signs a one-time server challenge with HMAC-SHA256), an **authenticator app** (RFC 6238, each code works once), or one of ten **backup codes** (stored hashed). The first factor can be added right after signing in by email; adding or removing one afterwards needs a fresh verification, so an email alone cannot swap it. Eight wrong answers lock that session. App side: `src/lib/mfa.ts`, `src/components/StepUpSheet.tsx`, Settings → Account → Two-step verification.

## Choose what you want help with

Onboarding ends by asking what else you want: a side business, investing and FIRE, travel, or budgeting with a partner. Everyday budgeting and the money toolkit are always on; the rest starts off and can be switched on any time in Settings → What you want help with. Without business mode its tab becomes Tools. People who set up before this existed keep everything on.

## Bills that are not monthly

A bill can repeat every month, every 3 months, twice a year or once a year. A non-monthly bill never lands on one paycheck: every paycheck between one due date and the next sets aside an equal share (`plannedIn()` in `src/lib/budget.ts`), shown on Today as "Setting aside $X for…". If you started tracking shortly before it is due, only the paychecks since then can save, so the share is bigger at first. Onboarding takes as many bills as you like, with "Save and add another".

## Sinking funds

Money toolkit → Saving ahead. A fund is either "need it by a date" (a target spread evenly over the paychecks before it) or "a bit every paycheck" (a fixed amount, optionally until a cap). Each paycheck's share comes off the daily number up front, like yearly bills, and the screen lists funds, yearly bills and trips together.

- **Spend from a fund:** pick it on the expense sheet ("From Christmas and gifts"). It comes out of the fund, not today; only spending past what the fund held counts against the paycheck.
- **Move money** in or out by hand, put last paycheck's leftover into a fund, pause, or close. A dated fund that has passed can start again next year with what was left.
- **Shares never change after the fact:** a paycheck's contribution depends only on the fund's settings, and closing keeps the history, so past paychecks stay as they were.
- Fund balances count toward net worth.

Math in `src/lib/budget.ts` (`fundShare`, `fundBalance`).

## Faster logging

- **Quick adds:** something you have logged 3 times in 60 days at the same price becomes a one-tap button on Today (with Undo); star "Save as a quick add" on the expense sheet to pin your own. Long-press to remove. `src/lib/quickadd.ts`.
- **Ask Nia:** the chat button on Today. Plain English, understood on the phone with no AI service: it logs spending ("spent 18 on tacos with Sam"), answers ("how much can I spend today?", "can I afford a $300 ticket?", "how am I doing?") and opens the right tool ("plan a trip", "pay off my credit card"). `src/lib/ask.ts`.
- **Siri and Shortcuts:** `leftover://expense?amount=12&category=coffee&note=Latte` opens the expense sheet filled in, and `leftover://ask?q=spent%2012%20on%20lunch` asks Nia. Settings → Faster logging walks through making "Hey Siri, log spending" in the Shortcuts app and gives a link for each quick add.
- **Home screen and Lock Screen widget (iPhone):** `expo-widgets` with Expo UI (SwiftUI). Small and medium home screen sizes and three Lock Screen styles show what is left today and the streak; tapping opens Add expense. `src/widgets/TodayWidget.tsx`, kept current by `src/components/WidgetBridge.ios.tsx`. Needs a development or store build (not Expo Go) and a real bundle identifier; the app group is `group.<bundle id>`.

## Pay that changes

Today → "Paycheck different this time?" records what really came in for one paycheck (overtime, a bonus, a short one), and that paycheck budgets the real amount. Switch on "My pay changes from paycheck to paycheck" (onboarding, the plan, or that sheet) for gig work, tips, commission or self-employment: your usual amount becomes a baseline, anything above it goes to an income buffer, and a short paycheck is topped back up from the buffer as far as it can. Today asks on payday. `paycheckIn()` in `src/lib/budget.ts`.

## Debts in the budget

Give a debt its payment day and the payment comes out of the right paycheck, like a bill. An extra amount each month goes to the highest interest debt first, and the screen shows the debt-free date and the interest saved. Each payment date that passes lowers the estimated balance after a month of interest; update it from a statement any time. `src/lib/debts.ts`.

Bills can also repeat every week or every 2 weeks, on the weekday you pick.

## Trips

Money toolkit → Trips. A trip has dates and a budget, saved up the same way over the paychecks before it. While you are away, spending on those days goes to the trip by default and leaves the daily number alone; Today shows the trip's number for the day. Only spending past the trip budget counts against your paycheck.

## Budget together

Settings → Budget together. One person starts a shared budget and sends the invite code; the other joins with it. Shared spending, settle-ups and a shared monthly budget sync between the two phones. Your half of each shared expense counts against your own daily number, whoever paid, and the difference shows as who owes who.

The invite is a tap-to-join link (`leftover://together?code=…`, with a web fallback); someone new keeps the code through onboarding and Today offers to join. Together also has a shared notes card: notes and a checklist either of you can tick off, with your partner's newest note on Today. "Delete it for both of us" removes the encrypted copy from the server and the other phone clears it on its next sync.

Everything is end-to-end encrypted with AES-256-GCM (`expo-crypto`) using a key that exists only inside the invite code. The server (`/api/h/:id/events` in `server/index.ts`) stores an ordered list of encrypted events on the Railway volume at `/data` and cannot read them. Writes need a token derived from the key. Code: `src/lib/household.ts` (crypto and sync), `src/lib/householdData.ts` (how events become balances).

## Also new

- **Business taxes:** hold back 15–35% of profit (25% by default), log payments, see the next US quarterly due date, with a reminder on Today two weeks before.
- **Net worth:** savings, investments, and anything you add (home, car, cash) minus your debts, with one value a month for the trend.
- **Your own categories:** add with an icon and colour, hide built-ins you do not use. Removing one moves its spending to Other.
- **Protection checklist:** insurance, a will, beneficiaries, documents, a credit freeze. Done items come up for review after a year.

## Data safety

- **Back up everything** (Settings) writes one JSON file with all data and opens the share sheet. **Restore from a backup** is in Settings and on the welcome screen. `src/lib/backup.ts`
- Amounts accept comma or dot decimals ("12,50" and "12.50"). Money and dates follow the phone's locale; yen has no decimals and kroner goes after the amount.

## Run it

```bash
npm install
```

```bash
npx expo start
```

Scan the QR code with Expo Go, or press `w` for the web preview.

```bash
npm run typecheck
```

```bash
npm run lint
```

## Flows

| Flow | Where |
| --- | --- |
| Onboarding: welcome, paycheck + pay schedule, pay yourself first, bills, reveal | `src/screens/Onboarding.tsx` |
| Paycheck and payday editor, with calendar | `src/screens/PlanEditor.tsx`, `src/components/PlanFields.tsx` |
| Bills and subscriptions, with due-date calendar | `src/screens/BillsScreen.tsx`, `src/components/BillsEditor.tsx` |
| Today: left-today ring, cycle stats, today's spending, upcoming bills | `src/screens/Today.tsx` |
| Add / edit / delete expense: keypad sheet with category chips | `src/screens/ExpenseEditor.tsx` |
| History grouped by day | `src/screens/History.tsx` |
| Insights: category ring, day-by-day bars, category list | `src/screens/Insights.tsx` |
| Settings: plan, bills, how it works, CSV export, privacy, support, delete all data | `src/screens/Settings.tsx` |

Routes live in `src/app/` and render the screens above.

## Web preview

```bash
npm run build:web
```

```bash
npm run serve:web
```

This runs `server/index.ts` with `tsx`, which serves the site, the APIs and `/mcp` on `PORT` (default 3000). For accounts locally, set `DATABASE_URL`; `DEV_INBOX=1` keeps sign-in emails in memory at `/api/dev/inbox` instead of sending them (never in production).

## Before you submit to the App Store

Already set:

- **Bundle ID / package:** `com.ugcmediakits.leftover` (iOS and Android). It becomes permanent once the app is on a store; change it in `app.json` before the first build if you want another.
- **Support email:** tayo@ugcmediakits.com (`src/config.ts`, the privacy policy and the support page).
- **Privacy Policy URL:** https://web-production-20224370.up.railway.app/privacy (served from `docs/privacy.html`).
- **Support URL:** https://web-production-20224370.up.railway.app/support (`docs/support.html`).

Things only you can do: check that the name "Leftover" is free on the App Store (or rename it in `app.json` and `src/config.ts`), and have an Apple Developer account (and a Google Play developer account for Android).

Build and submit with EAS:

```bash
npx eas-cli@latest build --platform ios --profile production
```

```bash
npx eas-cli@latest submit --platform ios
```

App Store Connect answers that match this build (confirm each against Apple's current definitions):

- **App Privacy:** nothing is collected for tracking or tied to anyone. Amounts never leave the phone; crypto price lookups send only coin names and are not stored; shared budgets are end-to-end encrypted so we cannot read them.
- **Sign-in required:** No, so no demo account is needed
- **Encryption:** the app uses standard encryption (HTTPS, and AES-256-GCM from the operating system for shared budgets). `usesNonExemptEncryption` is `false` on the basis that this is standard, mass-market encryption; confirm when App Store Connect asks.
- **Age rating:** 4+
- **Category:** Finance
- **Price:** Free, no in-app purchases
- **Screenshots:** 6.9" iPhone set is required. iPad is not, because `supportsTablet` is `false`
