// Sends push notifications through Expo's push service and cleans up dead tokens from the
// delivery receipts, as Expo's docs require. Docs: docs.expo.dev/push-notifications/sending-notifications
const SEND_URL = 'https://exp.host/--/api/v2/push/send';
const RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
const RECEIPT_DELAY_MS = 15 * 60 * 1000;

export const isExpoToken = (t) => typeof t === 'string' && /^Expo(nent)?PushToken\[[^\]]{10,200}\]$/.test(t);

const headers = () => ({
  'content-type': 'application/json',
  accept: 'application/json',
  ...(process.env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
});

/**
 * messages: [{ to, title, body, data }]. onDead(token) is called for tokens Expo or
 * Apple/Google say can no longer receive notifications. Returns { sent, failed }.
 */
export async function sendPush(messages, { onDead = () => {}, fetchImpl = fetch, receiptDelayMs = RECEIPT_DELAY_MS } = {}) {
  const valid = messages.filter((m) => isExpoToken(m.to));
  let sent = 0, failed = 0;
  const pending = new Map(); // receipt id -> token
  for (let i = 0; i < valid.length; i += 100) {
    const batch = valid.slice(i, i + 100).map((m) => ({ sound: 'default', ...m }));
    try {
      const res = await fetchImpl(SEND_URL, { method: 'POST', headers: headers(), body: JSON.stringify(batch), signal: AbortSignal.timeout(30_000) });
      const data = await res.json();
      (data.data || []).forEach((ticket, j) => {
        if (ticket.status === 'ok') {
          sent += 1;
          if (ticket.id) pending.set(ticket.id, batch[j].to);
        } else {
          failed += 1;
          if (ticket.details?.error === 'DeviceNotRegistered') onDead(batch[j].to);
        }
      });
      if (!res.ok && !data.data) failed += batch.length;
    } catch {
      failed += batch.length;
    }
  }
  if (pending.size && receiptDelayMs >= 0) {
    const t = setTimeout(() => checkReceipts(pending, { onDead, fetchImpl }).catch(() => {}), receiptDelayMs);
    t.unref?.();
  }
  return { sent, failed, pending };
}

export async function checkReceipts(pending, { onDead = () => {}, fetchImpl = fetch } = {}) {
  const ids = [...pending.keys()];
  for (let i = 0; i < ids.length; i += 1000) {
    const res = await fetchImpl(RECEIPTS_URL, { method: 'POST', headers: headers(), body: JSON.stringify({ ids: ids.slice(i, i + 1000) }) });
    const data = await res.json();
    for (const [id, r] of Object.entries(data.data || {})) {
      if (r.status === 'error' && r.details?.error === 'DeviceNotRegistered') onDead(pending.get(id));
      else if (r.status === 'error') console.error('push receipt error', r.details?.error);
    }
  }
}
