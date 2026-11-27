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
npm run server         # measurement API on :8787 (needs LLM_API_KEY)
npx expo start
```

The camera needs a development build or a real device (`npx expo run:ios`, or `eas build --profile development`). `npm test` runs the sizing and API tests; `npm run typecheck` checks types.

## How the scan works

1. The app takes a front and a side photo, shrinks them, and posts them with height and weight to `POST /v1/measure`.
2. `server/` (plain Node, no dependencies) sends them to a vision model through any OpenAI-compatible endpoint and validates the reply. Photos are held in memory only.
3. The app blends the model's reading with a height-and-weight estimate (`src/lib/estimate.ts`) so one bad reading cannot produce an absurd size, then maps measurements to sizes (`src/lib/sizing.ts`).

The scan is hands-free. Once the phone is propped upright and still (`src/lib/level.ts`), the app counts down, takes the front and side photos with voice prompts, and checks each one with a fast model (`POST /v1/check`) so a bad photo is retaken on the spot.

The suit builder previews every design as an AI-generated photo (`POST /v1/render`, which sends design choices only). The photo updates a moment after the last change, so quick taps make one photo, not one each. Saved designs keep their photo as a file on the phone.

Results are estimates, and the app says so. Sizing is men's US suit sizing (chest in inches plus S/R/L/XL length) with EU and UK equivalents.

## Before you submit to the App Store

- [ ] Host `server/` (Railway, Fly, Render: start command `node index.mjs`) and set `EXPO_PUBLIC_API_URL`. Without it the scan falls back to the height-and-weight estimate.
- [ ] Set `EXPO_PUBLIC_SUPPORT_EMAIL` and `EXPO_PUBLIC_COMPANY`, then run `node scripts/build-legal.mjs` and host `docs/` (GitHub Pages works). App Store Connect needs the privacy policy URL and a support URL.
- [ ] Change `bundleIdentifier` / `package` in `app.json` to your own.
- [ ] Have the privacy policy and terms reviewed, and confirm your AI provider's terms match what the policy says about not training on photos.
- [ ] App Privacy answers: Photos (not linked to identity, used for app functionality, not stored), Body measurements stay on device. No tracking.
- [ ] In the review notes, tell the reviewer the scan needs a clothed full-body photo and that "Skip photos" and manual entry work without a camera.
- [ ] `eas build --platform ios --profile production`, then `eas submit`.

Already covered in the app: camera purpose string, consent before photos go to a third-party AI service, no sign-in required, in-app privacy policy and terms, in-app data deletion, support contact, no placeholder content.
