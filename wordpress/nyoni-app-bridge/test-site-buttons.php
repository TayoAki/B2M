<?php
// php test-site-buttons.php  -- checks the shortcodes and buttons without WordPress.
define('ABSPATH', __DIR__);
$GLOBALS['shortcodes'] = array();
function add_action() {}
function add_shortcode($tag, $fn) { $GLOBALS['shortcodes'][$tag] = $fn; }
function shortcode_atts($defaults, $atts) { return array_merge($defaults, array_intersect_key((array) $atts, $defaults)); }
function sanitize_key($k) { return preg_replace('/[^a-z0-9_\-]/', '', strtolower($k)); }
function esc_url($u) { return preg_match('#^https?://#', $u) ? htmlspecialchars($u, ENT_QUOTES) : ''; }
function esc_attr($s) { return htmlspecialchars($s, ENT_QUOTES); }
function esc_html($s) { return htmlspecialchars($s, ENT_QUOTES); }
require __DIR__ . '/site-buttons.php';

$fail = 0;
function check($name, $ok) { global $fail; echo ($ok ? 'ok   ' : 'FAIL ') . $name . "\n"; if (!$ok) $fail++; }
$button = $GLOBALS['shortcodes']['nyoni_button'];
$embed = $GLOBALS['shortcodes']['nyoni_app'];

check('builder button goes to the builder with its label', $button(array('to' => 'builder')) === '<a class="nyoni-btn" href="https://web-production-abecc220.up.railway.app/builder">Build your suit</a>');
check('own label and outline style', strpos($button(array('to' => 'fitting', 'label' => 'Book now', 'style' => 'outline')), 'class="nyoni-btn nyoni-btn--outline" href="https://web-production-abecc220.up.railway.app/fittings/book">Book now<') !== false);
check('an unknown page goes to the front door', strpos($button(array('to' => 'nope')), 'railway.app/"') !== false);
check('labels are escaped', strpos($button(array('label' => '<script>x</script>')), '<script>') === false);
$e = $embed(array('to' => 'builder', 'height' => '99999'));
check('embed allows camera and sound', strpos($e, 'allow="camera; autoplay; fullscreen; clipboard-write"') !== false);
check('embed height is kept sensible', strpos($e, 'height:1400px') !== false);
check('embed has a phone button too', strpos($e, 'nyoni-embed__phone') !== false);
define('NYONI_APP_WEB_URL', 'https://app.nyonicouture.com/');
check('the app address can be set in wp-config', nyoni_app_url('shop') === 'https://app.nyonicouture.com/shop');
ob_start(); nyoni_app_floating_button(); check('no floating button unless turned on', ob_get_clean() === '');
ob_start(); nyoni_app_product_button(); check('product pages get a size link', strpos(ob_get_clean(), 'https://app.nyonicouture.com/') !== false);
exit($fail ? 1 : 0);
