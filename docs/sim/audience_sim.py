"""
Cold-traffic simulation of the Leftover audience plan: 12 weeks, every channel in the plan,
5,000 runs. Each run draws its own rates from ranges taken from public benchmarks, so the
result is a spread (P10 / P50 / P90), not one number.

Benchmarks the ranges come from (directional; see the plan for links):
- TikTok accounts under 2,000 followers: about 2,400 views per video on average (Metricool 2026);
  the average is pulled up by a few viral posts, so the typical (median) video is lower.
- Email opt-in pages: 3-10% of cold traffic, 15-30% warm (Leadpages 2026); ungated soft capture 13% (Erin May).
- App Store product page: about 25% overall, 32.8% for finance on iOS (AppTweak / Adapty).
- Finance apps: about 24% activation by day 2 (Airship), 4.5% retention at day 30 (AppsFlyer).
"""
import math
import random
import statistics

RUNS = 5000
WEEKS = 12
DAYS = WEEKS * 7
APP_STORE_LIVE_DAY = 21  # TestFlight beta for the first 3 weeks, then the App Store


def lognorm(median, sigma):
    return median * math.exp(random.gauss(0, sigma))


def u(a, b):
    return random.uniform(a, b)


def run():
    # Per-run rates (each run is one plausible world).
    tt_start, tt_end = u(150, 500), u(700, 2500)  # median views per video, week 1 -> week 12
    tt_sigma = u(1.0, 1.5)  # how heavy the viral tail is
    crosspost = u(0.3, 0.7)  # extra views from Reels, Shorts
    act_rate = u(0.0015, 0.006)  # viewers who tap the link or search for Leftover
    to_web = u(0.4, 0.7)  # of those, share who go to the calculator (rest straight to the App Store)

    reddit_start, reddit_end = u(2, 8), u(10, 45)  # visits a day
    pin_end = u(2, 25)  # Pinterest visits a day by week 12 (starts near 0)
    seo_end = u(5, 80)  # Google visits a day by week 12 (starts after week 6)

    web_calc = u(0.35, 0.6)  # visitors who use the calculator
    web_email = u(0.04, 0.13)  # visitors who give an email (soft capture)
    web_install = u(0.025, 0.07)  # visitors who install straight from the web page
    email_install = u(0.12, 0.3)  # subscribers who install during the 7-day course and after
    store_cr = u(0.22, 0.35)  # App Store page -> install
    waitlist_convert = u(0.3, 0.55)  # beta waitlist -> install at launch

    onboard = u(0.7, 0.85)  # install -> sees their number (one-screen start)
    activate = u(0.45, 0.65)  # of those -> first logged purchase
    account = u(0.2, 0.4)  # of activated -> makes an account
    d30 = u(0.06, 0.12)  # installs still using it at day 30
    k = u(0.03, 0.12)  # new installs from referrals and share cards, per activated user

    web = store = emails = 0.0
    waitlist = 0.0
    by = {k_: 0.0 for k_ in ['TikTok + Reels', 'Reddit', 'Pinterest', 'Google', 'Podcasts', 'Newsletter swaps', 'Creators', 'Paycheck Report press', 'Referrals']}
    installs_by = dict(by)
    views_total = 0.0
    weekly_installs = [0.0] * WEEKS

    def arrive(channel, visits_web, visits_store, day):
        nonlocal web, store, emails, waitlist
        web += visits_web
        store += visits_store
        by[channel] += visits_web + visits_store
        e = visits_web * web_email
        emails += e
        if day < APP_STORE_LIVE_DAY:
            # Before the App Store: people join the beta waitlist instead of installing.
            waitlist += visits_web * web_install + visits_store * store_cr * 0.5 + e * 0.5
            return 0.0
        inst = visits_web * web_install + visits_store * store_cr + e * email_install
        installs_by[channel] += inst
        return inst

    for day in range(DAYS):
        f = day / (DAYS - 1)
        w = day // 7
        inst_today = 0.0
        # TikTok: one video a day, re-posted to Reels and Shorts.
        median = tt_start * (tt_end / tt_start) ** f
        views = lognorm(median, tt_sigma) * (1 + crosspost)
        views_total += views
        acts = views * act_rate
        inst_today += arrive('TikTok + Reels', acts * to_web, acts * (1 - to_web), day)
        # Reddit answers, 15 minutes a day.
        r = reddit_start + (reddit_end - reddit_start) * f
        inst_today += arrive('Reddit', r * 0.85, r * 0.15, day)
        # Pinterest builds slowly.
        inst_today += arrive('Pinterest', pin_end * f ** 2, 0, day)
        # Google: almost nothing before week 6 on a new domain.
        if day >= 42:
            inst_today += arrive('Google', seo_end * ((day - 42) / (DAYS - 43)) ** 1.5, 0, day)
        # Podcasts: 4 guest spots from week 5, 4 more in weeks 9-12; listeners act over about 2 weeks.
        if 35 <= day < 84:
            spots_live = (min(day, 56) - 35) / 21 * 4 + (max(0, day - 56) / 28) * 4
            daily = spots_live * u(200, 2000) * u(0.004, 0.015) / 14
            inst_today += arrive('Podcasts', daily * 0.5, daily * 0.5, day)
        # Newsletter swaps: 2 in weeks 5-8, 2 in weeks 9-12.
        if day in (38, 49, 63, 77):
            subs = u(1000, 15000)
            clicks = subs * u(0.35, 0.5) * u(0.02, 0.05)
            inst_today += arrive('Newsletter swaps', clicks, 0, day)
        # Creator collaborations: 2 in weeks 5-8, 2 in weeks 9-12.
        if day in (40, 52, 66, 80):
            cv = lognorm(u(5000, 20000), 0.9)
            a = cv * u(0.004, 0.01)
            inst_today += arrive('Creators', a * 0.5, a * 0.5, day)
        # The Paycheck Report gets 0-3 write-ups in week 10.
        if day == 70:
            for _ in range(random.choice([0, 1, 1, 2, 3])):
                inst_today += arrive('Paycheck Report press', lognorm(500, 0.8), 0, day)
        if day == APP_STORE_LIVE_DAY:
            inst_today += waitlist * waitlist_convert
            installs_by['TikTok + Reels'] += waitlist * waitlist_convert * 0.6
            installs_by['Reddit'] += waitlist * waitlist_convert * 0.4
        # Referrals and share cards from people already using it.
        ref = inst_today * onboard * activate * k
        installs_by['Referrals'] += ref
        weekly_installs[w] += inst_today + ref

    installs = sum(weekly_installs)
    act = installs * onboard * activate
    return {
        'TikTok views (incl. Reels)': views_total,
        'Visitors (web + App Store page)': web + store,
        'Email subscribers': emails,
        'Installs': installs,
        'Saw their number': installs * onboard,
        'Logged a first purchase': act,
        'Made an account': act * account,
        'Still using at day 30': installs * d30,
        '_installs_by': installs_by,
        '_weekly': weekly_installs,
    }


def pct(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(p / 100 * len(xs)))]


random.seed(7)
results = [run() for _ in range(RUNS)]
keys = [k for k in results[0] if not k.startswith('_')]
print(f"{'12 weeks, cold traffic':34} {'P10':>9} {'P50':>9} {'P90':>9}")
for k in keys:
    xs = [r[k] for r in results]
    print(f"{k:34} {pct(xs,10):9,.0f} {pct(xs,50):9,.0f} {pct(xs,90):9,.0f}")
print()
print('Installs by channel (median of runs)')
chans = results[0]['_installs_by'].keys()
med_inst = statistics.median([r['Installs'] for r in results])
for c in chans:
    m = statistics.median([r['_installs_by'][c] for r in results])
    print(f"  {c:26} {m:7,.0f}  ({m / med_inst:4.0%})")
print()
print('Installs per week (P50)')
print('  ' + ' '.join(f"w{i+1}:{pct([r['_weekly'][i] for r in results],50):.0f}" for i in range(WEEKS)))
print()
# What moves the result most: correlate each run's installs with its drawn inputs by re-running with one input fixed high/low.
