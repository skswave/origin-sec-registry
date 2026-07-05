import db from './src/db.js';

const contacts = [
  ['NVDA', 'toshiyah@nvidia.com', 'Toshiya Hari', 'VP, Investor Relations & Strategic Finance'],
  ['AMD', 'Investor.Relations@amd.com', 'Liz Stine', 'Investor Relations'],
  ['JPM', 'JPMCinvestorrelations@jpmchase.com', 'Mikael Grubb', 'Head of Investor Relations'],
  ['AXP', 'IR@aexp.com', 'Kartik Ramachandran', 'SVP, Head of Investor Relations'],
  ['CVX', 'invest@chevron.com', 'Jake Spiering', 'Head of Investor Relations'],
  ['AMZN', 'amazon-ir@amazon.com', 'Dave Fildes', 'VP, Investor Relations'],
  ['PFE', 'PfizerInvestorRelations@pfizer.com', 'Francesca DeMartino', 'SVP & Chief Investor Relations Officer'],
  ['WMT', 'IR@walmart.com', 'Steph Wissink', 'SVP, Investor Relations'],
  ['XOM', 'shareholderrelations@exxonmobil.com', null, null],
  ['INTC', 'investor.relations@intel.com', null, null],
  ['ORCL', 'ken.bond@oracle.com', 'Ken Bond', 'SVP, Investor Relations'],
  ['KR', 'investorrelations@kroger.com', 'Rob Quast', 'VP, Investor Relations'],
  ['NET', 'ir@cloudflare.com', 'Phil Winslow', 'VP, Strategic Finance, Treasury & IR'],
];

// Add ir_contact columns if needed
for (const col of ['ir_contact_email', 'ir_contact_name', 'ir_contact_title', 'ir_contact_source', 'ir_contact_scraped_at']) {
  try { db.exec('ALTER TABLE ir_site_registry ADD COLUMN ' + col + ' TEXT'); } catch {}
}

const upsertPipeline = db.prepare(
  "INSERT INTO sales_pipeline (ticker, cik, company_name, contact_email, contact_name, contact_title, stage) " +
  "VALUES (?, (SELECT cik FROM companies WHERE UPPER(ticker) = ?), (SELECT name FROM companies WHERE UPPER(ticker) = ?), ?, ?, ?, 'prospect') " +
  "ON CONFLICT(ticker) DO UPDATE SET " +
  "contact_email = excluded.contact_email, " +
  "contact_name = COALESCE(excluded.contact_name, contact_name), " +
  "contact_title = COALESCE(excluded.contact_title, contact_title), " +
  "updated_at = datetime('now')"
);

const upsertRegistry = db.prepare(
  "UPDATE ir_site_registry SET " +
  "ir_contact_email = ?, ir_contact_name = ?, ir_contact_title = ?, " +
  "ir_contact_source = 'manual', ir_contact_scraped_at = datetime('now') " +
  "WHERE ticker = ?"
);

for (const [ticker, email, name, title] of contacts) {
  upsertPipeline.run(ticker, ticker, ticker, email, name, title);
  upsertRegistry.run(email, name, title, ticker);
  console.log(ticker + ': ' + email + ' (' + (name || 'generic') + ')');
}

// Show what's ready
const ready = db.prepare(
  "SELECT ticker, contact_email, contact_name FROM sales_pipeline WHERE contact_email IS NOT NULL ORDER BY ticker"
).all();
console.log('\n=== Pipeline ready (' + ready.length + ' contacts) ===');
ready.forEach(r => console.log('  ' + r.ticker + ': ' + r.contact_email + ' ' + (r.contact_name || '')));
