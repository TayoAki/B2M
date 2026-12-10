<?php
/**
 * Plugin Name: Nyoni Couture App Bridge
 * Description: Connects the Nyoni Couture app. Adds [nyoni_button] and [nyoni_app] shortcodes, an optional floating "Get my size" button and a size link on product pages. Receives Square webhooks at /wp-json/nyoni/v1/square-webhook and forwards them to the app so customers get order updates,, emails app sign-in codes through this site's mail set-up (/wp-json/nyoni/v1/app-mail), and tells the app when a website order changes status.
 * Version: 1.3.0
 * Requires PHP: 7.4
 *
 * Settings go in wp-config.php (never in the database or this file):
 *
 *   define('NYONI_SQUARE_SIGNATURE_KEY', '...');   // from the Square webhook subscription
 *   define('NYONI_APP_API_URL', 'https://api-production-72191730.up.railway.app');
 *   define('NYONI_APP_BRIDGE_SECRET', '...');      // same value as BRIDGE_SECRET on Railway
 *   // Only if the site is behind a proxy that changes the URL WordPress sees:
 *   // define('NYONI_SQUARE_NOTIFICATION_URL', 'https://nyonicouture.com/wp-json/nyoni/v1/square-webhook');
 */

if (!defined('ABSPATH')) {
    exit;
}

// Buttons, the embedded app and size links on the website (1.3+).
require_once __DIR__ . '/site-buttons.php';

/** The exact URL registered in Square; Square signs this URL followed by the raw body. */
function nyoni_app_bridge_notification_url() {
    if (defined('NYONI_SQUARE_NOTIFICATION_URL') && NYONI_SQUARE_NOTIFICATION_URL) {
        return NYONI_SQUARE_NOTIFICATION_URL;
    }
    return rest_url('nyoni/v1/square-webhook');
}

/** Square's check: base64(HMAC-SHA256(signature key, notification URL + raw body)). */
function nyoni_app_bridge_square_signature_ok($url, $raw, $signature, $key) {
    if (!$key || !$signature) {
        return false;
    }
    $expected = base64_encode(hash_hmac('sha256', $url . $raw, $key, true));
    return hash_equals($expected, $signature);
}

/** What the app API checks: base64(HMAC-SHA256(bridge secret, raw body)). */
function nyoni_app_bridge_sign($raw, $secret) {
    return base64_encode(hash_hmac('sha256', $raw, $secret, true));
}

function nyoni_app_bridge_handle(WP_REST_Request $request) {
    $raw = $request->get_body();
    $key = defined('NYONI_SQUARE_SIGNATURE_KEY') ? NYONI_SQUARE_SIGNATURE_KEY : '';
    $signature = $request->get_header('x-square-hmacsha256-signature');

    if (!nyoni_app_bridge_square_signature_ok(nyoni_app_bridge_notification_url(), $raw, $signature, $key)) {
        return new WP_REST_Response(array('ok' => false, 'reason' => 'bad_signature'), 403);
    }

    $event = json_decode($raw, true);
    // Lets other Nyoni code on this site react to Square events too.
    do_action('nyoni_square_event', $event);

    $api = defined('NYONI_APP_API_URL') ? rtrim(NYONI_APP_API_URL, '/') : '';
    $secret = defined('NYONI_APP_BRIDGE_SECRET') ? NYONI_APP_BRIDGE_SECRET : '';
    if (!$api || !$secret) {
        // Not configured yet: accept, so Square does not keep retrying.
        return new WP_REST_Response(array('ok' => true, 'forwarded' => false), 200);
    }

    $response = wp_remote_post($api . '/v1/square/events', array(
        'timeout' => 8, // Square waits 10 seconds for a reply.
        'headers' => array(
            'content-type' => 'application/json',
            'x-nyoni-signature' => nyoni_app_bridge_sign($raw, $secret),
        ),
        'body' => $raw,
    ));

    $code = is_wp_error($response) ? 0 : (int) wp_remote_retrieve_response_code($response);
    if ($code >= 200 && $code < 300) {
        return new WP_REST_Response(array('ok' => true, 'forwarded' => true), 200);
    }
    // Ask Square to retry later; it resends failed events with backoff.
    error_log('Nyoni app bridge: forward failed, status ' . $code);
    return new WP_REST_Response(array('ok' => false, 'reason' => 'forward_failed'), 502);
}

/** The app API's check, used in reverse: a request from the app must carry this signature. */
function nyoni_app_bridge_signature_ok($raw, $signature, $secret) {
    if (!$secret || !$signature) {
        return false;
    }
    return hash_equals(nyoni_app_bridge_sign($raw, $secret), $signature);
}

/**
 * Emails a sign-in code for the app. The email is written here from a fixed template, so even
 * someone holding the bridge secret could only send sign-in codes, not arbitrary emails.
 * Returns true, or an error string.
 */
function nyoni_app_bridge_validate_mail_request($payload, $now) {
    if (!is_array($payload)) {
        return 'bad_request';
    }
    $to = isset($payload['to']) ? sanitize_email($payload['to']) : '';
    if (!$to || !is_email($to) || $to !== $payload['to']) {
        return 'bad_email';
    }
    if (!isset($payload['code']) || !preg_match('/^\d{6}$/', (string) $payload['code'])) {
        return 'bad_code';
    }
    // Refuse old or replayed requests.
    $at = isset($payload['at']) ? (int) floor($payload['at'] / 1000) : 0;
    if (abs($now - $at) > 300) {
        return 'stale';
    }
    return true;
}

function nyoni_app_bridge_mail(WP_REST_Request $request) {
    $raw = $request->get_body();
    $secret = defined('NYONI_APP_BRIDGE_SECRET') ? NYONI_APP_BRIDGE_SECRET : '';
    if (!nyoni_app_bridge_signature_ok($raw, $request->get_header('x-nyoni-signature'), $secret)) {
        return new WP_REST_Response(array('ok' => false, 'reason' => 'bad_signature'), 403);
    }
    $payload = json_decode($raw, true);
    $valid = nyoni_app_bridge_validate_mail_request($payload, time());
    if ($valid !== true) {
        return new WP_REST_Response(array('ok' => false, 'reason' => $valid), 400);
    }
    $to = $payload['to'];
    $code = $payload['code'];

    // At most 5 codes an hour to one address, whatever the app asks for.
    $key = 'nyoni_app_mail_' . md5(strtolower($to));
    $count = (int) get_transient($key);
    if ($count >= 5) {
        return new WP_REST_Response(array('ok' => false, 'reason' => 'too_many'), 429);
    }
    set_transient($key, $count + 1, HOUR_IN_SECONDS);

    $site = get_bloginfo('name') ?: 'Nyoni Couture';
    $subject = sprintf('%s is your %s sign-in code', $code, $site);
    $body = implode("\n\n", array(
        sprintf('Your %s app sign-in code is:', $site),
        $code,
        'It works for 10 minutes. If you did not ask for it, you can ignore this email; nobody can sign in without the code.',
        $site,
    ));
    $sent = wp_mail($to, $subject, $body, array('Content-Type: text/plain; charset=UTF-8'));
    return new WP_REST_Response(array('ok' => (bool) $sent), $sent ? 200 : 502);
}

/** What the app needs to know about a website order: no addresses, items or payment details. */
function nyoni_app_bridge_woo_payload($order_id, $old_status, $new_status, $order) {
    return array(
        'type' => 'woo.order',
        'order_id' => (int) $order_id,
        'number' => (string) $order->get_order_number(),
        'status' => (string) $new_status,
        'old_status' => (string) $old_status,
        'customer_id' => (int) $order->get_customer_id(),
        'email' => strtolower((string) $order->get_billing_email()),
        'url' => (string) $order->get_view_order_url(),
        'at' => time() * 1000,
    );
}

/** Website order status changes go to the app, so the customer gets a notification. */
function nyoni_app_bridge_woo_status($order_id, $old_status, $new_status, $order = null) {
    $api = defined('NYONI_APP_API_URL') ? rtrim(NYONI_APP_API_URL, '/') : '';
    $secret = defined('NYONI_APP_BRIDGE_SECRET') ? NYONI_APP_BRIDGE_SECRET : '';
    if (!$api || !$secret) {
        return;
    }
    if (!$order) {
        $order = wc_get_order($order_id);
    }
    if (!$order) {
        return;
    }
    $raw = wp_json_encode(nyoni_app_bridge_woo_payload($order_id, $old_status, $new_status, $order));
    // Fire and forget: never slow down checkout or the admin screen.
    wp_remote_post($api . '/v1/woo/events', array(
        'blocking' => false,
        'timeout' => 3,
        'headers' => array(
            'content-type' => 'application/json',
            'x-nyoni-signature' => nyoni_app_bridge_sign($raw, $secret),
        ),
        'body' => $raw,
    ));
}
add_action('woocommerce_order_status_changed', 'nyoni_app_bridge_woo_status', 10, 4);

add_action('rest_api_init', function () {
    register_rest_route('nyoni/v1', '/app-mail', array(
        'methods' => 'POST',
        'callback' => 'nyoni_app_bridge_mail',
        // Called by the app's server, not a logged-in user; the signature is the protection.
        'permission_callback' => '__return_true',
    ));

    register_rest_route('nyoni/v1', '/square-webhook', array(
        'methods' => 'POST',
        'callback' => 'nyoni_app_bridge_handle',
        // Public by design: Square cannot log in. The signature check is the protection.
        'permission_callback' => '__return_true',
    ));
});
