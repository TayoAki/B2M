<?php
// php test-signatures.php  -- checks the signature helpers without WordPress.
define('ABSPATH', __DIR__);
function add_action() {}
require __DIR__ . '/nyoni-app-bridge.php';

$fail = 0;
function check($name, $ok) { global $fail; echo ($ok ? 'ok   ' : 'FAIL ') . $name . "\n"; if (!$ok) $fail++; }

$url = 'https://nyonicouture.com/wp-json/nyoni/v1/square-webhook';
$raw = '{"event_id":"e1","type":"payment.updated"}';
$key = 'square-signature-key';
$good = base64_encode(hash_hmac('sha256', $url . $raw, $key, true));
check('accepts a correct Square signature', nyoni_app_bridge_square_signature_ok($url, $raw, $good, $key));
check('rejects a changed body', !nyoni_app_bridge_square_signature_ok($url, $raw . ' ', $good, $key));
check('rejects the staging URL signature on production', !nyoni_app_bridge_square_signature_ok(str_replace('nyonicouture', 'staging4.nyonicouture', $url), $raw, $good, $key));
check('rejects a missing key', !nyoni_app_bridge_square_signature_ok($url, $raw, $good, ''));
check('rejects a missing signature', !nyoni_app_bridge_square_signature_ok($url, $raw, '', $key));
echo nyoni_app_bridge_sign($raw, 'bridge-secret') . "\n";
exit($fail ? 1 : 0);
