/**
 * Origin Data Collector — Multi-source data ingestion with provenance signing
 *
 * Pulls quotes (grouped daily), news sentiment (Polygon), social sentiment (StockTwits),
 * and financials (Polygon) — each signed with an Origin leaf linking back to SEC filings.
 *
 * "The signature is the product. Data without origin is just noise."
 *
 * Usage:
 *   node src/data-collector.js                    # Run full daily cycle
 *   node src/data-collector.js --quotes           # Grouped daily quotes only (1 API call)
 *   node src/data-collector.js --news 500         # News sentiment for next 500 tickers
 *   node src/data-collector.js --news AAPL NVDA   # News for specific tickers
 *   node src/data-collector.js --social 100       # StockTwits for top 100
 *   node src/data-collector.js --financials 200   # Polygon financials for next 200
 *   node src/data-collector.js --status           # Coverage report
 *
 * Cron schedule (recommended):
 *   06:00 UTC  node src/data-collector.js --quotes           (1 call, all tickers)
 *   06:05 UTC  node src/data-collector.js --news 770         (770 calls, daily rotation)
 *   12:00 UTC  node src/data-collector.js --social 100       (100 calls, weekly rotation)
 *   14:00 UTC  node src/data-collector.js --financials 180   (180 calls, monthly rotation)
 */

import Database from 'better-sqlite3';
import { createHash, createHmac } from 'crypto';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import 'dotenv/config';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, '..', 'data', 'registry.db');

// Own connection with generous busy timeout for concurrent access with server
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 10000');

const POLYGON_KEY = process.env.MASSIVE_API_KEY;
const SIGNING_KEY = process.env.ORIGIN_SIGNING_KEY || process.env.JWT_SECRET || null;

if (!POLYGON_KEY) {
  console.error('No MASSIVE_API_KEY in .env');
  process.exit(1);
}

const RATE_DELAY = 12500; // 12.5s = ~4.8 req/min (safe under 5/min limit)

// ─── Schema: create tables if not exist ──────────────────────────────
// Wrapped in try/catch — if server holds the write lock, tables likely already exist

try {
db.exec(`
  -------------------------------------------------
  -- News Sentiment — per-ticker, per-article, signed
  -- Source: Polygon /v2/reference/news (Benzinga partnership)
  -- "The sentiment is a fact. The reasoning is the evidence."
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS news_sentiment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    article_date TEXT NOT NULL,            -- published_utc from Polygon
    -- Sentiment
    sentiment TEXT NOT NULL,               -- positive, neutral, negative
    sentiment_reasoning TEXT,              -- Polygon's per-ticker reasoning
    -- Article metadata
    article_title TEXT,
    article_url TEXT,
    publisher TEXT,
    author TEXT,
    -- Aggregation helpers
    tickers_mentioned TEXT,               -- JSON array of all tickers in the article
    -- Origin chain
    content_hash TEXT NOT NULL,
    origin_leaf TEXT NOT NULL,
    origin_parent TEXT,
    origin_timestamp TEXT NOT NULL,
    origin_signature TEXT,                -- HMAC if ORIGIN_SIGNING_KEY set
    -- Source provenance
    source_provider TEXT DEFAULT 'polygon',
    source_article_id TEXT,               -- Polygon's article ID
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ticker, source_article_id)
  );

  CREATE INDEX IF NOT EXISTS idx_newsent_ticker ON news_sentiment(ticker);
  CREATE INDEX IF NOT EXISTS idx_newsent_date ON news_sentiment(article_date);
  CREATE INDEX IF NOT EXISTS idx_newsent_sentiment ON news_sentiment(sentiment);

  -------------------------------------------------
  -- Social Sentiment — per-ticker, daily snapshot, signed
  -- Source: StockTwits API
  -- "Social signal is noisy. Origin makes it attributable."
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS social_sentiment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    snapshot_date TEXT NOT NULL,           -- date of collection
    -- Metrics
    source TEXT DEFAULT 'stocktwits',
    watcher_count INTEGER,                -- total watchers on StockTwits
    message_count INTEGER,                -- messages in sample
    bullish_count INTEGER,
    bearish_count INTEGER,
    neutral_count INTEGER,                -- no sentiment tag
    bullish_pct REAL,                     -- bullish / (bullish + bearish) * 100
    -- Sample messages (for audit, not redistribution)
    sample_messages TEXT,                 -- JSON array of top 3 messages (text + sentiment)
    -- Origin chain
    content_hash TEXT NOT NULL,
    origin_leaf TEXT NOT NULL,
    origin_parent TEXT,
    origin_timestamp TEXT NOT NULL,
    origin_signature TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ticker, snapshot_date, source)
  );

  CREATE INDEX IF NOT EXISTS idx_social_ticker ON social_sentiment(ticker);
  CREATE INDEX IF NOT EXISTS idx_social_date ON social_sentiment(snapshot_date);

  -------------------------------------------------
  -- Company Financials — structured income/balance data, signed
  -- Source: Polygon /vX/reference/financials
  -- "Revenue is a fact. The signature proves when we observed it."
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS company_financials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    -- Period
    fiscal_period TEXT,                   -- Q1, Q2, Q3, Q4, FY, TTM
    fiscal_year INTEGER,
    start_date TEXT,
    end_date TEXT,
    timeframe TEXT,                       -- quarterly, annual, ttm
    -- Income statement
    revenue REAL,
    revenue_unit TEXT DEFAULT 'USD',
    cost_of_revenue REAL,
    gross_profit REAL,
    operating_income REAL,
    net_income REAL,
    -- Per share
    eps_basic REAL,
    eps_diluted REAL,
    shares_basic REAL,
    shares_diluted REAL,
    -- Source
    source_provider TEXT DEFAULT 'polygon',
    source_filing_date TEXT,
    -- Origin chain
    content_hash TEXT NOT NULL,
    origin_leaf TEXT NOT NULL,
    origin_parent TEXT,
    origin_timestamp TEXT NOT NULL,
    origin_signature TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ticker, fiscal_period, fiscal_year, timeframe)
  );

  CREATE INDEX IF NOT EXISTS idx_fin_ticker ON company_financials(ticker);
  CREATE INDEX IF NOT EXISTS idx_fin_period ON company_financials(end_date);

  -------------------------------------------------
  -- Collection State — tracks rotation position for each data type
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS collection_state (
    data_type TEXT PRIMARY KEY,           -- quotes, news, social, financials
    last_offset INTEGER DEFAULT 0,        -- rotation position (A-Z index)
    last_run TEXT,                         -- datetime
    last_count INTEGER DEFAULT 0,         -- how many collected
    total_collected INTEGER DEFAULT 0,
    notes TEXT
  );
`);
} catch (e) {
  if (e.code === 'SQLITE_BUSY') {
    console.log('  Schema: DB locked (tables likely already exist from server) — continuing');
  } else {
    throw e;
  }
}

// ─── Origin Signing ──────────────────────────────────────────────────
// Every record gets: content_hash, origin_leaf, origin_parent, origin_timestamp
// The leaf links to the company's SEC filing chain
// The signature proves Origin published this observation

function hashContent(data) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

function createOriginLeaf(contentHash, parentHash) {
  const timestamp = new Date().toISOString();
  const leafHash = createHash('sha256')
    .update(contentHash)
    .update(parentHash || 'root')
    .update(timestamp)
    .digest('hex');

  let signature = null;
  if (SIGNING_KEY) {
    signature = createHmac('sha256', SIGNING_KEY)
      .update(leafHash)
      .update(timestamp)
      .digest('hex');
  }

  return { contentHash, leafHash, parentHash, timestamp, signature };
}

// Get SEC parent hash for a ticker — links collected data back to government filings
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

function getCik(ticker) {
  try {
    return db.prepare('SELECT cik FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase())?.cik || null;
  } catch (e) { return null; }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function polygonFetch(path) {
  const url = `https://api.polygon.io${path}${path.includes('?') ? '&' : '?'}apiKey=${POLYGON_KEY}`;
  const res = await fetch(url);
  if (res.status === 429) {
    console.log('  Rate limited — waiting 60s...');
    await sleep(60000);
    return polygonFetch(path);
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${(await res.text()).substring(0, 200)}`);
  }
  return res.json();
}

// ─── Collector 1: Grouped Daily Quotes ───────────────────────────────
// ONE API call → all 11,000+ tickers

async function collectGroupedQuotes(date) {
  if (!date) {
    // Default: previous trading day (yesterday, skip weekends)
    const d = new Date();
    d.setDate(d.getDate() - 1); // start with yesterday
    while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1);
    date = d.toISOString().split('T')[0];
  }

  console.log(`\nCollecting grouped daily quotes for ${date}...`);
  const data = await polygonFetch(`/v2/aggs/grouped/locale/us/market/stocks/${date}`);

  if (!data.results?.length) {
    console.log('  No results — market closed or weekend?');
    return { collected: 0, date };
  }

  console.log(`  Polygon returned ${data.results.length} tickers`);

  // Match against our company universe
  const insert = db.prepare(`
    INSERT OR IGNORE INTO stock_quotes
    (ticker, cik, quote_date, open, high, low, close, volume, vwap, trade_count,
     source_provider, source_status, source_request_id, source_timestamp,
     content_hash, origin_leaf, origin_parent, origin_timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'polygon-grouped', ?, ?, ?, ?, ?, ?, ?)
  `);

  const companyTickers = new Set(
    db.prepare('SELECT UPPER(ticker) as t FROM companies WHERE ticker IS NOT NULL').all().map(r => r.t)
  );

  let collected = 0, skipped = 0, existing = 0;

  const batch = db.transaction((results) => {
    for (const bar of results) {
      const ticker = bar.T;
      if (!companyTickers.has(ticker.toUpperCase())) { skipped++; continue; }

      const quoteDate = new Date(bar.t).toISOString().split('T')[0];

      // Skip if already have this date
      const exists = db.prepare('SELECT id FROM stock_quotes WHERE ticker = ? AND quote_date = ?').get(ticker, quoteDate);
      if (exists) { existing++; continue; }

      const cik = getCik(ticker);
      const parentHash = getSecParent(ticker);
      const quoteData = { ticker, date: quoteDate, o: bar.o, h: bar.h, l: bar.l, c: bar.c, v: bar.v, vw: bar.vw, n: bar.n };
      const origin = createOriginLeaf(hashContent(quoteData), parentHash);

      insert.run(
        ticker, cik, quoteDate,
        bar.o, bar.h, bar.l, bar.c, bar.v, bar.vw, bar.n,
        data.status, data.request_id, bar.t,
        origin.contentHash, origin.leafHash, origin.parentHash, origin.timestamp
      );
      collected++;
    }
  });

  batch(data.results);

  // Update collection state
  db.prepare(`INSERT OR REPLACE INTO collection_state (data_type, last_run, last_count, total_collected, notes)
    VALUES ('quotes', datetime('now'), ?, COALESCE((SELECT total_collected FROM collection_state WHERE data_type='quotes'), 0) + ?, ?)`)
    .run(collected, collected, `${date}: ${collected} new, ${existing} existing, ${skipped} non-company`);

  console.log(`  Collected: ${collected} new quotes, ${existing} already had, ${skipped} non-company tickers`);
  return { collected, existing, skipped, date };
}

// ─── Collector 2: News Sentiment ─────────────────────────────────────
// Pulls per-ticker news with AI-generated sentiment + reasoning from Polygon

async function collectNewsSentiment(tickers, limit = 5) {
  console.log(`\nCollecting news sentiment for ${tickers.length} tickers (${limit} articles each)...`);

  const insert = db.prepare(`
    INSERT OR IGNORE INTO news_sentiment
    (ticker, cik, article_date, sentiment, sentiment_reasoning,
     article_title, article_url, publisher, author, tickers_mentioned,
     content_hash, origin_leaf, origin_parent, origin_timestamp, origin_signature,
     source_provider, source_article_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'polygon', ?)
  `);

  let totalInserted = 0;

  for (let i = 0; i < tickers.length; i++) {
    const ticker = tickers[i];
    try {
      const data = await polygonFetch(`/v2/reference/news?ticker=${ticker}&limit=${limit}&order=desc`);
      const articles = data.results || [];

      const cik = getCik(ticker);
      const parentHash = getSecParent(ticker);
      let inserted = 0;

      for (const article of articles) {
        // Find the insight for THIS ticker
        const insight = (article.insights || []).find(ins => ins.ticker === ticker);
        if (!insight) continue;

        const sentimentData = {
          ticker,
          article_id: article.id,
          sentiment: insight.sentiment,
          reasoning: insight.sentiment_reasoning,
          title: article.title,
          published: article.published_utc,
        };

        const origin = createOriginLeaf(hashContent(sentimentData), parentHash);

        try {
          insert.run(
            ticker, cik,
            article.published_utc?.split('T')[0] || new Date().toISOString().split('T')[0],
            insight.sentiment,
            insight.sentiment_reasoning,
            article.title,
            article.article_url,
            article.publisher?.name,
            article.author,
            JSON.stringify(article.tickers || []),
            origin.contentHash, origin.leafHash, origin.parentHash, origin.timestamp, origin.signature,
            article.id
          );
          inserted++;
          totalInserted++;
        } catch (e) { /* unique constraint = already have it */ }
      }

      const pct = ((i + 1) / tickers.length * 100).toFixed(1);
      if (inserted > 0 || (i + 1) % 50 === 0) {
        console.log(`  [${pct}%] ${ticker}: ${inserted} new sentiment records (${articles.length} articles)`);
      }
    } catch (e) {
      console.log(`  ${ticker}: ERROR — ${e.message.substring(0, 80)}`);
    }

    if (i < tickers.length - 1) await sleep(RATE_DELAY);
  }

  // Update collection state
  db.prepare(`INSERT OR REPLACE INTO collection_state (data_type, last_run, last_count, total_collected, last_offset, notes)
    VALUES ('news', datetime('now'), ?, COALESCE((SELECT total_collected FROM collection_state WHERE data_type='news'), 0) + ?, ?, ?)`)
    .run(totalInserted, totalInserted, 0, `${tickers.length} tickers, ${totalInserted} records`);

  console.log(`  Total: ${totalInserted} new sentiment records from ${tickers.length} tickers`);
  return { collected: totalInserted, tickers: tickers.length };
}

// ─── Collector 3: Social Sentiment (StockTwits) ─────────────────────

async function collectSocialSentiment(tickers) {
  console.log(`\nCollecting StockTwits sentiment for ${tickers.length} tickers...`);
  const today = new Date().toISOString().split('T')[0];

  const insert = db.prepare(`
    INSERT OR REPLACE INTO social_sentiment
    (ticker, cik, snapshot_date, source, watcher_count, message_count,
     bullish_count, bearish_count, neutral_count, bullish_pct, sample_messages,
     content_hash, origin_leaf, origin_parent, origin_timestamp, origin_signature)
    VALUES (?, ?, ?, 'stocktwits', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let collected = 0;

  for (let i = 0; i < tickers.length; i++) {
    const ticker = tickers[i];
    try {
      const res = await fetch(`https://api.stocktwits.com/api/2/streams/symbol/${ticker}.json?limit=30`);
      if (!res.ok) { console.log(`  ${ticker}: StockTwits ${res.status}`); continue; }
      const data = await res.json();

      const messages = data.messages || [];
      let bullish = 0, bearish = 0, neutral = 0;
      const samples = [];

      for (const msg of messages) {
        const sent = msg.entities?.sentiment?.basic;
        if (sent === 'Bullish') bullish++;
        else if (sent === 'Bearish') bearish++;
        else neutral++;

        if (samples.length < 3 && msg.body) {
          samples.push({ text: msg.body.substring(0, 200), sentiment: sent || 'none' });
        }
      }

      const bullishPct = (bullish + bearish) > 0 ? (bullish / (bullish + bearish) * 100) : null;

      const cik = getCik(ticker);
      const parentHash = getSecParent(ticker);
      const socialData = {
        ticker, date: today, source: 'stocktwits',
        watchers: data.symbol?.watchlist_count,
        messages: messages.length, bullish, bearish, neutral,
      };
      const origin = createOriginLeaf(hashContent(socialData), parentHash);

      insert.run(
        ticker, cik, today,
        data.symbol?.watchlist_count || 0, messages.length,
        bullish, bearish, neutral, bullishPct,
        JSON.stringify(samples),
        origin.contentHash, origin.leafHash, origin.parentHash, origin.timestamp, origin.signature
      );
      collected++;

      if ((i + 1) % 20 === 0) {
        const pct = ((i + 1) / tickers.length * 100).toFixed(1);
        console.log(`  [${pct}%] ${ticker}: ${bullish}B/${bearish}b/${neutral}n, ${data.symbol?.watchlist_count || 0} watchers`);
      }
    } catch (e) {
      console.log(`  ${ticker}: ERROR — ${e.message.substring(0, 80)}`);
    }

    // StockTwits has its own rate limits — be conservative
    if (i < tickers.length - 1) await sleep(2000);
  }

  db.prepare(`INSERT OR REPLACE INTO collection_state (data_type, last_run, last_count, total_collected, notes)
    VALUES ('social', datetime('now'), ?, COALESCE((SELECT total_collected FROM collection_state WHERE data_type='social'), 0) + ?, ?)`)
    .run(collected, collected, `${tickers.length} tickers`);

  console.log(`  Total: ${collected} social snapshots`);
  return { collected, tickers: tickers.length };
}

// ─── Collector 4: Company Financials ─────────────────────────────────

async function collectFinancials(tickers) {
  console.log(`\nCollecting financials for ${tickers.length} tickers...`);

  const insert = db.prepare(`
    INSERT OR REPLACE INTO company_financials
    (ticker, cik, fiscal_period, fiscal_year, start_date, end_date, timeframe,
     revenue, revenue_unit, cost_of_revenue, gross_profit, operating_income, net_income,
     eps_basic, eps_diluted, shares_basic, shares_diluted,
     source_provider, source_filing_date,
     content_hash, origin_leaf, origin_parent, origin_timestamp, origin_signature)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'polygon', ?, ?, ?, ?, ?, ?)
  `);

  let collected = 0;

  for (let i = 0; i < tickers.length; i++) {
    const ticker = tickers[i];
    try {
      const data = await polygonFetch(`/vX/reference/financials?ticker=${ticker}&limit=4&sort=period_of_report_date&order=desc`);
      const results = data.results || [];

      const cik = getCik(ticker);
      const parentHash = getSecParent(ticker);

      for (const fin of results) {
        const inc = fin.financials?.income_statement || {};

        const finData = {
          ticker,
          period: fin.fiscal_period,
          year: fin.fiscal_year,
          end: fin.end_date,
          revenue: inc.revenues?.value,
          net_income: inc.net_income_loss?.value,
          eps_diluted: inc.diluted_earnings_per_share?.value,
        };
        const origin = createOriginLeaf(hashContent(finData), parentHash);

        try {
          insert.run(
            ticker, cik,
            fin.fiscal_period, fin.fiscal_year,
            fin.start_date, fin.end_date, fin.timeframe,
            inc.revenues?.value, inc.revenues?.unit || 'USD',
            inc.cost_of_revenue?.value,
            inc.gross_profit?.value,
            inc.operating_income_loss?.value,
            inc.net_income_loss?.value,
            inc.basic_earnings_per_share?.value,
            inc.diluted_earnings_per_share?.value,
            inc.basic_average_shares?.value,
            inc.diluted_average_shares?.value,
            fin.filing_date,
            origin.contentHash, origin.leafHash, origin.parentHash, origin.timestamp, origin.signature
          );
          collected++;
        } catch (e) { /* unique constraint */ }
      }

      if ((i + 1) % 25 === 0) {
        const pct = ((i + 1) / tickers.length * 100).toFixed(1);
        console.log(`  [${pct}%] ${ticker}: ${results.length} periods`);
      }
    } catch (e) {
      console.log(`  ${ticker}: ERROR — ${e.message.substring(0, 80)}`);
    }

    if (i < tickers.length - 1) await sleep(RATE_DELAY);
  }

  db.prepare(`INSERT OR REPLACE INTO collection_state (data_type, last_run, last_count, total_collected, notes)
    VALUES ('financials', datetime('now'), ?, COALESCE((SELECT total_collected FROM collection_state WHERE data_type='financials'), 0) + ?, ?)`)
    .run(collected, collected, `${tickers.length} tickers, ${collected} periods`);

  console.log(`  Total: ${collected} financial records from ${tickers.length} tickers`);
  return { collected, tickers: tickers.length };
}

// ─── Ticker Rotation ─────────────────────────────────────────────────
// Returns the next N tickers in alphabetical rotation

function getRotationBatch(dataType, batchSize) {
  const state = db.prepare('SELECT last_offset FROM collection_state WHERE data_type = ?').get(dataType);
  const offset = state?.last_offset || 0;

  const tickers = db.prepare(`
    SELECT ticker FROM companies
    WHERE summary IS NOT NULL AND summary != '' AND ticker IS NOT NULL
    ORDER BY ticker
    LIMIT ? OFFSET ?
  `).all(batchSize, offset).map(r => r.ticker);

  // If we got fewer than requested, wrap around
  if (tickers.length < batchSize) {
    const wrap = db.prepare(`
      SELECT ticker FROM companies
      WHERE summary IS NOT NULL AND summary != '' AND ticker IS NOT NULL
      ORDER BY ticker
      LIMIT ?
    `).all(batchSize - tickers.length).map(r => r.ticker);
    tickers.push(...wrap);
  }

  // Update offset
  const newOffset = (offset + batchSize) % (db.prepare("SELECT COUNT(*) as n FROM companies WHERE summary IS NOT NULL AND summary != '' AND ticker IS NOT NULL").get().n || 1);
  db.prepare('INSERT OR REPLACE INTO collection_state (data_type, last_offset) VALUES (?, ?)').run(dataType, newOffset);

  return tickers;
}

// ─── Status ──────────────────────────────────────────────────────────

function showStatus() {
  console.log('\nOrigin Data Collector — Coverage Report');
  console.log('═'.repeat(55));

  const tables = [
    { name: 'stock_quotes', label: 'Quotes', ticker_col: 'ticker' },
    { name: 'news_sentiment', label: 'News Sentiment', ticker_col: 'ticker' },
    { name: 'social_sentiment', label: 'Social Sentiment', ticker_col: 'ticker' },
    { name: 'company_financials', label: 'Financials', ticker_col: 'ticker' },
  ];

  for (const t of tables) {
    try {
      const total = db.prepare(`SELECT COUNT(*) as n FROM ${t.name}`).get().n;
      const tickers = db.prepare(`SELECT COUNT(DISTINCT ${t.ticker_col}) as n FROM ${t.name}`).get().n;
      const signed = db.prepare(`SELECT COUNT(*) as n FROM ${t.name} WHERE origin_leaf IS NOT NULL`).get().n;
      const latest = db.prepare(`SELECT MAX(created_at) as d FROM ${t.name}`).get().d;
      console.log(`\n  ${t.label}:`);
      console.log(`    Records: ${total} across ${tickers} tickers`);
      console.log(`    Signed:  ${signed} (${total > 0 ? (signed/total*100).toFixed(1) : 0}%)`);
      console.log(`    Latest:  ${latest || 'none'}`);
    } catch (e) {
      console.log(`\n  ${t.label}: table not yet created`);
    }
  }

  // Collection state
  console.log('\n  Collection Rotation:');
  try {
    const states = db.prepare('SELECT * FROM collection_state ORDER BY data_type').all();
    for (const s of states) {
      console.log(`    ${s.data_type}: last run ${s.last_run || 'never'}, offset ${s.last_offset || 0}, total ${s.total_collected || 0}`);
    }
  } catch (e) { /* table may not exist */ }

  const profiled = db.prepare("SELECT COUNT(*) as n FROM companies WHERE summary IS NOT NULL AND summary != '' AND ticker IS NOT NULL").get().n;
  console.log(`\n  Universe: ${profiled} profiled companies`);
  console.log(`  Signing key: ${SIGNING_KEY ? 'SET (HMAC-SHA256)' : 'NOT SET'}`);
  console.log('═'.repeat(55));
}

// ─── CLI ─────────────────────────────────────────────────────────────

const args = process.argv.slice(2);

if (args.includes('--status')) {
  showStatus();
  process.exit(0);
}

if (args.includes('--quotes')) {
  const date = args.find(a => /^\d{4}-\d{2}-\d{2}$/.test(a));
  await collectGroupedQuotes(date);
}

if (args.includes('--news')) {
  const idx = args.indexOf('--news');
  const next = args[idx + 1];
  let tickers;
  if (next && /^\d+$/.test(next)) {
    tickers = getRotationBatch('news', parseInt(next));
  } else {
    tickers = args.slice(idx + 1).filter(a => !a.startsWith('-')).map(t => t.toUpperCase());
    if (tickers.length === 0) tickers = getRotationBatch('news', 770);
  }
  await collectNewsSentiment(tickers);
}

if (args.includes('--social')) {
  const idx = args.indexOf('--social');
  const next = args[idx + 1];
  let tickers;
  if (next && /^\d+$/.test(next)) {
    tickers = getRotationBatch('social', parseInt(next));
  } else {
    tickers = args.slice(idx + 1).filter(a => !a.startsWith('-')).map(t => t.toUpperCase());
    if (tickers.length === 0) tickers = getRotationBatch('social', 100);
  }
  await collectSocialSentiment(tickers);
}

if (args.includes('--financials')) {
  const idx = args.indexOf('--financials');
  const next = args[idx + 1];
  let tickers;
  if (next && /^\d+$/.test(next)) {
    tickers = getRotationBatch('financials', parseInt(next));
  } else {
    tickers = args.slice(idx + 1).filter(a => !a.startsWith('-')).map(t => t.toUpperCase());
    if (tickers.length === 0) tickers = getRotationBatch('financials', 180);
  }
  await collectFinancials(tickers);
}

// Default: run full daily cycle
if (!args.some(a => ['--quotes', '--news', '--social', '--financials', '--status'].includes(a))) {
  console.log('Origin Data Collector — Full Daily Cycle');
  console.log('═'.repeat(55));
  console.log('Signing key:', SIGNING_KEY ? 'SET (every record signed)' : 'NOT SET');
  console.log('');

  // Phase 1: Grouped quotes (1 API call)
  const quoteResult = await collectGroupedQuotes();

  // Phase 2: News sentiment (rotating batch)
  const newsTickers = getRotationBatch('news', 770);
  const newsResult = await collectNewsSentiment(newsTickers);

  console.log('\n' + '═'.repeat(55));
  console.log('Daily cycle complete:');
  console.log(`  Quotes: ${quoteResult.collected} new`);
  console.log(`  News:   ${newsResult.collected} sentiment records`);
  console.log('═'.repeat(55));
}
