import db from '../src/db.js';

console.log('=== ORIGIN DATA COMPLETENESS AUDIT ===');
console.log('Date:', new Date().toISOString().split('T')[0]);
console.log('');

// IR Sites
const total = db.prepare("SELECT COUNT(*) as n FROM ir_site_registry").get().n;
const withContact = db.prepare("SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_contact_email IS NOT NULL AND ir_contact_email != ''").get().n;
const withDomain = db.prepare("SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_domain IS NOT NULL AND ir_domain != ''").get().n;
const scraped = db.prepare("SELECT COUNT(*) as n FROM ir_site_registry WHERE last_scraped IS NOT NULL").get().n;

console.log('--- IR SITE REGISTRY ---');
console.log('Total sites:          ', total);
console.log('Have IR domain:       ', withDomain);
console.log('Have contact email:   ', withContact, '(' + (withContact/total*100).toFixed(0) + '%)');
console.log('MISSING email:        ', total - withContact);
console.log('Scraped at least once:', scraped);
console.log('Never scraped:        ', total - scraped);

// Difficulty
const diff = db.prepare("SELECT difficulty, COUNT(*) as n FROM ir_site_registry GROUP BY difficulty ORDER BY n DESC").all();
console.log('\nDifficulty breakdown:');
for (const d of diff) console.log('  ' + (d.difficulty || 'unclassified').padEnd(15) + d.n);

// Platform
const plat = db.prepare("SELECT ir_platform, COUNT(*) as n FROM ir_site_registry WHERE ir_platform IS NOT NULL GROUP BY ir_platform ORDER BY n DESC LIMIT 8").all();
console.log('\nIR platforms:');
for (const p of plat) console.log('  ' + (p.ir_platform || '?').padEnd(20) + p.n);

// Transcript coverage
console.log('\n--- TRANSCRIPT COVERAGE ---');
const withTx = db.prepare("SELECT COUNT(DISTINCT UPPER(ticker)) as n FROM transcripts").get().n;
const txTotal = db.prepare("SELECT COUNT(*) as n FROM transcripts").get().n;
const totalCompanies = db.prepare("SELECT COUNT(*) as n FROM companies").get().n;
console.log('Companies with transcripts:', withTx, 'of', totalCompanies);
console.log('Total transcripts:         ', txTotal);
console.log('Coverage:                  ', (withTx/totalCompanies*100).toFixed(1) + '%');

// Filing signals
console.log('\n--- FILING SIGNALS ---');
const withSignals = db.prepare("SELECT COUNT(DISTINCT cik) as n FROM filing_signals").get().n;
console.log('Companies with signals:', withSignals, 'of', totalCompanies);
console.log('Coverage:              ', (withSignals/totalCompanies*100).toFixed(1) + '%');

// Extracted filings
console.log('\n--- FILING EXTRACTION ---');
const totalFilings = db.prepare("SELECT COUNT(*) as n FROM filings").get().n;
let withText = 0;
try {
  withText = db.prepare("SELECT COUNT(*) as n FROM filings WHERE extracted_text IS NOT NULL AND LENGTH(extracted_text) > 100").get().n;
} catch {
  try { withText = db.prepare("SELECT COUNT(*) as n FROM filings WHERE filing_text IS NOT NULL").get().n; } catch {}
}
console.log('With extracted text:   ', withText, 'of', totalFilings);
console.log('Unextracted:           ', totalFilings - withText);
if (totalFilings > 0) console.log('Extraction rate:       ', (withText/totalFilings*100).toFixed(1) + '%');

// Press releases
const prCount = db.prepare("SELECT COUNT(*) as n FROM press_releases").get().n;
const prTickers = db.prepare("SELECT COUNT(DISTINCT UPPER(ticker)) as n FROM press_releases").get().n;
console.log('\n--- PRESS RELEASES ---');
console.log('Total:', prCount, 'across', prTickers, 'companies');

// Quotes
const quoteTickers = db.prepare("SELECT COUNT(DISTINCT ticker) as n FROM stock_quotes").get().n;
console.log('\n--- QUOTES ---');
console.log('Tickers with quotes:', quoteTickers);

// Top companies missing transcripts (high AI interest but no data)
console.log('\n--- GAP: HIGH INTEREST, NO TRANSCRIPTS ---');
const missingTx = db.prepare(`
  SELECT c.ticker, c.name, COUNT(a.id) as queries
  FROM agent_access_log a
  JOIN companies c ON c.cik = a.cik_requested
  WHERE a.cik_requested IS NOT NULL
  AND UPPER(c.ticker) NOT IN (SELECT DISTINCT UPPER(ticker) FROM transcripts)
  GROUP BY a.cik_requested ORDER BY queries DESC LIMIT 20
`).all();
for (const m of missingTx) console.log('  ' + m.ticker.padEnd(8) + m.name.substring(0,30).padEnd(31) + m.queries + ' queries, 0 transcripts');

// Top companies missing contact emails (have IR domain but no email)
console.log('\n--- GAP: HAVE IR SITE, NO CONTACT EMAIL ---');
const missingEmail = db.prepare(`
  SELECT ir.ticker, ir.company_name, ir.ir_domain, ir.difficulty
  FROM ir_site_registry ir
  WHERE ir.ir_domain IS NOT NULL AND ir.ir_domain != ''
  AND (ir.ir_contact_email IS NULL OR ir.ir_contact_email = '')
  ORDER BY RANDOM() LIMIT 20
`).all();
for (const m of missingEmail) console.log('  ' + (m.ticker||'-').padEnd(8) + (m.company_name||'-').substring(0,25).padEnd(26) + (m.ir_domain||''));

// Contact scraper status
console.log('\n--- IR CONTACT SCRAPER STATUS ---');
const lastContactScrape = db.prepare("SELECT MAX(ir_contact_scraped_at) as d FROM ir_site_registry").get();
console.log('Last run:', lastContactScrape?.d || 'NEVER');

// Pipeline vs IR registry alignment
console.log('\n--- PIPELINE EMAIL QUALITY ---');
const pipeWithEmail = db.prepare("SELECT COUNT(*) as n FROM sales_pipeline WHERE contact_email IS NOT NULL AND contact_email != ''").get().n;
const pipeIrMatch = db.prepare(`
  SELECT COUNT(*) as n FROM sales_pipeline sp
  JOIN ir_site_registry ir ON UPPER(sp.ticker) = UPPER(ir.ticker)
  WHERE sp.contact_email IS NOT NULL AND sp.contact_email != ''
  AND ir.ir_contact_email IS NOT NULL
  AND LOWER(sp.contact_email) = LOWER(ir.ir_contact_email)
`).get().n;
console.log('Pipeline has email:', pipeWithEmail);
console.log('Matches IR registry:', pipeIrMatch);
console.log('Potentially stale/wrong:', pipeWithEmail - pipeIrMatch);

// Portfolio status
console.log('\n--- SIGNAL INDEX AUTOMATION ---');
const lastScore = db.prepare("SELECT MAX(score_date) as d FROM portfolio_scores").get();
const lastSnap = db.prepare("SELECT MAX(snapshot_date) as d FROM portfolio_snapshots").get();
console.log('Last score run:', lastScore?.d || 'never');
console.log('Last snapshot:', lastSnap?.d || 'never');
console.log('Rebalance cron: NOT CONFIGURED');
console.log('Auto-tweet on trade: NOT CONFIGURED');
