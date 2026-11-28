# Nyoni Couture: suit sizing app

A mobile app for Nyoni Couture that tells you your suit size from two photos, and lets you design a suit in those sizes.

Built with Expo (React Native, SDK 58). No account, no paywall, no ads, no tracking.

## The one thing it makes easier

Getting the right suit size without a tape measure or a tailor. Most online suit returns come from people measuring themselves wrong, and from boxed suits pairing a jacket with trousers 6" smaller whether or not that matches your body. B2M gives you a jacket size, a trouser size and a plain answer on whether to buy a boxed suit or separates.

## Flows

| # | Flow | Screens | Pattern borrowed from (Mobbin, iOS) |
|---|------|---------|--------------------------------------|
| 1 | Welcome | `welcome` | Single value screen, one button |
| 2 | Basics: height, weight, fit | `basics` | [UNIQLO MySize Assist](https://mobbin.com/flows/60470517-489b-4f4c-8d43-baa5109f4c08), [Amazon height and weight](https://mobbin.com/flows/ef1bb2cc-a342-4807-bcfa-694e02964e01) |
| 3 | Scan prep, consent, camera permission | `scan/prep` | [Noom body scan](https://mobbin.com/flows/3b7b750c-ef78-405b-89af-b3f0fe0ba1e6), [Lightyear camera priming](https://mobbin.com/screens/b1dcf3c2-d916-4472-82c3-d1046498a348) |
| 4 | Camera capture: front, then side, with outline, timer and voice prompts | `scan/capture` | [UNIQLO MySize Camera](https://mobbin.com/flows/0f980d52-29c5-4de7-9fa4-09f10a574fb1), [Tempo body scan](https://mobbin.com/flows/1ee74b2c-4814-4661-a70b-cf46798722fc) |
| 5 | Analysing, with retake and fallback states | `scan/analyzing` | Tempo "analyzing your scan" |
| 6 | My sizes: jacket, trousers, shirt, separates advice, tailor notes, share | `(tabs)/index` | UNIQLO "Your information" measurement list |
| 7 | Edit measurements by hand | `measurements` | [MacroFactor body metrics](https://mobbin.com/flows/be5416bf-fab5-4c26-8652-ffc04b0c469f) |
| 8 | Build your own suit: cloth, jacket, trousers, finish, summary, share spec | `builder`, `(tabs)/build` | [Crate & Barrel fabric options](https://mobbin.com/flows/1dd8161c-9fd7-4d01-a0f4-f19cf3195889), [IKEA customize](https://mobbin.com/flows/f1c32ad8-935c-4f60-ac5b-90fc03060036) |
| 9 | Settings: units, support, privacy, terms, delete all data | `(tabs)/settings`, `legal/*` | [Handshake account settings](https://mobbin.com/screens/018ae1a3-b344-4553-b6ae-71bba17a5e3f) |

## Run it

```bash
npm install
cp .env.example .env   # then fill in the values
npm run server         # API on :8787 (needs LLM_API_KEY; set GEOMETRY_URL to use the geometry service)
npx expo start
```

The camera needs a development build or a real device (`npx expo run:ios`, or `eas build --profile development`). `npm test` runs the sizing and API tests; `npm run typecheck` checks types.

## How the scan works

1. **Hands-free capture.** Once the phone is propped upright and still (`src/lib/level.ts`), the app counts down and takes a front photo (arms held out) and a side photo, with voice prompts.
2. **Framing check per photo.** `POST /v1/check` first asks the geometry service (free, ~0.1 s: whole body in frame, facing the right way, arms clear), then a fast AI model (lighting, loose clothes). A bad photo is retaken on the spot.
3. **Two readers, one scan.** `POST /v1/measure` sends both photos to:
   - the **geometry service** (`geometry/`, Python + MediaPipe): measures from 33 body points and the person's outline. Lengths are distances between joints; chest, waist, hips and neck are ellipses from front width and side depth. Scale comes from the person's height.
   - an **AI vision model**, which estimates measurements and writes the tailor notes.
4. **Which numbers are shown** is set per measurement in `server/scan-config.json`. Until tailor data proves the geometry is more accurate, the app shows the AI numbers and records both.

Photos are never stored by either service.

## Accounts

Signing in is optional. An app account is the customer's WooCommerce account on nyonicouture.com:
- **Email code:** the API makes a 6-digit code (10 minutes, 5 tries) and the WordPress plugin emails it through the site's mail set-up (`/nyoni/v1/app-mail`).
- **Sign in with Apple** (iPhone): the API checks Apple's signed token.
- A new email creates a WooCommerce customer; an existing one signs in to it. Square customers with the same email are linked, so store purchases and invoices reach the phone.
- Measurements, sizes and design choices are backed up to the customer's WordPress account (`nyoni_app_profile` meta) and merged on sign-in (newer sizes win; designs from both phones are kept).
- Settings → Delete account deletes the WordPress customer (never a staff account) and the server's records.

To turn accounts on: in WooCommerce → Settings → Advanced → REST API, add a key with **Read/Write** access, put the key and secret in Railway as `WOO_KEY` and `WOO_SECRET`, and install plugin version 1.2 (`wordpress/`).

## Shop, orders and notifications

- **Shop** (`src/app/(tabs)/shop.tsx`, `product/[id].tsx`): products marked visible online in Square, with stock per active store, refreshed every few minutes. Jacket sizes are read from variation names such as `40us - 50eu`, so the shop can show what is in stock in the customer's scanned size.
- **Checkout**: the API creates a Square payment link for one item (pickup at a chosen store, or delivery with an address at checkout; tipping off). The customer pays on Square's page, then returns to the app.
- **My orders** (`src/app/orders.tsx`): orders placed from this install, with live status from Square.
- **Notifications**: offered once after the first sizes, with offers as a separate unticked choice (App Store guideline 4.5.4). Settings has a switch for each kind:
  - *Order updates*: confirmed, ready for pickup, shipped, cancelled, new invoice, invoice paid. Square sends events to the WordPress plugin in `wordpress/`, which forwards them signed to `POST /v1/square/events`.
  - *Reminders*: re-measure after six months, finish an unsaved design. Scheduled on the phone.
  - *New arrivals and offers*: sent by staff from the **staff page** (below), only to phones that opted in.
  - *Back in stock*: on a sold-out size, "Tell me when it's back" saves an alert. The server checks stock every 90 seconds and sends one notification when the size returns at any store.
  - *Website orders*: plugin 1.2 forwards WooCommerce order status changes (processing, completed, on hold, cancelled, refunded) to `POST /v1/woo/events`; the signed-in customer's phones are told once per status.
- The server keeps devices and order links in `/data/app-state.json` on the Railway volume. "Delete all my data" removes them.

### Bag, saved items, fittings and the inbox

- **Bag** (`src/app/bag.tsx`): up to 10 pieces, 1 to 3 of each, paid in one Square checkout. Pickup needs one store with everything; delivery goes to the store with most of the bag, and the order note tells staff where any other piece is.
- **Saved** (`src/app/saved.tsx`): the heart on a product. Kept on the phone and in the account backup.
- **Fittings** (`src/app/fittings/`): booked straight into Square Appointments (services, stores and staff come from Square). Times are searched two days at a time (Square samples long searches), never before 8 AM or after 9 PM, and only within each store's hours. Square makes or finds the customer by email and emails the confirmation. Services whose description mentions a deposit open the store's Square booking page instead, because API bookings can't take a card. The server sends reminders the day before and two hours before, and tells the customer when staff move, confirm or cancel (Square `booking.created` and `booking.updated` events). Customers can cancel in the app when "allow customers to cancel" is on in Square.
- **Order a designed suit** (builder → Summary → *Order this suit*): books the bespoke service (the Square service named Bespoke/Custom) with the design attached. The server keeps a design sheet (AI photo, every choice, sizes and measurements) at a private link put in the Square booking note, for the tailor.
- **Deposits**: any service whose Square description mentions a deposit takes it in the app through a Square checkout (amount = the service price, else `DEFAULT_DEPOSIT_CENTS`). Unpaid after `DEPOSIT_MINUTES` (60), the time is released and the customer told. Cancelled in the app 24 hours or more ahead, the deposit is refunded automatically (Square Refunds); later, the app warns that it is kept. If a refund fails, the booking is marked for staff to refund by hand.
- **Inbox** (`src/app/inbox.tsx`, bell on My sizes): the last 50 notifications sent to the phone, kept on the server, so a missed push isn't lost.

### Staff page: segmented announcements

Open `https://api-production-72191730.up.railway.app/admin` and enter `PUSH_ADMIN_TOKEN` (Railway, api service, Variables). Pick who gets it by any mix of:
- jacket size from their scan, store (chosen in Settings → My store, or where they bought), iPhone or Android;
- scanned or not, signed in or not, bought anything, bought or never bought a category;
- active in the last N days, inactive for N days, no purchase for N days.

The reach count updates as you choose. Save a filter as a named segment to reuse it. Each message has a title, text and the screen it opens (shop, a category, My orders). The **Sent** table shows each campaign's reach, opens and open rate (an open is counted once per phone when someone taps the notification). `npm run announce` still works from a terminal.

**To make pushes work** (needs your Expo and Apple/Google accounts):
1. `npx eas-cli@latest init` to create the EAS project; it writes `extra.eas.projectId` into `app.json`. Commit that.
2. iOS: on the first `eas build`, let EAS create the Apple push key (needs the paid Apple Developer account).
3. Android: add Firebase (FCM v1) credentials with `eas credentials` (docs.expo.dev/push-notifications/fcm-credentials).
4. Optional: turn on enhanced push security in the Expo dashboard and set `EXPO_ACCESS_TOKEN` on Railway.
5. Install the WordPress plugin and the Square webhook: `wordpress/README.md`.

## Calibration and accuracy

The scan's real accuracy is only known from tape measurements. In the app, **Settings → Tailor check**: straight after a scan, a Nyoni tailor enters their tape measurements and the sizes that fit best, with the customer's consent. The scan's numbers stay hidden until the tailor saves. Records hold measurements, height, weight and fit only (no photos or names) and are kept on a Railway volume.

```bash
CALIBRATION_URL=https://<api domain> CALIBRATION_TOKEN=<token> npm run calibrate
```

This prints the average error, bias and share within 1" for each measurement and method (tested on people left out of the fit), plus how often the jacket and trouser sizes matched what fitted. Add `--write` to save new fits to `geometry/calibration.json` and `server/scan-config.json`; a measurement only changes once it has 8 or more tailor checks. Commit and push both files to deploy. Aim for 15–20 people across a range of builds, then repeat as more fittings come in.

## Before you submit to the App Store

- [ ] Host `server/` (Railway, Fly, Render: start command `node index.mjs`) and set `EXPO_PUBLIC_API_URL`. Without it the scan falls back to the height-and-weight estimate.
- [ ] Set `EXPO_PUBLIC_SUPPORT_EMAIL` and `EXPO_PUBLIC_COMPANY`, then run `node scripts/build-legal.mjs` and host `docs/` (GitHub Pages works). App Store Connect needs the privacy policy URL and a support URL.
- [ ] Change `bundleIdentifier` / `package` in `app.json` to your own.
- [ ] Have the privacy policy and terms reviewed, and confirm your AI provider's terms match what the policy says about not training on photos.
- [ ] App Privacy answers: Photos (not linked to identity, used for app functionality, not stored), Body measurements stay on device. No tracking.
- [ ] In the review notes, tell the reviewer the scan needs a clothed full-body photo and that "Skip photos" and manual entry work without a camera.
- [ ] `eas build --platform ios --profile production`, then `eas submit`.

Already covered in the app: camera purpose string, consent before photos go to a third-party AI service, no sign-in required, in-app privacy policy and terms, in-app data deletion, support contact, no placeholder content.
