import db from '../src/db.js';

// How many prospects have contact emails?
const withEmail = db.prepare("SELECT COUNT(*) as n FROM sales_pipeline WHERE contact_email IS NOT NULL AND contact_email != ''").get().n;
const withoutEmail = db.prepare("SELECT COUNT(*) as n FROM sales_pipeline WHERE contact_email IS NULL OR contact_email = ''").get().n;
console.log('Pipeline with email:', withEmail);
console.log('Pipeline without email:', withoutEmail);

// How many have already been sent?
const alreadySent = db.prepare("SELECT COUNT(DISTINCT ticker) as n FROM ir_outreach_emails").get().n;
console.log('Already sent to:', alreadySent, 'tickers');

// Eligible to send (have email, prospect stage, not sent in 7 days, not unsubscribed)
const eligible = db.prepare(`
  SELECT COUNT(*) as n FROM sales_pipeline
  WHERE contact_email IS NOT NULL AND contact_email != ''
  AND stage = 'prospect'
  AND ticker NOT IN (SELECT ticker FROM ir_outreach_emails WHERE sent_at > datetime('now', '-7 days'))
  AND LOWER(contact_email) NOT IN (SELECT LOWER(email) FROM ir_outreach_unsubscribes)
`).get().n;
console.log('Eligible to send now:', eligible);

// Sample
const samples = db.prepare(`
  SELECT ticker, company_name, contact_email FROM sales_pipeline
  WHERE contact_email IS NOT NULL AND contact_email != ''
  AND stage = 'prospect'
  ORDER BY RANDOM() LIMIT 15
`).all();
console.log('\nSample prospects:');
for (const s of samples) {
  console.log('  ' + (s.ticker || '-').padEnd(8) + (s.company_name || '-').substring(0,28).padEnd(29) + s.contact_email);
}

// At 25/day, how many days of runway?
console.log('\nAt 25/day:', Math.floor(eligible / 25), 'days of runway');
