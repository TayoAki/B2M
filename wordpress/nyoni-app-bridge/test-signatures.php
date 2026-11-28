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
// Sign-in code emails
function sanitize_email($e) { return filter_var($e, FILTER_SANITIZE_EMAIL); }
function is_email($e) { return (bool) filter_var($e, FILTER_VALIDATE_EMAIL); }
$now = 1800000000;
$req = array('to' => 'a@example.com', 'code' => '123456', 'at' => $now * 1000);
check('accepts a fresh code request', nyoni_app_bridge_validate_mail_request($req, $now) === true);
check('rejects a code that is not 6 digits', nyoni_app_bridge_validate_mail_request(array_merge($req, array('code' => '12ab56')), $now) === 'bad_code');
check('rejects a bad address', nyoni_app_bridge_validate_mail_request(array_merge($req, array('to' => 'not an email')), $now) === 'bad_email');
check('rejects a header-injection address', nyoni_app_bridge_validate_mail_request(array_merge($req, array('to' => "a@example.com\nBcc: x@y.z")), $now) === 'bad_email');
check('rejects a replayed old request', nyoni_app_bridge_validate_mail_request($req, $now + 600) === 'stale');
$mailRaw = json_encode($req);
check('accepts a correctly signed app request', nyoni_app_bridge_signature_ok($mailRaw, nyoni_app_bridge_sign($mailRaw, 'bridge-secret'), 'bridge-secret'));
check('rejects a wrongly signed app request', !nyoni_app_bridge_signature_ok($mailRaw, nyoni_app_bridge_sign($mailRaw, 'other'), 'bridge-secret'));
echo nyoni_app_bridge_sign($raw, 'bridge-secret') . "\n";
exit($fail ? 1 : 0);
