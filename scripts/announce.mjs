// Sends an announcement to everyone who opted in to "New arrivals and offers".
//
//   PUSH_URL=https://<api domain> PUSH_ADMIN_TOKEN=... node scripts/announce.mjs "New in" "Linen suits are in store now." [/shop] [--send]
//
// Without --send it only reports how many phones would get it. Keep it occasional: Apple
// requires promotional pushes to be opt-in, and too many lead people to turn them off.
const [title, body, url] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const send = process.argv.includes('--send');
const api = (process.env.PUSH_URL || '').replace(/\/$/, '');
const token = process.env.PUSH_ADMIN_TOKEN;
if (!api || !token || !title || !body) {
  console.error('Usage: PUSH_URL=... PUSH_ADMIN_TOKEN=... node scripts/announce.mjs "Title" "Message" [/shop] [--send]');
  process.exit(1);
}
if (title.length > 60 || body.length > 180) {
  console.error('Keep the title under 60 characters and the message under 180.');
  process.exit(1);
}
const res = await fetch(`${api}/v1/push/broadcast`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify({ title, body, url, dryRun: !send }),
});
const data = await res.json();
if (!res.ok) {
  console.error('Failed:', data.reason || res.status);
  process.exit(1);
}
console.log(send ? `Sent to ${data.sent} phones (${data.failed} failed).` : `Would send to ${data.wouldSend} phones. Add --send to send it.`);
