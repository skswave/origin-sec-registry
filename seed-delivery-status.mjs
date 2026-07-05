import db from './src/db.js';

// Add delivery tracking columns to sales_pipeline
const cols = [
  ['delivery_status', 'TEXT'],
  ['block_reason', 'TEXT'],
  ['block_type', 'TEXT'],
  ['whitelist_status', 'TEXT DEFAULT "none"'],
  ['alternative_channel', 'TEXT'],
];
for (const [col, type] of cols) {
  try { db.exec('ALTER TABLE sales_pipeline ADD COLUMN ' + col + ' ' + type); } catch {}
}

// Log Pfizer block
db.prepare("UPDATE sales_pipeline SET delivery_status = 'blocked', block_reason = '550 5.7.0 Local Policy', block_type = 'corporate_policy' WHERE ticker = 'PFE'").run();

// Mark delivered ones
db.prepare("UPDATE sales_pipeline SET delivery_status = 'delivered' WHERE stage = 'outreach_sent' AND delivery_status IS NULL").run();

// Log activities
const logActivity = db.prepare(
  "INSERT INTO sales_activity (ticker, activity_type, subject, body, created_by) VALUES (?, ?, ?, ?, 'system')"
);

logActivity.run('PFE', 'block_analysis',
  'Email blocked by Pfizer mail server',
  '550 5.7.0 Local Policy — PfizerInvestorRelations@pfizer.com rejects external senders. Corporate mail filter, not spam classification. Need alternative channel (form, phone, LinkedIn) or whitelist request. This pattern is common in large pharma — informs bridge page design.');

logActivity.run('CVX', 'high_engagement',
  'Chevron IR clicked all 7 links',
  'invest@chevron.com opened email and clicked: dashboard, report, rankings, pricing, privacy, rootz, origin. Full exploration within minutes of delivery. Strong candidate for follow-up.');

logActivity.run('AMZN', 'high_engagement',
  'Amazon IR clicked all 7 links',
  'amazon-ir@amazon.com opened email and clicked: dashboard, report, rankings, pricing, privacy, rootz, origin. Full exploration within minutes of delivery. Strong candidate for follow-up.');

logActivity.run('WMT', 'auto_reply',
  'Walmart IR auto-reply received',
  'IR@walmart.com sent automatic reply confirming receipt. Subject tagged EXT: (external sender marker). Confirms delivery to active inbox with human monitoring.');

console.log('Delivery status updated.');

// Show pipeline
const pipeline = db.prepare(
  "SELECT ticker, contact_email, delivery_status, block_reason, stage FROM sales_pipeline WHERE stage = 'outreach_sent' ORDER BY ticker"
).all();
console.log('\n=== Outreach Pipeline ===');
pipeline.forEach(r => {
  const status = r.delivery_status === 'blocked' ? 'BLOCKED: ' + r.block_reason :
                 r.delivery_status === 'delivered' ? 'delivered' : 'unknown';
  console.log('  ' + r.ticker + ': ' + status);
});
