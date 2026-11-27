<?php
/**
 * Plugin Name: Nyoni Couture App Bridge
 * Description: Receives Square webhooks at /wp-json/nyoni/v1/square-webhook, checks Square's signature, and forwards order, payment and invoice events to the Nyoni Couture app so customers get push notifications.
 * Version: 1.0.0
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

add_action('rest_api_init', function () {
    register_rest_route('nyoni/v1', '/square-webhook', array(
        'methods' => 'POST',
        'callback' => 'nyoni_app_bridge_handle',
        // Public by design: Square cannot log in. The signature check is the protection.
        'permission_callback' => '__return_true',
    ));
});
