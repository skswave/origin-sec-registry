// Quick script to extract IR dashboard data for a ticker
import db from './db.js';

const ticker = process.argv[2] || 'NVDA';
const cik = db.prepare("SELECT cik FROM companies WHERE UPPER(ticker) = ?").get(ticker.toUpperCase())?.cik;
if (!cik) { console.log('Company not found:', ticker); process.exit(1); }

const company = db.prepare("SELECT * FROM companies WHERE cik = ?").get(cik);
console.log(`\n=== IR Dashboard: ${company.name} (${ticker}) ===\n`);

// Total queries
const total = db.prepare("SELECT COUNT(*) as n FROM agent_access_log WHERE cik_requested = ?").get(cik).n;
console.log('Total AI queries:', total);

// By agent type
console.log('\nBy AI Agent:');
db.prepare("SELECT agent_type, COUNT(*) as n FROM agent_access_log WHERE cik_requested = ? GROUP BY agent_type ORDER BY n DESC").all(cik)
  .forEach(r => console.log('  ' + (r.agent_type || 'unknown').padEnd(12) + r.n));

// By endpoint (what they asked)
console.log('\nWhat They Asked:');
db.prepare("SELECT endpoint, COUNT(*) as n FROM agent_access_log WHERE cik_requested = ? GROUP BY endpoint ORDER BY n DESC LIMIT 10").all(cik)
  .forEach(r => console.log('  ' + r.n.toString().padStart(4) + ' ' + r.endpoint));

// By day
console.log('\nDaily Trend:');
db.prepare("SELECT DATE(created_at) as day, COUNT(*) as n FROM agent_access_log WHERE cik_requested = ? GROUP BY DATE(created_at) ORDER BY day DESC LIMIT 7").all(cik)
  .forEach(r => console.log('  ' + r.day + ' ' + r.n));

// Signals
console.log('\nFiling Signals:');
db.prepare("SELECT signal_type, signal_strength, match_count FROM filing_signals WHERE UPPER(ticker) = ? ORDER BY signal_strength DESC").all(ticker.toUpperCase())
  .forEach(r => console.log('  ' + r.signal_strength.toString().padStart(3) + ' ' + r.signal_type + ' (' + r.match_count + ' matches)'));

// Peer comparison (same SIC)
const sic = company.sic;
if (sic) {
  console.log('\nPeer Comparison (SIC ' + sic + '):');
  db.prepare("SELECT c.ticker, c.name, COUNT(*) as queries FROM agent_access_log a JOIN companies c ON a.cik_requested = c.cik WHERE c.sic = ? GROUP BY c.ticker ORDER BY queries DESC LIMIT 8").all(sic)
    .forEach(r => console.log('  ' + r.queries.toString().padStart(4) + ' ' + r.ticker.padEnd(8) + r.name.substring(0, 30)));
}

// Data completeness
console.log('\nData Available:');
const filings = db.prepare("SELECT COUNT(*) as n FROM filings WHERE cik = ?").get(cik).n;
const mdFilings = db.prepare("SELECT COUNT(*) as n FROM filings WHERE cik = ? AND markdown_words IS NOT NULL").get(cik).n;
const transcripts = db.prepare("SELECT COUNT(*) as n FROM transcripts WHERE UPPER(ticker) = ?").get(ticker.toUpperCase())?.n || 0;
const facts = db.prepare("SELECT COUNT(*) as n FROM transcript_facts WHERE UPPER(ticker) = ?").get(ticker.toUpperCase())?.n || 0;
const quotes = db.prepare("SELECT COUNT(*) as n FROM stock_quotes WHERE UPPER(ticker) = ?").get(ticker.toUpperCase())?.n || 0;
console.log('  Filings indexed:', filings);
console.log('  Filings full text:', mdFilings);
console.log('  Transcripts:', transcripts);
console.log('  Facts extracted:', facts);
console.log('  Quote days:', quotes);
