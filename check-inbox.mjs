/**
 * Check discover@rootz.global inbox for replies to outreach emails.
 * Uses the same Gmail OAuth2 credentials as the email sender.
 */

const GMAIL_USER = process.env.GMAIL_USER;
const CLIENT_ID = process.env.GMAIL_CLIENT_ID;
const CLIENT_SECRET = process.env.GMAIL_CLIENT_SECRET;
const REFRESH_TOKEN = process.env.GMAIL_REFRESH_TOKEN;

if (!CLIENT_ID || !CLIENT_SECRET || !REFRESH_TOKEN) {
  console.error('Gmail OAuth2 credentials not set');
  process.exit(1);
}

// Get fresh access token
async function getAccessToken() {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json();
  if (!data.access_token) throw new Error('Token refresh failed: ' + JSON.stringify(data));
  return data.access_token;
}

const token = await getAccessToken();
console.log('Gmail API authenticated as:', GMAIL_USER);

// List recent messages
const listRes = await fetch(
  'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=15&q=newer_than:7d',
  { headers: { Authorization: 'Bearer ' + token } }
);
const listData = await listRes.json();

if (!listData.messages || listData.messages.length === 0) {
  console.log('\nNo messages in the last 7 days.');
  process.exit(0);
}

console.log('\n=== Last 15 messages (7 days) ===\n');

for (const msg of listData.messages) {
  const msgRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
    { headers: { Authorization: 'Bearer ' + token } }
  );
  const msgData = await msgRes.json();
  const headers = {};
  (msgData.payload?.headers || []).forEach(h => { headers[h.name.toLowerCase()] = h.value; });
  const labels = (msgData.labelIds || []).join(', ');
  console.log(`${headers.date || '?'}`);
  console.log(`  From: ${headers.from || '?'}`);
  console.log(`  To: ${headers.to || '?'}`);
  console.log(`  Subject: ${headers.subject || '?'}`);
  console.log(`  Labels: ${labels}`);
  console.log('');
}
