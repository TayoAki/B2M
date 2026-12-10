<?php
/**
 * Puts the Nyoni Couture app on the website: buttons, an embedded app, a floating
 * "Get my size" button and a "Find my size" link on product pages.
 *
 * Shortcodes (paste into any page, post or block):
 *
 *   [nyoni_button to="builder"]                      gold button, default label for that page
 *   [nyoni_button to="size" label="Find your size"]  your own label
 *   [nyoni_button to="fitting" style="outline"]      outlined instead of gold
 *   [nyoni_app to="builder" height="860"]            the app itself, inside the page (desktop);
 *                                                    a button on phones, where full screen works better
 *
 * to = size (welcome / your sizes), scan (camera scan), builder (build a suit), shop,
 *      fitting (book a fitting), people (measure someone else)
 *
 * Settings in wp-config.php (all optional):
 *
 *   define('NYONI_APP_WEB_URL', 'https://app.nyonicouture.com');  // where the app lives
 *   define('NYONI_APP_FLOATING_BUTTON', true);   // "Get my size" button on every page
 *   define('NYONI_APP_PRODUCT_BUTTON', false);   // turn off "Find my size" on product pages
 */

if (!defined('ABSPATH')) {
    exit;
}

const NYONI_APP_DEFAULT_WEB_URL = 'https://web-production-abecc220.up.railway.app';

/** The app's pages and their default button labels. */
function nyoni_app_pages() {
    return array(
        'size' => array('/', 'Get your suit size'),
        'scan' => array('/scan/prep', 'Scan with your phone'),
        'builder' => array('/builder', 'Build your suit'),
        'shop' => array('/shop', 'Shop in your size'),
        'fitting' => array('/fittings/book', 'Book a fitting'),
        'people' => array('/people', 'Measure someone else'),
    );
}

function nyoni_app_web_url() {
    $base = defined('NYONI_APP_WEB_URL') && NYONI_APP_WEB_URL ? NYONI_APP_WEB_URL : NYONI_APP_DEFAULT_WEB_URL;
    return rtrim($base, '/');
}

/** Full address of an app page; unknown names go to the front door. */
function nyoni_app_url($to) {
    $pages = nyoni_app_pages();
    $key = isset($pages[$to]) ? $to : 'size';
    return nyoni_app_web_url() . $pages[$key][0];
}

function nyoni_app_label($to) {
    $pages = nyoni_app_pages();
    return isset($pages[$to]) ? $pages[$to][1] : $pages['size'][1];
}

/** [nyoni_button to="builder" label="..." style="gold|outline"] */
function nyoni_app_button_shortcode($atts) {
    $a = shortcode_atts(array('to' => 'size', 'label' => '', 'style' => 'gold'), $atts, 'nyoni_button');
    $to = sanitize_key($a['to']);
    $label = $a['label'] !== '' ? $a['label'] : nyoni_app_label($to);
    $class = $a['style'] === 'outline' ? 'nyoni-btn nyoni-btn--outline' : 'nyoni-btn';
    return '<a class="' . esc_attr($class) . '" href="' . esc_url(nyoni_app_url($to)) . '">' . esc_html($label) . '</a>';
}

/**
 * [nyoni_app to="builder" height="860"]: the app inside the page on wider screens. The camera,
 * the voice and full-screen are allowed in the frame. On phones a button opens it full screen
 * instead, which is how the scan works best.
 */
function nyoni_app_embed_shortcode($atts) {
    $a = shortcode_atts(array('to' => 'builder', 'height' => '860', 'label' => ''), $atts, 'nyoni_app');
    $to = sanitize_key($a['to']);
    $height = max(500, min(1400, (int) $a['height']));
    $label = $a['label'] !== '' ? $a['label'] : nyoni_app_label($to);
    $url = nyoni_app_url($to);
    return '<div class="nyoni-embed">'
        . '<iframe class="nyoni-embed__frame" src="' . esc_url($url) . '" style="height:' . $height . 'px" '
        . 'title="' . esc_attr($label) . '" loading="lazy" allow="camera; autoplay; fullscreen; clipboard-write" allowfullscreen></iframe>'
        . '<a class="nyoni-btn nyoni-embed__phone" href="' . esc_url($url) . '">' . esc_html($label) . '</a>'
        . '</div>';
}

/** The look: Nyoni gold, rounded, works on light or dark themes. */
function nyoni_app_styles() {
    echo '<style id="nyoni-app-buttons">'
        . '.nyoni-btn{display:inline-block;padding:14px 28px;border-radius:999px;background:linear-gradient(180deg,#E9D29B,#C9A96A 55%,#9C7A3E);color:#0B0B0C!important;font-weight:700;text-decoration:none!important;letter-spacing:.2px;line-height:1.2;border:1px solid #C9A96A}'
        . '.nyoni-btn:hover{filter:brightness(1.05)}'
        . '.nyoni-btn--outline{background:transparent;color:#C9A96A!important}'
        . '.nyoni-embed__frame{width:100%;max-width:520px;display:block;margin:0 auto;border:0;border-radius:24px;background:#121214;box-shadow:0 20px 60px rgba(0,0,0,.35)}'
        . '.nyoni-embed__phone{display:none}'
        . '@media (max-width:700px){.nyoni-embed__frame{display:none}.nyoni-embed__phone{display:inline-block}}'
        . '.nyoni-float{position:fixed;right:18px;bottom:18px;z-index:9999;box-shadow:0 8px 24px rgba(0,0,0,.3)}'
        . '.nyoni-product-size{margin:12px 0 0;font-size:15px}.nyoni-product-size a{color:#9C7A3E;font-weight:600}'
        . '</style>';
}

/** "Get my size" on every page (if turned on), but not in the cart or checkout. */
function nyoni_app_floating_button() {
    if (!defined('NYONI_APP_FLOATING_BUTTON') || !NYONI_APP_FLOATING_BUTTON) {
        return;
    }
    if ((function_exists('is_cart') && is_cart()) || (function_exists('is_checkout') && is_checkout())) {
        return;
    }
    echo '<a class="nyoni-btn nyoni-float" href="' . esc_url(nyoni_app_url('size')) . '">Get my size</a>';
}

/** Under "Add to cart" on suit and jacket pages: a way to find the size first. */
function nyoni_app_product_button() {
    if (defined('NYONI_APP_PRODUCT_BUTTON') && !NYONI_APP_PRODUCT_BUTTON) {
        return;
    }
    echo '<p class="nyoni-product-size">Not sure of your size? <a href="' . esc_url(nyoni_app_url('size')) . '">Find it with two photos</a>, or <a href="' . esc_url(nyoni_app_url('builder')) . '">build a custom suit</a>.</p>';
}

if (function_exists('add_shortcode')) {
    add_shortcode('nyoni_button', 'nyoni_app_button_shortcode');
    add_shortcode('nyoni_app', 'nyoni_app_embed_shortcode');
}
add_action('wp_head', 'nyoni_app_styles');
add_action('wp_footer', 'nyoni_app_floating_button');
add_action('woocommerce_after_add_to_cart_button', 'nyoni_app_product_button');
