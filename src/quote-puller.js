/**
 * Stock Quote Puller — Fetches EOD data from Massive.com
 * Stores daily OHLCV snapshots with origin chain provenance.
 *
 * Usage:
 *   node src/quote-puller.js                  — Pull previous close for top 25
 *   node src/quote-puller.js AAPL NVDA TSLA   — Pull specific tickers
 *   node src/quote-puller.js --history AAPL 30 — Pull last 30 days for AAPL
 *   node src/quote-puller.js --details AAPL    — Pull ticker details
 *
 * Rate limit: 5 requests/minute on free tier (12 seconds between calls)
 */
import 'dotenv/config';
import { createHash } from 'crypto';
import db from './db.js';

const API_KEY = process.env.MASSIVE_API_KEY;
if (!API_KEY) {
  console.error('No MASSIVE_API_KEY in .env');
  process.exit(1);
}

const BASE = 'https://api.massive.com';
const RATE_DELAY = 13000; // 13 seconds between calls (5 req/min = 12s, add 1s buffer)

// Fortune 500 tickers — imported from fortune500-builder.js
// Deduplicated and sorted. ~275 unique tickers covering top US public companies.
const FORTUNE_500_TICKERS = [
  // Tier 1: Top 50 by revenue/market cap
  'WMT', 'AMZN', 'AAPL', 'UNH', 'BRK.B', 'CVS', 'MSFT', 'GOOGL', 'MCK',
  'CI', 'CAH', 'XOM', 'CVX', 'COST', 'JPM', 'F', 'GM', 'T', 'VZ',
  'META', 'GE', 'RTX', 'BA', 'HD', 'KR', 'WBA', 'LMT', 'DELL', 'INTC',
  'JNJ', 'UPS', 'MRK', 'PFE', 'ABBV', 'PG', 'PEP', 'KO', 'DIS', 'GS',
  'MS', 'C', 'BAC', 'WFC', 'AIG', 'MET', 'PRU', 'NVDA', 'AMD', 'AVGO',
  // Tier 2: 50-100
  'TGT', 'LOW', 'CRM', 'ORCL', 'IBM', 'QCOM', 'TXN', 'MU', 'AMAT', 'LRCX',
  'KLAC', 'MRVL', 'SNPS', 'CDNS', 'ADBE', 'NOW', 'INTU', 'PYPL', 'SQ', 'COIN',
  'TSLA', 'RIVN', 'HMC', 'TM', 'NKE', 'SBUX', 'MCD', 'CMG', 'YUM',
  'LLY', 'ABT', 'TMO', 'DHR', 'SYK', 'MDT', 'ISRG', 'BSX', 'ZTS', 'GILD',
  'AMGN', 'BIIB', 'REGN', 'VRTX', 'BMY', 'MRNA', 'CAT', 'DE', 'HON', 'MMM',
  // Tier 3: 100-200
  'GD', 'NOC', 'LHX', 'HII', 'PANW', 'CRWD', 'ZS', 'FTNT', 'NET', 'OKTA',
  'DDOG', 'SNOW', 'MDB', 'PLTR', 'UBER', 'LYFT', 'ABNB', 'BKNG', 'EXPE', 'MAR',
  'HLT', 'H', 'DAL', 'UAL', 'LUV', 'AAL', 'FDX', 'CSX', 'UNP', 'NSC',
  'WM', 'RSG', 'VRSK', 'MCO', 'SPGI', 'MSCI', 'ICE', 'CME', 'NDAQ', 'SCHW',
  'BLK', 'BX', 'KKR', 'APO', 'ARES', 'COP', 'EOG', 'SLB', 'HAL', 'OXY',
  // Tier 4: 200-300
  'NEE', 'DUK', 'SO', 'D', 'AEP', 'EXC', 'SRE', 'ED', 'XEL', 'WEC',
  'AMT', 'PLD', 'CCI', 'EQIX', 'SPG', 'O', 'PSA', 'DLR', 'WELL', 'AVB',
  'AEE', 'CMS', 'CNP', 'ES', 'FE', 'NI', 'PPL', 'AES', 'EIX',
  'ADP', 'PAYX', 'FIS', 'FISV', 'GPN', 'V', 'MA', 'AXP', 'COF', 'DFS',
  'SYF', 'ALLY', 'TFC', 'USB', 'PNC', 'MTB', 'KEY', 'CFG', 'HBAN', 'FITB',
  // Tier 5: 300-500
  'HPQ', 'HPE', 'CSCO', 'JNPR', 'ANET', 'MSI', 'GLW', 'TEL', 'APH', 'CDW',
  'WDC', 'STX', 'NTAP', 'PSTG', 'SMCI', 'ARM', 'ON', 'NXPI', 'ADI', 'MCHP',
  'SWKS', 'QRVO', 'MPWR', 'GFS', 'WOLF', 'ACLS', 'LSCC', 'ALGM', 'DIOD', 'AMBA',
  'CIEN', 'VIAV', 'LITE', 'II', 'COHR', 'KEYS', 'TER', 'ONTO', 'CRUS', 'SLAB',
  'GME', 'CHWY', 'ETSY', 'EBAY', 'W', 'RVTY', 'ILMN', 'A', 'WAT', 'PKI',
  // Saylor Index Protocol — MSTR + preferred stocks
  'MSTR', 'STRK', 'STRF', 'STRD', 'STRC',
  // Benchmark ETFs — required for portfolio engine
  'SPY', 'QQQ', 'IWM', 'DIA',
];

// Deduplicated ticker list (seed list — used to populate watched_tickers on first run)
const SEED_TICKERS = [...new Set(FORTUNE_500_TICKERS)];

// Legacy top 25 for quick runs
const TOP_TICKERS = [
  'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META', 'INTC', 'HPQ', 'HPE', 'IBM', 'AMD',
  'CRWD', 'PANW', 'ZS', 'COIN', 'PYPL', 'JPM', 'GS', 'TSLA', 'F', 'DELL',
  'NVDA', 'GME', 'PLTR', 'CRM', 'ORCL'
];

// ============================================================
// Watched Tickers — demand-driven quote universe
// Seeds Fortune 500 on first run. API requests add new tickers.
// Nightly cron pulls ALL watched tickers, not just the seed list.
// ============================================================
function seedWatchedTickers() {
  const count = db.prepare('SELECT COUNT(*) as n FROM watched_tickers').get().n;
  if (count === 0) {
    console.log(`Seeding watched_tickers with ${SEED_TICKERS.length} Fortune 500 tickers...`);
    const insert = db.prepare(`
      INSERT OR IGNORE INTO watched_tickers (ticker, source)
      VALUES (?, 'fortune500')
    `);
    const batch = db.transaction((tickers) => {
      for (const t of tickers) insert.run(t);
    });
    batch(SEED_TICKERS);
    console.log(`  Seeded ${SEED_TICKERS.length} tickers`);
  }
}

function getWatchedTickers() {
  seedWatchedTickers();
  return db.prepare('SELECT ticker FROM watched_tickers WHERE active = 1 ORDER BY request_count DESC, ticker').all().map(r => r.ticker);
}

function updateLastQuoteDate(ticker, quoteDate) {
  try {
    db.prepare('UPDATE watched_tickers SET last_quote_date = ? WHERE ticker = ?').run(quoteDate, ticker);
  } catch (e) { /* ignore */ }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function massiveFetch(path) {
  const url = `${BASE}${path}${path.includes('?') ? '&' : '?'}apiKey=${API_KEY}`;
  const res = await fetch(url);
  if (res.status === 429) {
    console.log('  Rate limited — waiting 60 seconds...');
    await sleep(60000);
    return massiveFetch(path);
  }
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`HTTP ${res.status}: ${body.substring(0, 200)}`);
  }
  return res.json();
}

// Origin chain functions (same pattern as server.js)
function hashContent(data) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

function createQuoteLeaf(quoteData, parentHash) {
  const timestamp = new Date().toISOString();
  const contentHash = hashContent(quoteData);
  const leafHash = createHash('sha256')
    .update(contentHash)
    .update(parentHash || 'root')
    .update(timestamp)
    .digest('hex');
  return { contentHash, leafHash, parentHash, timestamp };
}

// Get the SEC parent hash for a ticker (links quote to company's filing chain)
function getSecParent(ticker) {
  try {
    const filing = db.prepare(
      "SELECT accession FROM filings WHERE cik = (SELECT cik FROM companies WHERE UPPER(ticker) = ?) ORDER BY filed_date DESC LIMIT 1"
    ).get(ticker.toUpperCase());
    if (filing) {
      return createHash('sha256')
        .update(filing.accession)
        .update('sec.gov/edgar')
        .digest('hex');
    }
  } catch (e) { /* no SEC data yet */ }
  return null;
}

// ============================================================
// Pull previous close for one ticker
// ============================================================
async function pullPreviousClose(ticker) {
  const data = await massiveFetch(`/v2/aggs/ticker/${ticker}/prev`);
  if (!data.results?.length) {
    console.log(`  ${ticker}: no results`);
    return null;
  }

  const bar = data.results[0];
  const quoteDate = new Date(bar.t).toISOString().split('T')[0];

  // Check if we already have this
  const existing = db.prepare('SELECT id FROM stock_quotes WHERE ticker = ? AND quote_date = ?').get(ticker, quoteDate);
  if (existing) {
    console.log(`  ${ticker}: ${quoteDate} already captured`);
    return existing;
  }

  // Get CIK from our companies table
  const company = db.prepare('SELECT cik FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  const cik = company?.cik || null;

  // Build origin leaf — parent is the most recent SEC filing for this company
  const parentHash = getSecParent(ticker);
  const quoteData = { ticker, date: quoteDate, o: bar.o, h: bar.h, l: bar.l, c: bar.c, v: bar.v, vw: bar.vw, n: bar.n };
  const { contentHash, leafHash, timestamp } = createQuoteLeaf(quoteData, parentHash);

  db.prepare(`
    INSERT OR IGNORE INTO stock_quotes
    (ticker, cik, quote_date, open, high, low, close, volume, vwap, trade_count,
     source_provider, source_status, source_request_id, source_timestamp,
     content_hash, origin_leaf, origin_parent, origin_timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'massive.com', ?, ?, ?, ?, ?, ?, ?)
  `).run(
    ticker, cik, quoteDate,
    bar.o, bar.h, bar.l, bar.c, bar.v, bar.vw, bar.n,
    data.status, data.request_id, bar.t,
    contentHash, leafHash, parentHash, timestamp
  );

  updateLastQuoteDate(ticker, quoteDate);
  console.log(`  ${ticker}: ${quoteDate} — close $${bar.c}, vol ${(bar.v / 1e6).toFixed(1)}M, ${bar.n} trades`);
  return { ticker, quoteDate, close: bar.c };
}

// ============================================================
// Pull daily bars history for a ticker
// ============================================================
async function pullHistory(ticker, days = 30) {
  const to = new Date().toISOString().split('T')[0];
  const from = new Date(Date.now() - days * 86400000).toISOString().split('T')[0];

  console.log(`Pulling ${ticker} daily bars: ${from} to ${to}`);
  const data = await massiveFetch(`/v2/aggs/ticker/${ticker}/range/1/day/${from}/${to}`);

  if (!data.results?.length) {
    console.log(`  No results`);
    return 0;
  }

  const company = db.prepare('SELECT cik FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  const cik = company?.cik || null;
  const parentHash = getSecParent(ticker);

  let inserted = 0;
  let prevLeaf = parentHash;

  for (const bar of data.results) {
    const quoteDate = new Date(bar.t).toISOString().split('T')[0];
    const existing = db.prepare('SELECT id FROM stock_quotes WHERE ticker = ? AND quote_date = ?').get(ticker, quoteDate);
    if (existing) continue;

    // Chain quotes: each quote's parent is the previous quote's leaf (or SEC filing for first)
    const quoteData = { ticker, date: quoteDate, o: bar.o, h: bar.h, l: bar.l, c: bar.c, v: bar.v, vw: bar.vw, n: bar.n };
    const { contentHash, leafHash, timestamp } = createQuoteLeaf(quoteData, prevLeaf);

    db.prepare(`
      INSERT OR IGNORE INTO stock_quotes
      (ticker, cik, quote_date, open, high, low, close, volume, vwap, trade_count,
       source_provider, source_status, source_request_id, source_timestamp,
       content_hash, origin_leaf, origin_parent, origin_timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'massive.com', ?, ?, ?, ?, ?, ?, ?)
    `).run(
      ticker, cik, quoteDate,
      bar.o, bar.h, bar.l, bar.c, bar.v, bar.vw, bar.n,
      data.status, data.request_id, bar.t,
      contentHash, leafHash, prevLeaf, timestamp
    );

    prevLeaf = leafHash; // chain them
    inserted++;
  }

  console.log(`  ${inserted} new bars stored (${data.results.length} total in range)`);
  return inserted;
}

// ============================================================
// Pull ticker details (company reference data)
// ============================================================
async function pullTickerDetails(ticker) {
  const data = await massiveFetch(`/v3/reference/tickers/${ticker}`);
  const r = data.results;
  if (!r) {
    console.log(`  ${ticker}: no details`);
    return null;
  }

  db.prepare(`
    INSERT OR REPLACE INTO ticker_details
    (ticker, cik, name, market, primary_exchange, active, market_cap, total_employees,
     list_date, homepage_url, description, sic_code, composite_figi, shares_outstanding,
     logo_url, icon_url, address_json, source_request_id, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(
    r.ticker, r.cik, r.name, r.market, r.primary_exchange, r.active ? 1 : 0,
    r.market_cap, r.total_employees, r.list_date, r.homepage_url, r.description,
    r.sic_code, r.composite_figi, r.weighted_shares_outstanding || r.share_class_shares_outstanding,
    r.branding?.logo_url, r.branding?.icon_url,
    r.address ? JSON.stringify(r.address) : null,
    data.request_id
  );

  console.log(`  ${ticker}: ${r.name} — $${(r.market_cap / 1e9).toFixed(1)}B mkt cap, ${r.total_employees?.toLocaleString()} employees`);
  return r;
}

// ============================================================
// Main — parse CLI args and run
// ============================================================
const args = process.argv.slice(2);

if (args[0] === '--history') {
  // Pull historical bars: --history TICKER [DAYS]
  const ticker = args[1] || 'AAPL';
  const days = parseInt(args[2]) || 30;
  await pullHistory(ticker, days);

} else if (args[0] === '--details') {
  // Pull ticker details: --details [TICKER...] or --details --all
  const useAll = args.includes('--all');
  const tickers = useAll ? getWatchedTickers() : (args.slice(1).filter(a => !a.startsWith('-')).length ? args.slice(1).filter(a => !a.startsWith('-')) : TOP_TICKERS);
  console.log(`\nPulling ticker details for ${tickers.length} tickers\n`);
  let detailSuccess = 0;
  for (const ticker of tickers) {
    try {
      const r = await pullTickerDetails(ticker.toUpperCase());
      if (r) detailSuccess++;
    } catch (e) {
      console.log(`  ${ticker}: SKIP — ${e.message?.substring(0, 80)}`);
    }
    if (tickers.indexOf(ticker) < tickers.length - 1) {
      await sleep(RATE_DELAY);
    }
  }
  console.log(`\nDone: ${detailSuccess}/${tickers.length} ticker details captured\n`);

} else {
  // Default: pull previous close
  // no args = ALL watched tickers (Fortune 500 seed + any ticker ever requested via API)
  // --top25 = original 25 strategic companies (~5.5 min)
  // TICKER [TICKER2...] = specific tickers
  const useTop25 = args.includes('--top25');
  const specificTickers = args.filter(a => !a.startsWith('-'));
  const tickers = specificTickers.length ? specificTickers.map(t => t.toUpperCase())
    : useTop25 ? TOP_TICKERS
    : getWatchedTickers();
  console.log(`\nPulling previous close for ${tickers.length} tickers\n`);
  console.log(`Rate limit: 5 req/min — ${RATE_DELAY / 1000}s between calls`);
  console.log(`Estimated time: ${Math.ceil(tickers.length * RATE_DELAY / 60000)} minutes\n`);

  let success = 0;
  for (const ticker of tickers) {
    try {
      const result = await pullPreviousClose(ticker);
      if (result) success++;
    } catch (e) {
      console.log(`  ${ticker}: ERROR — ${e.message}`);
    }
    if (tickers.indexOf(ticker) < tickers.length - 1) {
      await sleep(RATE_DELAY);
    }
  }

  console.log(`\nDone: ${success}/${tickers.length} tickers captured\n`);

  // Show stats
  const stats = db.prepare('SELECT COUNT(*) as quotes, COUNT(DISTINCT ticker) as tickers, MIN(quote_date) as earliest, MAX(quote_date) as latest FROM stock_quotes').get();
  console.log(`Database: ${stats.quotes} quotes across ${stats.tickers} tickers (${stats.earliest} to ${stats.latest})`);
}
