import db from '../src/db.js';

// Add is_bot column if missing
try { db.exec('ALTER TABLE ir_outreach_clicks ADD COLUMN is_bot TEXT'); } catch {}

// Get all email_ids with link clicks
const emailIds = db.prepare("SELECT DISTINCT email_id FROM ir_outreach_clicks WHERE link_key != 'pixel'").all();

let tagged = 0;
for (const row of emailIds) {
  const clicks = db.prepare("SELECT * FROM ir_outreach_clicks WHERE email_id = ? AND link_key != 'pixel' ORDER BY clicked_at ASC").all(row.email_id);
  if (clicks.length >= 3) {
    const first = new Date(clicks[0].clicked_at).getTime();
    const last = new Date(clicks[clicks.length - 1].clicked_at).getTime();
    const spanSec = (last - first) / 1000;
    if (spanSec < 10) {
      for (const c of clicks) {
        db.prepare('UPDATE ir_outreach_clicks SET is_bot = ? WHERE id = ?').run('burst', c.id);
        tagged++;
      }
      console.log(row.email_id.substring(0, 25) + ': ' + clicks.length + ' clicks in ' + spanSec.toFixed(1) + 's -> BOT');
    } else {
      console.log(row.email_id.substring(0, 25) + ': ' + clicks.length + ' clicks in ' + spanSec.toFixed(1) + 's -> human');
    }
  } else {
    console.log(row.email_id.substring(0, 25) + ': ' + clicks.length + ' click(s) -> human');
  }
}

// Tag GoogleImageProxy pixel opens
const proxied = db.prepare("UPDATE ir_outreach_clicks SET is_bot = 'ua_match' WHERE user_agent LIKE '%GoogleImageProxy%' AND is_bot IS NULL").run();
tagged += proxied.changes;
console.log('\nGoogleImageProxy opens tagged:', proxied.changes);
console.log('Total events tagged as bot:', tagged);

// Final breakdown
const allClicks = db.prepare("SELECT is_bot, count(1) as n FROM ir_outreach_clicks GROUP BY is_bot").all();
console.log('\nClick breakdown:', JSON.stringify(allClicks));
