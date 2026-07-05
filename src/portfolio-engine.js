/**
 * portfolio-engine.js — Origin Signal Index
 *
 * Systematic stock selection using Origin's filing signals, AI query volume,
 * and transcript data. Simple long-only, no options, no leverage.
 *
 * Usage:
 *   node src/portfolio-engine.js --score           # Score all eligible tickers
 *   node src/portfolio-engine.js --allocate        # Build initial $100K portfolio from top scores
 *   node src/portfolio-engine.js --backtest        # Backtest from earliest quote date
 *   node src/portfolio-engine.js --rebalance       # Check for rebalance triggers
 *   node src/portfolio-engine.js --status          # Current portfolio status + P&L
 *   node src/portfolio-engine.js --history         # Portfolio value over time
 */
import db from './db.js';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load .env for standalone CLI use
const envPath = join(__dirname, '..', '.env');
if (existsSync(envPath)) {
  readFileSync(envPath, 'utf-8').split('\n').forEach(line => {
    const m = line.match(/^([^#=]+)=(.*)/);
    if (m) process.env[m[1].trim()] = m[2].trim();
  });
}

// ============================================================
// Schema
// ============================================================
db.exec(`
  CREATE TABLE IF NOT EXISTS portfolio_positions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    shares REAL NOT NULL,
    entry_price REAL NOT NULL,
    entry_date TEXT NOT NULL,
    entry_signal_score REAL,
    current_price REAL,
    current_date TEXT,
    status TEXT DEFAULT 'open',
    exit_price REAL,
    exit_date TEXT,
    exit_reason TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS portfolio_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    snapshot_date TEXT NOT NULL,
    total_value REAL NOT NULL,
    cash REAL NOT NULL,
    invested REAL NOT NULL,
    positions INTEGER NOT NULL,
    benchmark_value REAL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS portfolio_scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    score_date TEXT NOT NULL,
    filing_score REAL DEFAULT 0,
    query_score REAL DEFAULT 0,
    transcript_score REAL DEFAULT 0,
    total_score REAL DEFAULT 0,
    rank INTEGER,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS portfolio_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_portfolio_pos_ticker ON portfolio_positions(ticker);
  CREATE INDEX IF NOT EXISTS idx_portfolio_pos_status ON portfolio_positions(status);
  CREATE INDEX IF NOT EXISTS idx_portfolio_scores_date ON portfolio_scores(score_date);
  CREATE INDEX IF NOT EXISTS idx_portfolio_snap_date ON portfolio_snapshots(snapshot_date);
`);

// Initialize config defaults
try {
  db.prepare("INSERT OR IGNORE INTO portfolio_config (key, value) VALUES ('initial_capital', '100000')").run();
  db.prepare("INSERT OR IGNORE INTO portfolio_config (key, value) VALUES ('cash', '100000')").run();
  db.prepare("INSERT OR IGNORE INTO portfolio_config (key, value) VALUES ('max_positions', '20')").run();
  db.prepare("INSERT OR IGNORE INTO portfolio_config (key, value) VALUES ('max_position_pct', '10')").run();
  db.prepare("INSERT OR IGNORE INTO portfolio_config (key, value) VALUES ('inception_date', '2026-03-09')").run();
} catch {}

function getConfig(key) {
  return db.prepare("SELECT value FROM portfolio_config WHERE key = ?").get(key)?.value;
}

// ============================================================
// Signal Scoring Engine
// ============================================================

// Signal weights — forward-looking signals weighted higher
const SIGNAL_WEIGHTS = {
  ai_adoption:       10,
  capex_increase:     8,
  growth_inflection:  7,
  platform_shift:     6,
  strategic_event:    4,
  backlog_growth:     5,
  // Contrarian / watch signals (lower weight, mean-reverting)
  restructuring:      3,
  margin_pressure:    2,
  cost_reduction:     4,
  // Noise filters
  risk_factor:        0,   // Every company has these, no signal value
  risk_concentration: 0,
};

function scoreFilingSignals(ticker) {
  // Get all signals for this company, deduplicated by type
  const company = db.prepare("SELECT cik FROM companies WHERE UPPER(ticker) = ?").get(ticker.toUpperCase());
  if (!company) return 0;

  const signals = db.prepare(`
    SELECT signal_type, MAX(match_count) as match_count
    FROM filing_signals WHERE cik = ?
    GROUP BY signal_type
  `).all(company.cik);

  if (signals.length === 0) return 0;

  // Weighted score: signal_weight * log(1 + match_count)
  // Using log to compress outliers (100 matches isn't 10x better than 10)
  let rawScore = 0;
  let maxPossible = 0;

  for (const sig of signals) {
    const weight = SIGNAL_WEIGHTS[sig.signal_type] ?? 1;
    rawScore += weight * Math.log2(1 + sig.match_count);
    maxPossible += weight * Math.log2(100); // Normalize against a "perfect" score
  }

  // Add bonus for signal breadth (more signal types = more complete picture)
  const meaningfulSignals = signals.filter(s => (SIGNAL_WEIGHTS[s.signal_type] ?? 1) > 0);
  const breadthBonus = Math.min(meaningfulSignals.length / 6, 1) * 10; // Up to 10 points for 6+ signal types

  return Math.min(100, (rawScore / Math.max(maxPossible, 1)) * 90 + breadthBonus);
}

function scoreQueryVolume(ticker) {
  const company = db.prepare("SELECT cik FROM companies WHERE UPPER(ticker) = ?").get(ticker.toUpperCase());
  if (!company) return 0;

  // Total queries
  const total = db.prepare("SELECT COUNT(*) as n FROM agent_access_log WHERE cik_requested = ?").get(company.cik)?.n || 0;
  if (total === 0) return 0;

  // Recent queries (last 7 days) vs average
  let recent = 0, avg = 0;
  try {
    recent = db.prepare(`
      SELECT COUNT(*) as n FROM agent_access_log
      WHERE cik_requested = ? AND created_at > datetime('now', '-7 days')
    `).get(company.cik)?.n || 0;

    avg = db.prepare(`
      SELECT COUNT(*) * 1.0 / 30 as avg FROM agent_access_log
      WHERE cik_requested = ? AND created_at > datetime('now', '-30 days')
    `).get(company.cik)?.avg || 0;
  } catch {}

  // Score: base from total volume (log scale) + momentum bonus
  const baseScore = Math.min(50, Math.log2(1 + total) * 5);
  const momentumBonus = avg > 0 && recent > avg * 7 * 1.5
    ? Math.min(30, (recent / (avg * 7) - 1) * 20)  // Surge bonus
    : 0;

  // Diversity bonus: are multiple AI platforms querying?
  let diversityBonus = 0;
  try {
    const platforms = db.prepare(`
      SELECT COUNT(DISTINCT agent_type) as n FROM agent_access_log
      WHERE cik_requested = ? AND agent_type IN ('gpt','claude','gemini','perplexity')
    `).get(company.cik)?.n || 0;
    diversityBonus = Math.min(20, platforms * 5);
  } catch {}

  return Math.min(100, baseScore + momentumBonus + diversityBonus);
}

function scoreTranscripts(ticker) {
  let transcriptCount = 0;
  try {
    transcriptCount = db.prepare("SELECT COUNT(*) as n FROM transcripts WHERE UPPER(ticker) = ?").get(ticker.toUpperCase())?.n || 0;
  } catch {}

  if (transcriptCount === 0) return 0;

  // More transcripts = more data = higher confidence
  const coverageScore = Math.min(40, transcriptCount * 4); // Up to 40 for 10+ transcripts

  // Fact density — more structured facts = better analyzed
  let factCount = 0;
  try {
    factCount = db.prepare("SELECT COUNT(*) as n FROM transcript_facts WHERE UPPER(ticker) = ?").get(ticker.toUpperCase())?.n || 0;
  } catch {}
  const factScore = Math.min(30, Math.log2(1 + factCount) * 5);

  // Speaker diversity — more speakers = more management access
  let speakerCount = 0;
  try {
    speakerCount = db.prepare("SELECT COUNT(DISTINCT speaker) as n FROM transcript_facts WHERE UPPER(ticker) = ? AND speaker IS NOT NULL").get(ticker.toUpperCase())?.n || 0;
  } catch {}
  const speakerScore = Math.min(30, speakerCount * 3);

  return Math.min(100, coverageScore + factScore + speakerScore);
}

function computeScore(ticker) {
  const filing = scoreFilingSignals(ticker);
  const query = scoreQueryVolume(ticker);
  const transcript = scoreTranscripts(ticker);

  // Weighted composite: 40% filing signals, 30% query volume, 30% transcripts
  const total = filing * 0.40 + query * 0.30 + transcript * 0.30;

  return {
    ticker: ticker.toUpperCase(),
    filing_score: Math.round(filing * 100) / 100,
    query_score: Math.round(query * 100) / 100,
    transcript_score: Math.round(transcript * 100) / 100,
    total_score: Math.round(total * 100) / 100,
  };
}

function scoreAll() {
  console.log('  Pre-computing all scoring data in batch...');

  // 1. Build eligible set from ticker_details (fast, indexed)
  // Companies with market cap > $1B that also have quotes
  const allDetails = db.prepare(`
    SELECT UPPER(td.ticker) as ticker, td.market_cap, c.cik
    FROM ticker_details td
    JOIN companies c ON UPPER(c.ticker) = UPPER(td.ticker)
    WHERE td.market_cap > 1000000000
  `).all();

  // Filter to only tickers with quotes
  const quoteTickers = new Set();
  db.prepare("SELECT DISTINCT UPPER(ticker) as ticker FROM stock_quotes").all()
    .forEach(r => quoteTickers.add(r.ticker));

  const eligible = allDetails.filter(d => quoteTickers.has(d.ticker));
  console.log(`  ${eligible.length} eligible tickers (have quotes + market cap > $1B)`);

  // Build ticker→cik map
  const tickerCik = {};
  eligible.forEach(e => { tickerCik[e.ticker] = e.cik; });

  // 2. Batch filing signals — one query for all
  console.log('  Batch filing signals...');
  const allSignals = {};
  db.prepare(`
    SELECT cik, signal_type, MAX(match_count) as match_count
    FROM filing_signals GROUP BY cik, signal_type
  `).all().forEach(r => {
    if (!allSignals[r.cik]) allSignals[r.cik] = [];
    allSignals[r.cik].push(r);
  });

  // 3. Batch query volumes — one query
  console.log('  Batch query volumes...');
  const queryTotals = {};
  try {
    db.prepare(`
      SELECT cik_requested as cik, COUNT(*) as total,
        COUNT(DISTINCT agent_type) as platforms
      FROM agent_access_log WHERE cik_requested IS NOT NULL
      GROUP BY cik_requested
    `).all().forEach(r => { queryTotals[r.cik] = r; });
  } catch {}

  // 4. Batch transcript data — one query each
  console.log('  Batch transcripts...');
  const txCounts = {};
  try {
    db.prepare("SELECT UPPER(ticker) as ticker, COUNT(*) as n FROM transcripts GROUP BY UPPER(ticker)")
      .all().forEach(r => { txCounts[r.ticker] = r.n; });
  } catch {}
  const factCounts = {};
  try {
    db.prepare("SELECT UPPER(ticker) as ticker, COUNT(*) as n FROM transcript_facts GROUP BY UPPER(ticker)")
      .all().forEach(r => { factCounts[r.ticker] = r.n; });
  } catch {}
  const speakerCounts = {};
  try {
    db.prepare("SELECT UPPER(ticker) as ticker, COUNT(DISTINCT speaker) as n FROM transcript_facts WHERE speaker IS NOT NULL GROUP BY UPPER(ticker)")
      .all().forEach(r => { speakerCounts[r.ticker] = r.n; });
  } catch {}

  console.log('  Computing scores...');
  const today = new Date().toISOString().split('T')[0];
  const scores = [];

  for (const { ticker } of eligible) {
    const cik = tickerCik[ticker];

    // Filing score from pre-loaded signals
    let filingScore = 0;
    const sigs = allSignals[cik] || [];
    if (sigs.length > 0) {
      let rawScore = 0, maxPossible = 0;
      for (const sig of sigs) {
        const weight = SIGNAL_WEIGHTS[sig.signal_type] ?? 1;
        rawScore += weight * Math.log2(1 + sig.match_count);
        maxPossible += weight * Math.log2(100);
      }
      const meaningful = sigs.filter(s => (SIGNAL_WEIGHTS[s.signal_type] ?? 1) > 0);
      const breadthBonus = Math.min(meaningful.length / 6, 1) * 10;
      filingScore = Math.min(100, (rawScore / Math.max(maxPossible, 1)) * 90 + breadthBonus);
    }

    // Query score from pre-loaded totals
    let queryScore = 0;
    const qd = queryTotals[cik];
    if (qd) {
      const baseScore = Math.min(50, Math.log2(1 + qd.total) * 5);
      const diversityBonus = Math.min(20, qd.platforms * 5);
      queryScore = Math.min(100, baseScore + diversityBonus);
    }

    // Transcript score from pre-loaded counts
    const txCount = txCounts[ticker] || 0;
    const fCount = factCounts[ticker] || 0;
    const spCount = speakerCounts[ticker] || 0;
    let transcriptScore = 0;
    if (txCount > 0) {
      transcriptScore = Math.min(100,
        Math.min(40, txCount * 4) +
        Math.min(30, Math.log2(1 + fCount) * 5) +
        Math.min(30, spCount * 3)
      );
    }

    const total = filingScore * 0.40 + queryScore * 0.30 + transcriptScore * 0.30;

    scores.push({
      ticker,
      filing_score: Math.round(filingScore * 100) / 100,
      query_score: Math.round(queryScore * 100) / 100,
      transcript_score: Math.round(transcriptScore * 100) / 100,
      total_score: Math.round(total * 100) / 100,
    });
  }

  scores.sort((a, b) => b.total_score - a.total_score);
  scores.forEach((s, i) => s.rank = i + 1);

  // Save to DB
  db.prepare("DELETE FROM portfolio_scores WHERE score_date = ?").run(today);
  const insert = db.prepare(`
    INSERT INTO portfolio_scores (ticker, score_date, filing_score, query_score, transcript_score, total_score, rank)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const s of scores) {
    insert.run(s.ticker, today, s.filing_score, s.query_score, s.transcript_score, s.total_score, s.rank);
  }

  console.log(`  Scored ${scores.length} tickers. Top: ${scores[0]?.ticker} (${scores[0]?.total_score})`);
  return scores;
}

// ============================================================
// Portfolio Allocation
// ============================================================

function allocatePortfolio(scores, capital = 100000) {
  const maxPositions = parseInt(getConfig('max_positions') || '20');
  const maxPct = parseInt(getConfig('max_position_pct') || '10') / 100;

  // Take top N by score
  const picks = scores.slice(0, maxPositions);
  if (picks.length === 0) return [];

  // Signal-weighted position sizing
  // Higher score = bigger position, but capped at max_pct
  const totalScore = picks.reduce((s, p) => s + p.total_score, 0);

  const positions = [];
  let allocated = 0;

  for (const pick of picks) {
    // Weight proportional to score, capped
    let weight = pick.total_score / totalScore;
    weight = Math.min(weight, maxPct);
    const dollarAmount = Math.floor(capital * weight);

    // Get latest price
    const quote = db.prepare("SELECT close, quote_date FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1")
      .get(pick.ticker);

    if (!quote || quote.close <= 0) continue;

    const shares = Math.floor(dollarAmount / quote.close); // Whole shares only
    if (shares <= 0) continue;

    const actualCost = shares * quote.close;
    allocated += actualCost;

    positions.push({
      ticker: pick.ticker,
      shares,
      entry_price: quote.close,
      entry_date: quote.quote_date,
      signal_score: pick.total_score,
      cost: actualCost,
      weight: actualCost / capital,
    });
  }

  return { positions, allocated, cash: capital - allocated };
}

// ============================================================
// Backtest
// ============================================================

function backtest() {
  const inceptionDate = getConfig('inception_date') || '2026-03-09';
  const capital = parseFloat(getConfig('initial_capital') || '100000');

  // Get all trading days
  const tradingDays = db.prepare(`
    SELECT DISTINCT quote_date FROM stock_quotes
    WHERE quote_date >= ? ORDER BY quote_date
  `).all(inceptionDate).map(r => r.quote_date);

  console.log(`\nBacktest: ${inceptionDate} to ${tradingDays[tradingDays.length - 1]}`);
  console.log(`Capital: $${capital.toLocaleString()}`);
  console.log(`Trading days: ${tradingDays.length}\n`);

  // Score all tickers as of inception
  const scores = scoreAll();
  const maxPositions = parseInt(getConfig('max_positions') || '20');
  const picks = scores.slice(0, maxPositions);

  // Get inception prices
  const portfolio = [];
  let invested = 0;

  const totalScore = picks.reduce((s, p) => s + p.total_score, 0);
  const maxPct = parseInt(getConfig('max_position_pct') || '10') / 100;

  for (const pick of picks) {
    let weight = pick.total_score / totalScore;
    weight = Math.min(weight, maxPct);
    const dollarAmount = Math.floor(capital * weight);

    const inceptionQuote = db.prepare(
      "SELECT close FROM stock_quotes WHERE UPPER(ticker) = ? AND quote_date >= ? ORDER BY quote_date ASC LIMIT 1"
    ).get(pick.ticker, inceptionDate);

    if (!inceptionQuote || inceptionQuote.close <= 0) continue;

    const shares = Math.floor(dollarAmount / inceptionQuote.close);
    if (shares <= 0) continue;

    const cost = shares * inceptionQuote.close;
    invested += cost;

    portfolio.push({
      ticker: pick.ticker,
      shares,
      entryPrice: inceptionQuote.close,
      score: pick.total_score,
    });
  }

  const cash = capital - invested;

  console.log(`Positions: ${portfolio.length}`);
  console.log(`Invested: $${invested.toFixed(2)}`);
  console.log(`Cash: $${cash.toFixed(2)}\n`);

  // Pre-load all quotes for portfolio tickers in one query
  console.log('Loading price history...');
  const priceCache = {};
  for (const pos of portfolio) {
    const quotes = db.prepare(
      "SELECT quote_date, close FROM stock_quotes WHERE UPPER(ticker) = ? AND quote_date >= ? ORDER BY quote_date"
    ).all(pos.ticker, inceptionDate);
    priceCache[pos.ticker] = {};
    quotes.forEach(q => { priceCache[pos.ticker][q.quote_date] = q.close; });
  }

  // SPY benchmark
  const spyQuotes = {};
  const spyAll = db.prepare(
    "SELECT quote_date, close FROM stock_quotes WHERE ticker = 'SPY' AND quote_date >= ? ORDER BY quote_date"
  ).all(inceptionDate);
  spyAll.forEach(q => { spyQuotes[q.quote_date] = q.close; });
  const spyInceptionPrice = spyAll.length > 0 ? spyAll[0].close : null;

  // Track daily portfolio value using cached prices
  const dailyValues = [];

  for (const day of tradingDays) {
    let dayValue = cash;

    for (const pos of portfolio) {
      // Find most recent price on or before this day
      let price = priceCache[pos.ticker][day];
      if (!price) {
        // Walk backwards to find last known price
        for (let i = tradingDays.indexOf(day) - 1; i >= 0; i--) {
          price = priceCache[pos.ticker][tradingDays[i]];
          if (price) break;
        }
      }
      dayValue += pos.shares * (price || pos.entryPrice);
    }

    // SPY benchmark
    let benchmarkValue = null;
    if (spyInceptionPrice) {
      let spyPrice = spyQuotes[day];
      if (!spyPrice) {
        for (let i = tradingDays.indexOf(day) - 1; i >= 0; i--) {
          spyPrice = spyQuotes[tradingDays[i]];
          if (spyPrice) break;
        }
      }
      if (spyPrice) benchmarkValue = capital * (spyPrice / spyInceptionPrice);
    }

    dailyValues.push({ date: day, value: dayValue, benchmark: benchmarkValue });
  }

  // Print results
  console.log('=== PORTFOLIO PERFORMANCE ===\n');
  console.log('Date         Value        Return    Benchmark');
  console.log('─'.repeat(55));

  for (const d of dailyValues) {
    const ret = ((d.value - capital) / capital * 100).toFixed(2);
    const bench = d.benchmark ? ((d.benchmark - capital) / capital * 100).toFixed(2) + '%' : 'N/A';
    if (d.date === tradingDays[0] || d.date === tradingDays[tradingDays.length - 1] ||
        tradingDays.indexOf(d.date) % 5 === 0) {
      console.log(`${d.date}  $${d.value.toFixed(0).padStart(9)}  ${(ret + '%').padStart(8)}    ${bench}`);
    }
  }

  const first = dailyValues[0];
  const last = dailyValues[dailyValues.length - 1];
  const totalReturn = (last.value - capital) / capital * 100;

  console.log('\n=== SUMMARY ===');
  console.log(`Inception:  ${first.date}  $${capital.toLocaleString()}`);
  console.log(`Current:    ${last.date}  $${last.value.toFixed(2).toLocaleString()}`);
  console.log(`Return:     ${totalReturn >= 0 ? '+' : ''}${totalReturn.toFixed(2)}%`);
  console.log(`P&L:        ${totalReturn >= 0 ? '+' : ''}$${(last.value - capital).toFixed(2)}`);
  if (last.benchmark) {
    const benchReturn = (last.benchmark - capital) / capital * 100;
    console.log(`SPY return: ${benchReturn >= 0 ? '+' : ''}${benchReturn.toFixed(2)}%`);
    console.log(`Alpha:      ${(totalReturn - benchReturn) >= 0 ? '+' : ''}${(totalReturn - benchReturn).toFixed(2)}%`);
  }

  // Print individual positions
  console.log('\n=== HOLDINGS ===\n');
  console.log('Ticker  Shares  Entry     Current   P&L       Score');
  console.log('─'.repeat(60));

  const posResults = [];
  for (const pos of portfolio) {
    const latestQ = db.prepare(
      "SELECT close, quote_date FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1"
    ).get(pos.ticker);
    const current = latestQ?.close || pos.entryPrice;
    const pnl = (current - pos.entryPrice) * pos.shares;
    const pnlPct = ((current - pos.entryPrice) / pos.entryPrice * 100).toFixed(1);
    posResults.push({ ...pos, current, pnl, pnlPct: parseFloat(pnlPct) });
    console.log(`${pos.ticker.padEnd(8)}${String(pos.shares).padStart(5)}  $${pos.entryPrice.toFixed(2).padStart(8)} $${current.toFixed(2).padStart(8)}  ${(pnl >= 0 ? '+' : '') + '$' + pnl.toFixed(0).padStart(7)} (${pnlPct}%)  ${pos.score.toFixed(1)}`);
  }

  // Winners and losers
  posResults.sort((a, b) => b.pnlPct - a.pnlPct);
  console.log(`\nBest:   ${posResults[0].ticker} ${posResults[0].pnlPct >= 0 ? '+' : ''}${posResults[0].pnlPct}%`);
  console.log(`Worst:  ${posResults[posResults.length - 1].ticker} ${posResults[posResults.length - 1].pnlPct >= 0 ? '+' : ''}${posResults[posResults.length - 1].pnlPct}%`);

  // Save positions to DB
  db.prepare("DELETE FROM portfolio_positions").run();
  const insertPos = db.prepare(`
    INSERT INTO portfolio_positions (ticker, shares, entry_price, entry_date, entry_signal_score, current_price, current_date, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'open')
  `);
  for (const pos of posResults) {
    insertPos.run(pos.ticker, pos.shares, pos.entryPrice, first.date, pos.score, pos.current, last.date);
  }

  // Save daily snapshots
  db.prepare("DELETE FROM portfolio_snapshots").run();
  const insertSnap = db.prepare(`
    INSERT INTO portfolio_snapshots (snapshot_date, total_value, cash, invested, positions, benchmark_value)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const d of dailyValues) {
    insertSnap.run(d.date, d.value, cash, d.value - cash, portfolio.length, d.benchmark);
  }

  return { portfolio: posResults, dailyValues, totalReturn, capital };
}

// ============================================================
// Status
// ============================================================

function showStatus() {
  const positions = db.prepare("SELECT * FROM portfolio_positions WHERE status = 'open' ORDER BY entry_signal_score DESC").all();
  if (positions.length === 0) {
    console.log('No portfolio allocated yet. Run --backtest or --allocate first.');
    return;
  }

  const cash = parseFloat(getConfig('cash') || '0');
  const capital = parseFloat(getConfig('initial_capital') || '100000');

  let totalValue = cash;
  console.log('\n=== ORIGIN SIGNAL INDEX ===\n');
  console.log('Ticker  Shares  Entry     Current   P&L         Weight  Score');
  console.log('─'.repeat(70));

  for (const pos of positions) {
    const q = db.prepare("SELECT close, quote_date FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1")
      .get(pos.ticker);
    const current = q?.close || pos.entry_price;
    const posValue = pos.shares * current;
    totalValue += posValue;
    const pnl = (current - pos.entry_price) * pos.shares;
    const pnlPct = ((current - pos.entry_price) / pos.entry_price * 100).toFixed(1);
    const weight = (posValue / capital * 100).toFixed(1);

    console.log(`${pos.ticker.padEnd(8)}${String(pos.shares).padStart(5)}  $${pos.entry_price.toFixed(2).padStart(8)} $${current.toFixed(2).padStart(8)}  ${(pnl >= 0 ? '+' : '') + '$' + pnl.toFixed(0).padStart(7)} (${(pnlPct + '%').padStart(6)})  ${(weight + '%').padStart(5)}  ${pos.entry_signal_score?.toFixed(1) || '-'}`);
  }

  const totalReturn = (totalValue - capital) / capital * 100;
  console.log('─'.repeat(70));
  console.log(`Portfolio: $${totalValue.toFixed(2)}  |  Cash: $${cash.toFixed(2)}  |  Return: ${totalReturn >= 0 ? '+' : ''}${totalReturn.toFixed(2)}%`);
}

// ============================================================
// CLI
// ============================================================
const args = process.argv.slice(2);

if (args.includes('--score')) {
  console.log('Scoring all eligible tickers...\n');
  const scores = scoreAll();
  console.log(`Scored ${scores.length} tickers\n`);
  console.log('Rank  Ticker  Filing  Query  Transcript  Total');
  console.log('─'.repeat(55));
  scores.slice(0, 30).forEach(s => {
    console.log(`${String(s.rank).padStart(4)}  ${s.ticker.padEnd(8)}${s.filing_score.toFixed(1).padStart(6)}  ${s.query_score.toFixed(1).padStart(5)}  ${s.transcript_score.toFixed(1).padStart(10)}  ${s.total_score.toFixed(1).padStart(5)}`);
  });

} else if (args.includes('--backtest')) {
  backtest();

} else if (args.includes('--allocate')) {
  console.log('Scoring and allocating...\n');
  const scores = scoreAll();
  const result = allocatePortfolio(scores);
  console.log(`Allocated ${result.positions.length} positions`);
  console.log(`Invested: $${result.allocated.toFixed(2)}`);
  console.log(`Cash: $${result.cash.toFixed(2)}\n`);

  // Save to DB
  db.prepare("DELETE FROM portfolio_positions WHERE status = 'open'").run();
  db.prepare("UPDATE portfolio_config SET value = ? WHERE key = 'cash'").run(String(result.cash.toFixed(2)));

  const insert = db.prepare(`
    INSERT INTO portfolio_positions (ticker, shares, entry_price, entry_date, entry_signal_score, status)
    VALUES (?, ?, ?, ?, ?, 'open')
  `);

  for (const pos of result.positions) {
    insert.run(pos.ticker, pos.shares, pos.entry_price, pos.entry_date, pos.signal_score);
    console.log(`  ${pos.ticker.padEnd(6)} ${pos.shares} shares @ $${pos.entry_price.toFixed(2)} ($${pos.cost.toFixed(0)}) score: ${pos.signal_score.toFixed(1)}`);
  }

} else if (args.includes('--status')) {
  showStatus();

} else if (args.includes('--history')) {
  const snaps = db.prepare("SELECT * FROM portfolio_snapshots ORDER BY snapshot_date").all();
  if (snaps.length === 0) {
    console.log('No history. Run --backtest first.');
  } else {
    const capital = parseFloat(getConfig('initial_capital') || '100000');
    console.log('\n=== PORTFOLIO HISTORY ===\n');
    console.log('Date         Value       Return    Benchmark');
    console.log('─'.repeat(50));
    for (const s of snaps) {
      const ret = ((s.total_value - capital) / capital * 100).toFixed(2);
      const bench = s.benchmark_value ? ((s.benchmark_value - capital) / capital * 100).toFixed(2) + '%' : 'N/A';
      console.log(`${s.snapshot_date}  $${s.total_value.toFixed(0).padStart(9)}  ${(ret + '%').padStart(8)}  ${bench}`);
    }
  }

} else if (args.includes('--rebalance')) {
  // Check for rebalance triggers: positions that dropped out of top 20, or new entries
  console.log('Checking rebalance triggers...\n');
  const scores = scoreAll();
  const positions = db.prepare("SELECT * FROM portfolio_positions WHERE status = 'open'").all();
  const top20 = new Set(scores.slice(0, 20).map(s => s.ticker));
  const currentTickers = new Set(positions.map(p => p.ticker));
  const scoreMap = {};
  scores.forEach(s => { scoreMap[s.ticker] = s; });

  // Positions that fell out of top 20
  const exits = positions.filter(p => !top20.has(p.ticker));
  // New entries in top 20 that we don't hold
  const entries = scores.slice(0, 20).filter(s => !currentTickers.has(s.ticker));

  if (exits.length === 0 && entries.length === 0) {
    console.log('No rebalance needed. All positions still in top 20.');
  } else {
    console.log('=== REBALANCE SIGNALS ===\n');

    if (exits.length > 0) {
      console.log('EXITS (fell out of top 20):');
      for (const p of exits) {
        const rank = scoreMap[p.ticker]?.rank || '?';
        const score = scoreMap[p.ticker]?.total_score?.toFixed(1) || '?';
        const q = db.prepare("SELECT close FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1").get(p.ticker);
        const pnl = q ? ((q.close - p.entry_price) / p.entry_price * 100).toFixed(1) : '?';
        console.log(`  ${p.ticker.padEnd(8)} rank #${String(rank).padEnd(4)} score: ${score.padStart(5)}  entry: $${p.entry_price.toFixed(2)}  P&L: ${pnl}%`);
      }
    }

    if (entries.length > 0) {
      console.log('\nENTRIES (new in top 20):');
      for (const s of entries) {
        const q = db.prepare("SELECT close, quote_date FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1").get(s.ticker);
        console.log(`  ${s.ticker.padEnd(8)} rank #${String(s.rank).padEnd(4)} score: ${s.total_score.toFixed(1).padStart(5)}  price: $${q?.close?.toFixed(2) || '?'}`);
      }
    }

    // Generate tweet about rebalance
    if (exits.length > 0 || entries.length > 0) {
      const exitText = exits.map(p => '$' + p.ticker).join(', ');
      const entryText = entries.map(s => '$' + s.ticker).join(', ');
      let tweet = 'Origin Signal Index rebalance signal:\n\n';
      if (exits.length > 0) tweet += `Dropping: ${exitText} (fell below rank 20)\n`;
      if (entries.length > 0) tweet += `Adding: ${entryText} (entered top 20)\n`;
      tweet += '\nSignal scores shifted. Not advice \u2014 data.\n\norigin.rootz.global/portfolio';

      console.log('\n--- DRAFT TWEET ---');
      console.log(tweet);
      console.log('--- END TWEET ---');

      // Queue tweet if --execute flag is passed
      if (args.includes('--execute')) {
        // Actually execute the trades
        const today = new Date().toISOString().split('T')[0];

        for (const p of exits) {
          db.prepare("UPDATE portfolio_positions SET status = 'closed', exit_date = ?, exit_reason = 'rebalance_score_drop' WHERE id = ?")
            .run(today, p.id);
          console.log(`  Closed ${p.ticker}`);
        }

        // Allocate to new entries (equal weight from freed capital)
        if (entries.length > 0) {
          let freedCapital = 0;
          for (const p of exits) {
            const q = db.prepare("SELECT close FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1").get(p.ticker);
            freedCapital += p.shares * (q?.close || p.entry_price);
          }
          const perPosition = Math.floor(freedCapital / entries.length);

          const insertPos = db.prepare(`
            INSERT INTO portfolio_positions (ticker, shares, entry_price, entry_date, entry_signal_score, status)
            VALUES (?, ?, ?, ?, ?, 'open')
          `);

          for (const s of entries) {
            const q = db.prepare("SELECT close, quote_date FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1").get(s.ticker);
            if (!q || q.close <= 0) continue;
            const shares = Math.floor(perPosition / q.close);
            if (shares <= 0) continue;
            insertPos.run(s.ticker, shares, q.close, q.quote_date, s.total_score);
            console.log(`  Opened ${s.ticker}: ${shares} shares @ $${q.close.toFixed(2)}`);
          }
        }

        // Queue the tweet
        try {
          db.prepare("INSERT INTO social_posts (post_type, ticker, content, hashtags, link, status) VALUES (?, ?, ?, ?, ?, 'approved')")
            .run('rebalance', null, tweet, '#investing #AlternativeData #stocks', 'https://origin.rootz.global/portfolio');
          console.log('\nRebalance tweet queued (approved)');
        } catch {}

        console.log('\nRebalance executed. Next autoposter run will tweet it.');
      } else {
        console.log('\nDry run. To execute: node src/portfolio-engine.js --rebalance --execute');
      }
    }
  }

} else if (args.includes('--daily')) {
  // Daily cron: score + snapshot + rebalance check
  console.log('=== DAILY PORTFOLIO UPDATE ===\n');

  // Score
  const scores = scoreAll();
  console.log('');

  // Snapshot (reuse market-movers snapshot logic)
  const positions = db.prepare("SELECT * FROM portfolio_positions WHERE status = 'open'").all();
  const capital = parseFloat(getConfig('initial_capital') || '100000');
  let entryCost = 0;
  positions.forEach(p => { entryCost += p.shares * p.entry_price; });
  let totalVal = capital - entryCost;
  const today = new Date().toISOString().split('T')[0];

  for (const pos of positions) {
    const q = db.prepare("SELECT close FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1").get(pos.ticker);
    const price = q?.close || pos.entry_price;
    totalVal += pos.shares * price;
    db.prepare("UPDATE portfolio_positions SET current_price = ?, current_date = ? WHERE id = ?").run(price, today, pos.id);
  }

  // SPY benchmark
  let benchmarkValue = null;
  const inceptionDate = getConfig('inception_date');
  if (inceptionDate) {
    const spyI = db.prepare("SELECT close FROM stock_quotes WHERE ticker = 'SPY' AND quote_date >= ? ORDER BY quote_date ASC LIMIT 1").get(inceptionDate);
    const spyN = db.prepare("SELECT close FROM stock_quotes WHERE ticker = 'SPY' ORDER BY quote_date DESC LIMIT 1").get();
    if (spyI && spyN) benchmarkValue = capital * (spyN.close / spyI.close);
  }

  const existing = db.prepare("SELECT id FROM portfolio_snapshots WHERE snapshot_date = ?").get(today);
  if (existing) {
    db.prepare("UPDATE portfolio_snapshots SET total_value = ?, cash = ?, invested = ?, positions = ?, benchmark_value = ? WHERE snapshot_date = ?")
      .run(totalVal, capital - entryCost, totalVal - (capital - entryCost), positions.length, benchmarkValue, today);
  } else {
    db.prepare("INSERT INTO portfolio_snapshots (snapshot_date, total_value, cash, invested, positions, benchmark_value) VALUES (?, ?, ?, ?, ?, ?)")
      .run(today, totalVal, capital - entryCost, totalVal - (capital - entryCost), positions.length, benchmarkValue);
  }

  const ret = ((totalVal - capital) / capital * 100);
  console.log(`Snapshot: $${totalVal.toFixed(2)} (${ret >= 0 ? '+' : ''}${ret.toFixed(2)}%)`);
  if (benchmarkValue) {
    const benchRet = ((benchmarkValue - capital) / capital * 100);
    console.log(`SPY: ${benchRet >= 0 ? '+' : ''}${benchRet.toFixed(2)}%  Alpha: ${(ret - benchRet) >= 0 ? '+' : ''}${(ret - benchRet).toFixed(2)}%`);
  }

  // Rebalance check
  const top20 = new Set(scores.slice(0, 20).map(s => s.ticker));
  const exits = positions.filter(p => !top20.has(p.ticker));
  if (exits.length > 0) {
    console.log('\n⚠ REBALANCE TRIGGER: ' + exits.map(p => p.ticker).join(', ') + ' fell out of top 20');
    console.log('Run: node src/portfolio-engine.js --rebalance --execute');
  } else {
    console.log('\nNo rebalance needed.');
  }

} else {
  console.log(`
Origin Signal Index — Portfolio Engine

Usage:
  node src/portfolio-engine.js --score      Score all eligible tickers (filing signals + query volume + transcripts)
  node src/portfolio-engine.js --backtest   Backtest from March 9 2026 with $100K
  node src/portfolio-engine.js --allocate   Build portfolio from current top scores
  node src/portfolio-engine.js --status     Show current positions + P&L
  node src/portfolio-engine.js --history    Daily portfolio value history

Methodology:
  Signal Scoring (0-100 per ticker):
    40% Filing Signals  — ai_adoption, capex_increase, platform_shift weighted highest
    30% AI Query Volume — total volume + momentum + platform diversity
    30% Transcript Data — coverage depth + fact density + speaker diversity

  Portfolio Construction:
    Top 20 by composite score, signal-weighted position sizing
    Max 10% per position, long-only, no options, no leverage
    Rebalance on material signal score changes (not calendar)

  Disclaimer: This is a research demonstration, not investment advice.
  `);
}
