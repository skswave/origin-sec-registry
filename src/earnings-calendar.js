/**
 * Earnings Calendar — Track upcoming earnings dates for auto-capture
 *
 * Sources:
 *   1. SEC 8-K filings (Item 2.02 = "Results of Operations and Financial Condition")
 *   2. Historical quarterly patterns (companies report on similar dates each year)
 *   3. Massive.com reference data (if available on paid tier)
 *
 * Usage:
 *   node src/earnings-calendar.js                    — Show upcoming earnings for tracked companies
 *   node src/earnings-calendar.js --scan             — Scan recent 8-Ks for earnings announcements
 *   node src/earnings-calendar.js --history NVDA     — Show historical earnings dates for a company
 *   node src/earnings-calendar.js --predict          — Predict next earnings dates from patterns
 *
 * Rate limit: 10 req/sec to SEC EDGAR (we use 8/sec)
 */
import 'dotenv/config';
import { createHash } from 'crypto';
import db from './db.js';

const SEC_USER_AGENT = 'Rootz Corp research@rootz.global';
const SEC_RATE_MS = 150; // 150ms between SEC requests (under 10/sec limit)
let lastSecRequest = 0;

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function secFetch(url) {
  const now = Date.now();
  const elapsed = now - lastSecRequest;
  if (elapsed < SEC_RATE_MS) await sleep(SEC_RATE_MS - elapsed);
  lastSecRequest = Date.now();
  const res = await fetch(url, { headers: { 'User-Agent': SEC_USER_AGENT } });
  if (!res.ok) throw new Error(`SEC ${res.status}: ${await res.text().then(t => t.substring(0, 200))}`);
  return res.json();
}

// ============================================================
// DB Schema — earnings_calendar table
// ============================================================
db.exec(`
  CREATE TABLE IF NOT EXISTS earnings_calendar (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    -- Earnings event
    fiscal_quarter TEXT,             -- "Q1", "Q2", "Q3", "Q4"
    fiscal_year TEXT,                -- "FY2026", "2026"
    period_ending TEXT,              -- "2026-01-25" (fiscal period end)
    -- Dates
    announced_date TEXT,             -- when the 8-K was filed announcing earnings
    earnings_date TEXT,              -- actual/expected earnings call date
    earnings_time TEXT,              -- "BMO" (before market open), "AMC" (after close), or time
    -- Source
    source_type TEXT,                -- "8-K", "pattern", "manual", "massive"
    source_accession TEXT,           -- SEC accession if from 8-K
    source_url TEXT,
    -- Status
    status TEXT DEFAULT 'upcoming',  -- upcoming, confirmed, completed, captured
    transcript_captured INTEGER DEFAULT 0,
    -- Origin
    origin_leaf TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ticker, fiscal_quarter, fiscal_year)
  );

  CREATE INDEX IF NOT EXISTS idx_earnings_ticker ON earnings_calendar(ticker);
  CREATE INDEX IF NOT EXISTS idx_earnings_date ON earnings_calendar(earnings_date);
  CREATE INDEX IF NOT EXISTS idx_earnings_status ON earnings_calendar(status);
`);

// ============================================================
// Scan SEC EDGAR for earnings-related 8-K filings
// Item 2.02 = "Results of Operations and Financial Condition"
// These are filed when a company reports quarterly results
// ============================================================
async function scanRecentEarnings8Ks(days = 30) {
  const startDate = new Date(Date.now() - days * 86400000).toISOString().split('T')[0];
  const endDate = new Date().toISOString().split('T')[0];

  console.log(`Scanning SEC EDGAR for earnings 8-Ks: ${startDate} to ${endDate}`);

  // Use EDGAR full-text search for "results of operations" in 8-K filings
  const url = `https://efts.sec.gov/LATEST/search-index?q=%22results+of+operations%22&dateRange=custom&startdt=${startDate}&enddt=${endDate}&forms=8-K&from=0&size=100`;

  try {
    const data = await secFetch(url);
    const hits = data.hits?.hits || [];
    console.log(`Found ${hits.length} earnings-related 8-Ks`);

    let inserted = 0;
    for (const hit of hits) {
      const src = hit._source || {};
      const ticker = extractTicker(src);
      if (!ticker) continue;

      const filedDate = src.file_date;
      const accession = src.file_num || hit._id;

      // Try to determine fiscal quarter from the filing
      const fq = guessFiscalQuarter(filedDate);

      try {
        db.prepare(`
          INSERT OR IGNORE INTO earnings_calendar
          (ticker, cik, fiscal_quarter, fiscal_year, earnings_date, source_type, source_accession, status)
          VALUES (?, ?, ?, ?, ?, '8-K', ?, 'completed')
        `).run(ticker, src.cik, fq.quarter, fq.year, filedDate, accession);
        inserted++;
      } catch (e) { /* duplicate */ }
    }

    console.log(`  Inserted ${inserted} new earnings events`);
    return inserted;
  } catch (e) {
    console.log(`  Error: ${e.message}`);
    return 0;
  }
}

// Extract ticker from EDGAR search hit
function extractTicker(src) {
  // Try display_names first: "NVIDIA CORP  (NVDA)  (CIK 0001045810)"
  const displayName = (src.display_names || [])[0] || '';
  const tickerMatch = displayName.match(/\(([A-Z]{1,5})\)/);
  if (tickerMatch) return tickerMatch[1];

  // Fall back to our DB lookup by CIK
  if (src.cik) {
    const padded = String(src.cik).padStart(10, '0');
    const company = db.prepare('SELECT ticker FROM companies WHERE cik = ?').get(padded);
    if (company) return company.ticker;
  }
  return null;
}

// Estimate fiscal quarter from a filing date
// NOTE: This is an estimate — companies with non-standard fiscal years (e.g. AAPL ends Sep)
// will be off by one quarter. Tagged as source_type='8-K' (the filing date is confirmed,
// but the quarter assignment is estimated).
function guessFiscalQuarter(dateStr) {
  const d = new Date(dateStr);
  const month = d.getMonth() + 1;
  const year = d.getFullYear();

  // Most companies: Jan-Mar = Q4 results, Apr-Jun = Q1, Jul-Sep = Q2, Oct-Dec = Q3
  // (they report ~1-2 months after quarter end)
  if (month >= 1 && month <= 3) return { quarter: 'Q4', year: `FY${year - 1}` };
  if (month >= 4 && month <= 6) return { quarter: 'Q1', year: `FY${year}` };
  if (month >= 7 && month <= 9) return { quarter: 'Q2', year: `FY${year}` };
  return { quarter: 'Q3', year: `FY${year}` };
}

// ============================================================
// Predict next earnings dates from historical patterns
// Companies tend to report on similar dates each year
// ============================================================
function predictNextEarnings(ticker) {
  // Find historical 8-K filings for this company that look like earnings
  const company = db.prepare('SELECT cik, name FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  if (!company) return null;

  // Get 8-K filing dates (these cluster around earnings)
  const filings8k = db.prepare(`
    SELECT filed_date, period_ending, accession
    FROM filings
    WHERE cik = ? AND form_type = '8-K'
    ORDER BY filed_date DESC
    LIMIT 20
  `).all(company.cik);

  if (filings8k.length < 4) return null;

  // Extract month/day patterns from historical dates
  const dates = filings8k.map(f => new Date(f.filed_date));
  const monthDays = dates.map(d => ({ month: d.getMonth() + 1, day: d.getDate() }));

  // Find quarterly clusters (earnings are typically 4x/year)
  const quarters = {};
  for (const md of monthDays) {
    const q = Math.ceil(md.month / 3);
    if (!quarters[q]) quarters[q] = [];
    quarters[q].push(md);
  }

  // Predict next date based on most recent pattern
  const now = new Date();
  const currentQ = Math.ceil((now.getMonth() + 1) / 3);
  const nextQ = (currentQ % 4) + 1;
  const nextYear = nextQ <= currentQ ? now.getFullYear() + 1 : now.getFullYear();

  // Use historical average for that quarter
  const historicalForQ = quarters[nextQ] || [];
  if (historicalForQ.length === 0) return null;

  const avgDay = Math.round(historicalForQ.reduce((s, md) => s + md.day, 0) / historicalForQ.length);
  const avgMonth = historicalForQ[0].month; // Use most common month

  return {
    ticker,
    name: company.name,
    predicted_date: `${nextYear}-${String(avgMonth).padStart(2, '0')}-${String(avgDay).padStart(2, '0')}`,
    confidence: historicalForQ.length >= 3 ? 'high' : historicalForQ.length >= 2 ? 'medium' : 'low',
    based_on: `${historicalForQ.length} historical Q${nextQ} filings`,
    recent_8k_dates: filings8k.slice(0, 8).map(f => f.filed_date),
  };
}

// ============================================================
// Build calendar from our existing transcript data
// If we have a transcript, we know the exact earnings date
// ============================================================
function buildFromTranscripts() {
  let transcripts;
  try {
    transcripts = db.prepare(`
      SELECT t.ticker, t.cik, t.fiscal_quarter, t.fiscal_year, t.call_date, t.title,
             c.name as company_name
      FROM transcripts t
      LEFT JOIN companies c ON t.cik = c.cik
      WHERE t.call_date IS NOT NULL
      ORDER BY t.call_date DESC
    `).all();
  } catch (e) {
    console.log('No transcripts table yet');
    return 0;
  }

  let inserted = 0;
  for (const t of transcripts) {
    try {
      db.prepare(`
        INSERT OR IGNORE INTO earnings_calendar
        (ticker, cik, fiscal_quarter, fiscal_year, earnings_date, source_type, status, transcript_captured)
        VALUES (?, ?, ?, ?, ?, 'transcript', 'completed', 1)
      `).run(t.ticker, t.cik, t.fiscal_quarter, t.fiscal_year, t.call_date);
      inserted++;
    } catch (e) { /* duplicate */ }
  }

  console.log(`  ${inserted} earnings events from transcripts`);
  return inserted;
}

// ============================================================
// Predict upcoming earnings for all Fortune 500
// ============================================================
function predictAll() {
  const tickers = db.prepare(`
    SELECT DISTINCT ticker FROM companies
    WHERE ticker IN (SELECT DISTINCT ticker FROM stock_quotes)
    ORDER BY ticker
  `).all().map(r => r.ticker);

  console.log(`Predicting next earnings for ${tickers.length} tickers\n`);

  const predictions = [];
  for (const ticker of tickers) {
    const pred = predictNextEarnings(ticker);
    if (pred && pred.confidence !== 'low') {
      predictions.push(pred);
    }
  }

  // Sort by predicted date
  predictions.sort((a, b) => a.predicted_date.localeCompare(b.predicted_date));

  // Show upcoming (next 30 days)
  const cutoff = new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];
  const upcoming = predictions.filter(p => p.predicted_date <= cutoff && p.predicted_date >= new Date().toISOString().split('T')[0]);

  console.log(`=== Predicted Earnings — Next 30 Days (${upcoming.length} companies) ===\n`);
  for (const p of upcoming) {
    console.log(`  ${p.predicted_date}  ${p.ticker.padEnd(6)} ${p.name?.substring(0, 30).padEnd(32)} [${p.confidence}]`);
  }

  // Store predictions — clearly tagged as estimated
  let stored = 0;
  for (const p of predictions) {
    // Derive fiscal quarter from the predicted reporting month
    const predDate = new Date(p.predicted_date);
    const predMonth = predDate.getMonth() + 1;
    const predYear = predDate.getFullYear();
    // Reporting month → quarter being reported (1-2 month lag)
    const fq = predMonth >= 1 && predMonth <= 3 ? { q: 'Q4', fy: `FY${predYear - 1}` }
      : predMonth >= 4 && predMonth <= 6 ? { q: 'Q1', fy: `FY${predYear}` }
      : predMonth >= 7 && predMonth <= 9 ? { q: 'Q2', fy: `FY${predYear}` }
      : { q: 'Q3', fy: `FY${predYear}` };

    try {
      db.prepare(`
        INSERT OR IGNORE INTO earnings_calendar
        (ticker, fiscal_quarter, fiscal_year, earnings_date, source_type, status)
        VALUES (?, ?, ?, ?, 'pattern', 'upcoming')
      `).run(p.ticker, fq.q, fq.fy, p.predicted_date);
      stored++;
    } catch (e) { /* duplicate */ }
  }

  console.log(`\nTotal predictions: ${predictions.length} (${stored} new stored)`);
  console.log(`Next 30 days: ${upcoming.length} companies`);
  return predictions;
}

// ============================================================
// Show calendar (upcoming earnings)
// ============================================================
function showCalendar(days = 30) {
  const cutoff = new Date(Date.now() + days * 86400000).toISOString().split('T')[0];
  const today = new Date().toISOString().split('T')[0];

  const upcoming = db.prepare(`
    SELECT ec.*, c.name as company_name
    FROM earnings_calendar ec
    LEFT JOIN companies c ON ec.ticker = c.ticker
    WHERE ec.earnings_date >= ? AND ec.earnings_date <= ?
    ORDER BY ec.earnings_date
  `).all(today, cutoff);

  console.log(`\n=== Earnings Calendar — Next ${days} Days ===`);
  console.log(`  ${upcoming.length} events\n`);

  let currentDate = '';
  for (const e of upcoming) {
    if (e.earnings_date !== currentDate) {
      currentDate = e.earnings_date;
      console.log(`\n  ${currentDate}:`);
    }
    const status = e.transcript_captured ? '  [transcript captured]' : e.status === 'completed' ? '  [reported]' : '';
    console.log(`    ${e.ticker.padEnd(6)} ${(e.company_name || '').substring(0, 35).padEnd(37)} ${e.fiscal_quarter || ''} ${e.fiscal_year || ''} (${e.source_type})${status}`);
  }

  // Stats
  const total = db.prepare('SELECT COUNT(*) as n FROM earnings_calendar').get().n;
  const captured = db.prepare('SELECT COUNT(*) as n FROM earnings_calendar WHERE transcript_captured = 1').get().n;
  console.log(`\n  Total calendar entries: ${total}`);
  console.log(`  Transcripts captured: ${captured}`);
}

// ============================================================
// Show history for one ticker
// ============================================================
function showHistory(ticker) {
  const company = db.prepare('SELECT cik, name FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  if (!company) {
    console.log(`Company not found: ${ticker}`);
    return;
  }

  console.log(`\n=== Earnings History: ${company.name} (${ticker}) ===\n`);

  // From calendar
  const calendar = db.prepare(`
    SELECT * FROM earnings_calendar WHERE UPPER(ticker) = ? ORDER BY earnings_date DESC
  `).all(ticker.toUpperCase());

  if (calendar.length > 0) {
    console.log('Calendar entries:');
    for (const e of calendar) {
      const status = e.transcript_captured ? ' [transcript]' : '';
      console.log(`  ${e.earnings_date || '?'}  ${e.fiscal_quarter || ''} ${e.fiscal_year || ''}  (${e.source_type})${status}`);
    }
  }

  // From 8-K filings
  const filings = db.prepare(`
    SELECT filed_date, period_ending, accession FROM filings
    WHERE cik = ? AND form_type = '8-K'
    ORDER BY filed_date DESC LIMIT 12
  `).all(company.cik);

  console.log(`\nRecent 8-K filings (${filings.length}):`);
  for (const f of filings) {
    console.log(`  ${f.filed_date}  period: ${f.period_ending || '?'}  ${f.accession}`);
  }

  // Prediction
  const pred = predictNextEarnings(ticker);
  if (pred) {
    console.log(`\nPredicted next: ${pred.predicted_date} [${pred.confidence}]`);
    console.log(`  Based on: ${pred.based_on}`);
  }
}

// ============================================================
// Main
// ============================================================
const args = process.argv.slice(2);

if (args[0] === '--scan') {
  const days = parseInt(args[1]) || 30;
  console.log('Building calendar from transcripts...');
  buildFromTranscripts();
  console.log('\nScanning SEC EDGAR for recent earnings 8-Ks...');
  await scanRecentEarnings8Ks(days);
  console.log('');
  showCalendar(30);

} else if (args[0] === '--history') {
  const ticker = args[1] || 'NVDA';
  showHistory(ticker);

} else if (args[0] === '--predict') {
  buildFromTranscripts();
  predictAll();

} else {
  // Default: show calendar
  showCalendar(30);
}
