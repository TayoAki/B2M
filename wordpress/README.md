# Nyoni Couture App Bridge (WordPress plugin)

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
