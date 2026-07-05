import db from '../src/db.js';

const ticker = process.argv[2] || 'AAL';
const co = db.prepare("SELECT * FROM companies WHERE UPPER(ticker) = ?").get(ticker.toUpperCase());
if (!co) { console.log('No company found for', ticker); process.exit(0); }

console.log('=== ' + co.name + ' (' + ticker.toUpperCase() + ') ===');
console.log('CIK:', co.cik, '| Exchange:', co.exchange || 'n/a');

try {
  const td = db.prepare("SELECT * FROM ticker_details WHERE UPPER(ticker) = ?").get(ticker.toUpperCase());
  if (td) {
    console.log('Market cap: $' + (td.market_cap / 1e9).toFixed(1) + 'B | Employees:', (td.total_employees || 0).toLocaleString());
  }
} catch {}

const q = db.prepare("SELECT * FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1").get(ticker.toUpperCase());
if (q) console.log('Price: $' + q.close + ' (' + q.quote_date + ') | Vol: ' + ((q.volume || 0) / 1e6).toFixed(1) + 'M');

// Quote history (last 5)
console.log('');
console.log('--- RECENT QUOTES ---');
const recentQ = db.prepare("SELECT quote_date, close, volume FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 10").all(ticker.toUpperCase());
for (const r of recentQ) console.log('  ' + r.quote_date + '  $' + r.close.toFixed(2) + '  vol: ' + ((r.volume || 0) / 1e6).toFixed(1) + 'M');

// Filings
const filings = db.prepare("SELECT form_type, COUNT(*) as n, MAX(filed_date) as latest FROM filings WHERE cik = ? GROUP BY form_type ORDER BY n DESC").all(co.cik);
console.log('');
console.log('--- FILINGS ---');
for (const f of filings) console.log('  ' + f.form_type.padEnd(14) + String(f.n).padStart(4) + '  latest: ' + f.latest);

// Filing signals
console.log('');
console.log('--- FILING SIGNALS ---');
const signals = db.prepare("SELECT signal_type, MAX(match_count) as matches, COUNT(*) as filings FROM filing_signals WHERE cik = ? GROUP BY signal_type ORDER BY matches DESC").all(co.cik);
if (signals.length === 0) console.log('  (no signals detected)');
for (const s of signals) console.log('  ' + s.signal_type.padEnd(24) + String(s.matches).padStart(4) + ' matches across ' + s.filings + ' filing(s)');

// Signal context
console.log('');
console.log('--- SIGNAL CONTEXT (excerpts from filings) ---');
const topSignals = db.prepare("SELECT signal_type, context_preview, match_count FROM filing_signals WHERE cik = ? ORDER BY match_count DESC LIMIT 12").all(co.cik);
for (const s of topSignals) {
  const preview = (s.context_preview || '').replace(/\n/g, ' ').substring(0, 140);
  console.log('  [' + s.signal_type + ' ' + s.match_count + 'x] ' + preview);
}

// Transcripts
console.log('');
console.log('--- TRANSCRIPTS ---');
const tx = db.prepare("SELECT * FROM transcripts WHERE UPPER(ticker) = ? ORDER BY fiscal_year DESC, fiscal_quarter DESC").all(ticker.toUpperCase());
console.log('Total:', tx.length);
for (const t of tx) {
  console.log('  ' + (t.fiscal_quarter || '?').padEnd(4) + (t.fiscal_year || '?').padEnd(6) + (t.title || '').substring(0, 65));
}

// Facts by type
console.log('');
console.log('--- TRANSCRIPT FACTS ---');
const totalFacts = db.prepare("SELECT COUNT(*) as n FROM transcript_facts WHERE UPPER(ticker) = ?").get(ticker.toUpperCase()).n;
console.log('Total facts:', totalFacts);
const factTypes = db.prepare("SELECT fact_type, COUNT(*) as n FROM transcript_facts WHERE UPPER(ticker) = ? GROUP BY fact_type ORDER BY n DESC").all(ticker.toUpperCase());
for (const ft of factTypes) console.log('  ' + (ft.fact_type || 'unknown').padEnd(15) + ft.n);

// Key facts
console.log('');
console.log('--- KEY FACTS (most recent) ---');
const facts = db.prepare("SELECT * FROM transcript_facts WHERE UPPER(ticker) = ? ORDER BY id DESC LIMIT 25").all(ticker.toUpperCase());
for (const f of facts) {
  const fact = [f.subject, f.predicate, f.object].filter(Boolean).join(' ');
  const val = f.value_numeric ? ' = ' + f.value_numeric + ' ' + (f.value_unit || '') : '';
  const quarter = f.fiscal_quarter && f.fiscal_year ? ' [' + f.fiscal_quarter + ' ' + f.fiscal_year + ']' : '';
  const speaker = f.speaker ? ' — ' + f.speaker : '';
  console.log('  [' + (f.fact_type || '?').padEnd(10) + '] ' + fact.substring(0, 80) + val + quarter + speaker);
}

// AI interest
const queries = db.prepare("SELECT COUNT(*) as n FROM agent_access_log WHERE cik_requested = ?").get(co.cik)?.n || 0;
const recent = db.prepare("SELECT COUNT(*) as n FROM agent_access_log WHERE cik_requested = ? AND created_at > datetime('now', '-7 days')").get(co.cik)?.n || 0;
console.log('');
console.log('--- AI INTEREST ---');
console.log('Total queries:', queries, '| Last 7 days:', recent);

// Analyst observations
const obs = db.prepare("SELECT * FROM analyst_observations WHERE UPPER(ticker) = ? ORDER BY id DESC").all(ticker.toUpperCase());
if (obs.length > 0) {
  console.log('');
  console.log('--- ANALYST OBSERVATIONS ---');
  for (const o of obs) {
    console.log('  [' + o.trigger_type + ' ' + o.created_at.substring(0, 10) + '] ' + (o.observation || '').substring(0, 120));
  }
}

// Summary / profile
if (co.summary) {
  console.log('');
  console.log('--- AI PROFILE ---');
  console.log(co.summary.substring(0, 500));
}
