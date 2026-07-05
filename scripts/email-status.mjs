import db from '../src/db.js';

const emails = db.prepare('SELECT * FROM ir_outreach_emails ORDER BY sent_at DESC').all();
const real = emails.filter(e => !e.to_email.includes('sprague.com') && !e.to_email.includes('rootz.global') && !e.to_email.includes('yahoo.com'));
const test = emails.filter(e => e.to_email.includes('sprague.com') || e.to_email.includes('rootz.global') || e.to_email.includes('yahoo.com'));

console.log('=== EMAIL OUTREACH STATUS ===');
console.log('Total:', emails.length, '(' + real.length + ' real IR, ' + test.length + ' test)');
console.log('');

console.log('--- REAL IR SENDS ---');
console.log('Ticker  Email                                    Sent              Open?       Clicks');
for (const e of real) {
  let humanClicks = 0, botClicks = 0;
  try {
    const hc = db.prepare("SELECT COUNT(*) as n FROM ir_outreach_clicks WHERE email_id = ? AND link_key != 'pixel' AND (is_bot IS NULL)").get(e.id);
    humanClicks = hc ? hc.n : 0;
    const bc = db.prepare("SELECT COUNT(*) as n FROM ir_outreach_clicks WHERE email_id = ? AND link_key != 'pixel' AND is_bot IS NOT NULL").get(e.id);
    botClicks = bc ? bc.n : 0;
  } catch {}

  const opened = e.opened_at ? 'YES' : 'no';
  let clickInfo = '';
  if (humanClicks > 0) clickInfo += humanClicks + ' human';
  if (botClicks > 0) clickInfo += (clickInfo ? ' + ' : '') + botClicks + ' bot';
  if (!clickInfo) clickInfo = '0';

  console.log(
    (e.ticker || '-').padEnd(8) +
    e.to_email.substring(0, 40).padEnd(41) +
    (e.sent_at || '').substring(0, 16).padEnd(18) +
    opened.padEnd(12) +
    clickInfo
  );
}

// Activity
console.log('');
console.log('--- NOTABLE ACTIVITY ---');
const activity = db.prepare("SELECT DISTINCT ticker, activity_type FROM sales_activity WHERE activity_type IN ('reply_received','auto_reply','block_analysis','high_engagement')").all();
for (const a of activity) {
  console.log('  ' + (a.ticker || '-').padEnd(8) + a.activity_type);
}

// Pipeline
console.log('');
console.log('--- PIPELINE ---');
const stages = db.prepare('SELECT stage, COUNT(*) as n FROM sales_pipeline GROUP BY stage ORDER BY n DESC').all();
for (const s of stages) console.log('  ' + s.stage.padEnd(20) + s.n);

console.log('');
console.log('Unsubscribes:', db.prepare('SELECT COUNT(*) as n FROM ir_outreach_unsubscribes').get().n);

console.log('');
console.log('--- SEND STATUS ---');
console.log('Last IR send:', real.length > 0 ? real[0].sent_at : 'never');
const daysSince = real.length > 0 ? Math.floor((Date.now() - new Date(real[0].sent_at + 'Z').getTime()) / 86400000) : 0;
console.log('Days ago:', daysSince);
console.log('Automated cron: NONE — sends are manual');
console.log('Next action: node scripts/send-outreach.mjs --limit 10');
