# Audience plan: rating and cold-traffic simulation

Simulation of [audience-plan.md](audience-plan.md) for the first 12 weeks, starting from zero followers, zero emails and a new domain. Script: [sim/audience_sim.py](sim/audience_sim.py) (5,000 runs, `python3 docs/sim/audience_sim.py`). Each run draws every rate from a benchmark range, so the result is a spread, not one number.

## Result after 12 weeks

| | P10 (bad luck) | P50 (typical) | P90 (good luck) |
|---|---:|---:|---:|
| TikTok views (incl. Reels, Shorts) | 128,000 | 204,000 | 331,000 |
| Visitors (web + App Store page) | 3,900 | 5,200 | 7,000 |
| Email subscribers | 200 | 360 | 590 |
| **Installs** | **375** | **530** | **745** |
| Saw their number | 290 | 410 | 585 |
| Logged a first purchase | 155 | 225 | 330 |
| Made an account | 42 | 67 | 106 |
| Still using at day 30 | 30 | 47 | 72 |

- Chance of 1,000+ installs in 12 weeks: about 1%.
- Chance of 1,000+ emails: under 1%. The plan's targets (5,000 emails, 20,000 followers by week 12) assume a viral hit; the simulation gives that about a 1-in-100 chance.
- Installs grow every week: roughly 25 a week after the App Store launch in week 4, about 100 a week by weeks 11–12. Most growth comes after week 12 (Google, Pinterest and the email list compound).

**Installs by channel (typical run):** Reddit 23%, TikTok + Reels 21%, creator collaborations 14%, Google 8%, Paycheck Report press 8%, newsletter swaps 6%, podcasts 5%, Pinterest 4%, referrals 3%.

## What moves the result most

Correlation between each input and installs, across the 5,000 runs:

| Lever | Effect |
|---|---:|
| Visitors who install from the web page | +0.41 |
| Viewers who tap the link or search "Leftover" | +0.28 |
| Reddit visits a day | +0.27 |
| App Store page conversion | +0.21 |
| TikTok views growth | +0.19 |
| Email capture rate | +0.16 |
| Google visits | +0.15 |
| A viral video | +0.14 |

Conversion beats reach. Doubling how many visitors install from the page does more than doubling views.

## Rating: 6.5 / 10

| Area | Score | Notes |
|---|---:|---|
| Strategy and positioning | 9 | One clear promise (what's left until payday), a main platform, formats that repeat, owned channels |
| Content engine | 8 | Daily formats, calculators and original data are proven; a realistic workload for one person |
| Conversion path | 5 | Viewers go TikTok → calculator → email → app, and each hop loses most people. Nothing tested yet |
| Measurement | 4 | "How did you hear" and links tagged by channel aren't built, so you can't tell what works |
| Targets | 3 | About 10× the simulated typical case. Missing them in week 4 will read as failure when it's normal |
| Risk spread | 6 | Leans on TikTok and creator luck; no paid test to buy data quickly |

## Changes that raise the typical outcome

1. **Install button straight from the calculator result** ("Get this number every day"), with a QR code on desktop. It's the biggest lever.
2. **Smart App Banner and a deep link** so a TikTok tap opens the App Store page in one step, not a link-in-bio page.
3. **Ship to the App Store before posting daily.** Waitlist signups during the beta lose about half.
4. **Measure before scaling:** "How did you hear", tagged links per channel, App Store Connect campaign links.
5. **A $300–500 Apple Search Ads test in week 4** to get conversion data that doesn't depend on going viral.
6. **Reset the week-12 targets:** 500–750 installs, 400 emails, 3,000–5,000 followers. A breakout video is upside, not the plan.

With 1–3 in place (web install 6–10%, link taps +50%), the same simulation's typical case is around 900–1,100 installs.

## Benchmarks used

- TikTok views per video by account size: [Metricool 2026 study](https://metricool.com/tiktok-study/)
- TikTok engagement: [Socialinsider](https://www.socialinsider.io/social-media-benchmarks/tiktok)
- App Store page conversion: [AppTweak](https://www.apptweak.com/en/aso-blog/average-app-conversion-rate-per-category), [Adapty](https://adapty.io/blog/app-store-conversion-rate/)
- Opt-in pages: [Leadpages](https://www.leadpages.com/blog/landing-page-conversion-rate), [Unbounce](https://unbounce.com/conversion-benchmark-report/)
- Finance app activation and retention: [Business of Apps](https://www.businessofapps.com/data/app-retention-rates/), [EMARKETER / Airship](https://www.emarketer.com/)
- Link-in-bio taps (0.15–0.6% of views) is an assumption; no public benchmark was found.
