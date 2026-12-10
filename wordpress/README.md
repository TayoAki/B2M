# Nyoni Couture App Bridge (WordPress plugin)

Version 1.3 puts the app on the website (buttons, the embedded app, a size link on product
pages), as well as connecting Square, sign-in emails and order updates.

## Put the app on the website

### 1. Install or update the plugin

Plugins → Add New → Upload Plugin → choose `nyoni-app-bridge-1.3.0.zip` → Install → Activate
(on staging4 first). Updating from 1.2 keeps its settings: they live in `wp-config.php`.

### 2. Add buttons and the app to pages

Paste a shortcode into any page or post (in the block editor, use a **Shortcode** block):

| Shortcode | What it shows |
|---|---|
| `[nyoni_button to="size"]` | Gold **Get your suit size** button: new visitors start the scan, returning ones see their sizes |
| `[nyoni_button to="builder"]` | **Build your suit** (the custom suit builder, $1,400) |
| `[nyoni_button to="scan"]` | **Scan with your phone** |
| `[nyoni_button to="fitting"]` | **Book a fitting** |
| `[nyoni_button to="shop"]` | **Shop in your size** |
| `[nyoni_button to="people"]` | **Measure someone else** (weddings, family) |
| `[nyoni_button to="builder" label="Design yours" style="outline"]` | Your own wording; `style="outline"` for an outlined button |
| `[nyoni_app to="builder" height="860"]` | The app **inside the page** on computers and tablets; on phones, a button that opens it full screen |

Suggested places:

- **Custom suits page:** `[nyoni_app to="builder"]` with `[nyoni_button to="fitting" style="outline"]` under it.
- **Home page hero:** `[nyoni_button to="size"]` next to the shop button.
- **Weddings page:** `[nyoni_button to="people" label="Measure your groomsmen"]`.
- **Every page:** the floating **Get my size** button (step 3).

The scan works best opened full screen on the customer's phone (it needs the camera and the
speaker), which is what the buttons do. Something saved inside an embedded app is kept apart
from the same app opened full screen (browsers keep embedded sites' storage separate), so
send people to the full-screen app for the scan.

### 3. Optional settings in `wp-config.php`

```php
define('NYONI_APP_WEB_URL', 'https://app.nyonicouture.com'); // once the app has its own address (step 4)
define('NYONI_APP_FLOATING_BUTTON', true);   // "Get my size" button on every page (not cart or checkout)
define('NYONI_APP_PRODUCT_BUTTON', false);   // turn off "Find my size" under Add to cart on products
```

Without `NYONI_APP_WEB_URL` the buttons point at the test address
(`https://web-production-abecc220.up.railway.app`).

### 4. Give the app its own address (recommended)

So customers see `app.nyonicouture.com` rather than a Railway address:

1. **Railway** → project `nyoni-couture-fit` → `web` service → Settings → Networking →
   **Custom Domain** → `app.nyonicouture.com`. Railway shows a CNAME target.
2. **Your DNS** (where nyonicouture.com's domain is managed): add a **CNAME** record, name
   `app`, value the target Railway showed. Wait for Railway to show the domain as active
   (minutes to an hour); it sets up HTTPS itself.
3. Optionally the same for the API: `api` service → Custom Domain → `api.nyonicouture.com`.
4. On Railway, set these and redeploy (both services):
   - `web`: `EXPO_PUBLIC_WEB_URL=https://app.nyonicouture.com` (and
     `EXPO_PUBLIC_API_URL=https://api.nyonicouture.com` if you did step 3)
   - `api`: `PUBLIC_URL=https://api.nyonicouture.com` if you did step 3 (Square checkout
     return links and design sheets use it)
5. In `wp-config.php`: `define('NYONI_APP_WEB_URL', 'https://app.nyonicouture.com');` and,
   if the API moved, `NYONI_APP_API_URL` to the new API address.

Shared links to the app show a Nyoni preview card (logo, "Made to measure"), and on phones
"Add to Home Screen" gives it the Nyoni icon.

## Connecting Square, sign-in emails and order updates

Receives Square webhooks at `https://nyonicouture.com/wp-json/nyoni/v1/square-webhook`, checks Square's signature, and forwards each event to the app's API, which sends customers push notifications about their orders and invoices.

## Install

1. Copy the `nyoni-app-bridge` folder into `wp-content/plugins/` (staging first: staging4.nyonicouture.com).
2. Add to `wp-config.php`, above "That's all, stop editing" (the plugin also emails app sign-in codes and sends WooCommerce order updates, using the same bridge secret):

   ```php
   define('NYONI_SQUARE_SIGNATURE_KEY', '<from step 4>');
   define('NYONI_APP_API_URL', 'https://api-production-72191730.up.railway.app');
   define('NYONI_APP_BRIDGE_SECRET', '<BRIDGE_SECRET from Railway: nyoni-couture-fit, api service, Variables>');
   ```

3. Activate **Nyoni Couture App Bridge** under Plugins. Check `https://<site>/wp-json/nyoni/v1` now lists `/nyoni/v1/square-webhook`.
4. In the Square Developer Dashboard, open the app, then **Webhooks → Subscriptions → Add subscription**:
   - URL: `https://nyonicouture.com/wp-json/nyoni/v1/square-webhook` (or the staging4 URL for staging)
   - Events: `payment.created`, `payment.updated`, `order.updated`, `order.fulfillment.updated`, `invoice.published`, `invoice.payment_made`, `booking.created`, `booking.updated`
   - Save, then copy the subscription's **Signature key** into `NYONI_SQUARE_SIGNATURE_KEY`.
5. Use **Send test event** in Square. The plugin should reply 200. In Railway's api logs you'll see `square event ... not_ours` (test events aren't app orders), which means the whole chain works.

The existing Inventory Bridge and Shelby webhooks are separate subscriptions and are not affected.

## How it behaves

- Rejects anything without a valid Square signature (403).
- Forwards the raw event, signed with `NYONI_APP_BRIDGE_SECRET`, to `/v1/square/events`.
- If forwarding fails it replies 502, so Square retries the event later.
- Fires a `nyoni_square_event` action with the decoded event, for other code on the site.
- **App sign-in codes** (1.1+): `POST /nyoni/v1/app-mail`, signed by the app's API, sends the 6-digit code with `wp_mail` (fixed template, at most 5 per address per hour).
- **Website order updates** (1.2+): when a WooCommerce order changes status, posts the order number, status, customer ID and email to the app's `/v1/woo/events` (signed, non-blocking, so checkout is never slowed). Customers signed in to the app with the same account or email get a notification.

`php test-signatures.php` checks the signature code without WordPress.
