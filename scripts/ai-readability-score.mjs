import db from '../src/db.js';

// Top 50 companies by market cap — how AI-readable are their filings?
const companies = db.prepare(`
  SELECT c.ticker, c.name, c.cik, td.market_cap
  FROM companies c
  JOIN ticker_details td ON UPPER(td.ticker) = UPPER(c.ticker)
  WHERE td.market_cap > 50000000000
  ORDER BY td.market_cap DESC
  LIMIT 50
`).all();

console.log('=== AI READABILITY SCORECARD — TOP 50 BY MARKET CAP ===\n');
console.log('Ticker  Company                    MktCap   Filings Trans Facts  Signals AIHits  Score');
console.log('─'.repeat(95));

const results = [];

for (const c of companies) {
  const filings = db.prepare('SELECT COUNT(*) as n FROM filings WHERE cik = ?').get(c.cik).n;
  const transcripts = db.prepare("SELECT COUNT(*) as n FROM transcripts WHERE UPPER(ticker) = ?").get(c.ticker.toUpperCase()).n;
  const facts = db.prepare("SELECT COUNT(*) as n FROM transcript_facts WHERE UPPER(ticker) = ?").get(c.ticker.toUpperCase()).n;
  const signals = db.prepare('SELECT COUNT(*) as n FROM filing_signals WHERE cik = ?').get(c.cik).n;
  const queries = db.prepare('SELECT COUNT(*) as n FROM agent_access_log WHERE cik_requested = ?').get(c.cik).n;

  // AI Readability Score (0-100):
  // - Do they have extractable filings? (20 pts)
  // - Do we have transcript coverage? (20 pts)
  // - Fact density from transcripts (20 pts)
  // - Filing signal clarity (20 pts)
  // - AI agent interest validates relevance (20 pts)
  const filingScore = Math.min(20, filings * 2);
  const transcriptScore = Math.min(20, transcripts * 2);
  const factScore = Math.min(20, Math.log2(1 + facts) * 3);
  const signalScore = Math.min(20, Math.log2(1 + signals) * 3);
  const queryScore = Math.min(20, Math.log2(1 + queries) * 3);
  const total = Math.round(filingScore + transcriptScore + factScore + signalScore + queryScore);

  const mcap = '$' + (c.market_cap / 1e9).toFixed(0) + 'B';

  results.push({
    ticker: c.ticker, name: c.name, mcap: c.market_cap,
    filings, transcripts, facts, signals, queries, score: total
  });

  console.log(
    c.ticker.padEnd(8) +
    c.name.substring(0, 26).padEnd(27) +
    mcap.padStart(7) +
    String(filings).padStart(8) +
    String(transcripts).padStart(6) +
    String(facts).padStart(6) +
    String(signals).padStart(8) +
    String(queries).padStart(7) +
    String(total).padStart(6)
  );
}

// Sort by score
results.sort((a, b) => b.score - a.score);

console.log('\n=== BEST AI-READABLE FILINGS (Top 10) ===');
results.slice(0, 10).forEach((r, i) => {
  console.log(`${i+1}. ${r.ticker.padEnd(6)} ${r.name.substring(0,30).padEnd(31)} Score: ${r.score}/100  (${r.facts} facts, ${r.signals} signals, ${r.queries} AI queries)`);
});

console.log('\n=== WORST AI-READABLE FILINGS (Bottom 10 of Top 50) ===');
results.slice(-10).forEach((r, i) => {
  console.log(`${41+i}. ${r.ticker.padEnd(6)} ${r.name.substring(0,30).padEnd(31)} Score: ${r.score}/100  (${r.facts} facts, ${r.signals} signals, ${r.queries} AI queries)`);
});

// Signal type distribution — which companies use the clearest language?
console.log('\n=== SIGNAL CLARITY — Which companies use language AI can parse? ===');
const signalLeaders = db.prepare(`
  SELECT c.ticker, c.name, COUNT(DISTINCT fs.signal_type) as signal_types,
    SUM(fs.match_count) as total_matches
  FROM filing_signals fs
  JOIN companies c ON c.cik = fs.cik
  JOIN ticker_details td ON UPPER(td.ticker) = UPPER(c.ticker)
  WHERE td.market_cap > 50000000000
  GROUP BY c.cik
  ORDER BY signal_types DESC, total_matches DESC
  LIMIT 15
`).all();

console.log('Ticker  Company                    SignalTypes  TotalMatches');
for (const s of signalLeaders) {
  console.log(s.ticker.padEnd(8) + s.name.substring(0,26).padEnd(27) + String(s.signal_types).padStart(11) + String(s.total_matches).padStart(13));
}

// Average filing length analysis — who writes concisely?
console.log('\n=== FILING CONCISENESS — Shorter + more signals = better writing ===');
const concise = db.prepare(`
  SELECT c.ticker, c.name,
    AVG(LENGTH(f.extracted_text)) as avg_length,
    COUNT(DISTINCT fs.signal_type) as signal_types,
    SUM(fs.match_count) as total_matches
  FROM filings f
  JOIN companies c ON c.cik = f.cik
  JOIN ticker_details td ON UPPER(td.ticker) = UPPER(c.ticker)
  LEFT JOIN filing_signals fs ON fs.cik = c.cik
  WHERE td.market_cap > 50000000000
    AND f.extracted_text IS NOT NULL
    AND LENGTH(f.extracted_text) > 100
  GROUP BY c.cik
  HAVING avg_length > 0
  ORDER BY (CAST(signal_types AS REAL) / (avg_length / 10000.0)) DESC
  LIMIT 15
`).all();

console.log('Ticker  Company                    AvgLength  SignalTypes  Signals/10Kchars');
for (const s of concise) {
  const ratio = (s.signal_types / (s.avg_length / 10000)).toFixed(2);
  console.log(s.ticker.padEnd(8) + s.name.substring(0,26).padEnd(27) + String(Math.round(s.avg_length)).padStart(9) + String(s.signal_types).padStart(12) + ratio.padStart(17));
}
