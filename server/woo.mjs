// WooCommerce customers on nyonicouture.com: the app's accounts are WordPress accounts.
// Uses the standard WooCommerce REST API with a key created in WooCommerce > Settings >
// Advanced > REST API (Read/Write). Docs: woocommerce.github.io/woocommerce-rest-api-docs
import crypto from 'node:crypto';

const base = () => (process.env.WOO_URL || 'https://nyonicouture.com').replace(/\/$/, '');
export const wooConfigured = () => !!(process.env.WOO_KEY && process.env.WOO_SECRET);
export const PROFILE_KEY = 'nyoni_app_profile';

let fetchImpl = (...a) => fetch(...a);
/** For tests. */
export function useFetch(f) {
  fetchImpl = f;
}

async function wc(path, { method = 'GET', body } = {}) {
  const res = await fetchImpl(`${base()}/wp-json/wc/v3${path}`, {
    method,
    headers: {
      authorization: 'Basic ' + Buffer.from(`${process.env.WOO_KEY}:${process.env.WOO_SECRET}`).toString('base64'),
      'content-type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = new Error(data?.code || `woo_${res.status}`);
    e.status = res.status;
    e.code = data?.code;
    throw e;
  }
  return data;
}

export async function findCustomerByEmail(email) {
  const list = await wc(`/customers?email=${encodeURIComponent(email)}&role=all&per_page=1`);
  return Array.isArray(list) && list[0] ? list[0] : null;
}

/** Creates a WooCommerce customer. They can set a website password later with "Lost password". */
export async function createCustomer({ email, firstName = '', lastName = '' }) {
  try {
    return await wc('/customers', {
      method: 'POST',
      body: {
        email,
        first_name: firstName,
        last_name: lastName,
        password: crypto.randomBytes(24).toString('base64url'),
        meta_data: [{ key: 'nyoni_app_signup', value: new Date().toISOString() }],
      },
    });
  } catch (e) {
    // Someone registered on the website between our lookup and now.
    if (e.code === 'registration-error-email-exists') return findCustomerByEmail(email);
    throw e;
  }
}

export async function getCustomer(id) {
  return wc(`/customers/${id}`);
}

/** The app's backup (measurements, sizes, designs) kept on the customer's WordPress account. */
export function profileOf(customer) {
  const meta = (customer?.meta_data || []).find((m) => m.key === PROFILE_KEY);
  if (!meta?.value) return null;
  try {
    return typeof meta.value === 'string' ? JSON.parse(meta.value) : meta.value;
  } catch {
    return null;
  }
}

export async function saveProfile(id, profile) {
  await wc(`/customers/${id}`, { method: 'PUT', body: { meta_data: [{ key: PROFILE_KEY, value: JSON.stringify(profile) }] } });
}

/** Deletes the WordPress account. Orders stay in WooCommerce for the shop's records. */
export async function deleteCustomer(id) {
  await wc(`/customers/${id}?force=true&reassign=0`, { method: 'DELETE' });
}
