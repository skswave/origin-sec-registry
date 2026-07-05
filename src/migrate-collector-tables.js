// One-time migration: create data collector tables
// Run: node src/migrate-collector-tables.js

import Database from 'better-sqlite3';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const db = new Database(join(__dirname, '..', 'data', 'registry.db'));
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 10000');

const sqls = [
  `CREATE TABLE IF NOT EXISTS news_sentiment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL, cik TEXT, article_date TEXT NOT NULL,
    sentiment TEXT NOT NULL, sentiment_reasoning TEXT,
    article_title TEXT, article_url TEXT, publisher TEXT, author TEXT,
    tickers_mentioned TEXT,
    content_hash TEXT NOT NULL, origin_leaf TEXT NOT NULL,
    origin_parent TEXT, origin_timestamp TEXT NOT NULL, origin_signature TEXT,
    source_provider TEXT DEFAULT 'polygon', source_article_id TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ticker, source_article_id))`,
  `CREATE INDEX IF NOT EXISTS idx_newsent_ticker ON news_sentiment(ticker)`,
  `CREATE INDEX IF NOT EXISTS idx_newsent_date ON news_sentiment(article_date)`,
  `CREATE INDEX IF NOT EXISTS idx_newsent_sentiment ON news_sentiment(sentiment)`,

  `CREATE TABLE IF NOT EXISTS social_sentiment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL, cik TEXT, snapshot_date TEXT NOT NULL,
    source TEXT DEFAULT 'stocktwits',
    watcher_count INTEGER, message_count INTEGER,
    bullish_count INTEGER, bearish_count INTEGER, neutral_count INTEGER,
    bullish_pct REAL, sample_messages TEXT,
    content_hash TEXT NOT NULL, origin_leaf TEXT NOT NULL,
    origin_parent TEXT, origin_timestamp TEXT NOT NULL, origin_signature TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ticker, snapshot_date, source))`,
  `CREATE INDEX IF NOT EXISTS idx_social_ticker ON social_sentiment(ticker)`,
  `CREATE INDEX IF NOT EXISTS idx_social_date ON social_sentiment(snapshot_date)`,

  `CREATE TABLE IF NOT EXISTS company_financials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL, cik TEXT,
    fiscal_period TEXT, fiscal_year INTEGER, start_date TEXT, end_date TEXT, timeframe TEXT,
    revenue REAL, revenue_unit TEXT DEFAULT 'USD',
    cost_of_revenue REAL, gross_profit REAL, operating_income REAL, net_income REAL,
    eps_basic REAL, eps_diluted REAL, shares_basic REAL, shares_diluted REAL,
    source_provider TEXT DEFAULT 'polygon', source_filing_date TEXT,
    content_hash TEXT NOT NULL, origin_leaf TEXT NOT NULL,
    origin_parent TEXT, origin_timestamp TEXT NOT NULL, origin_signature TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ticker, fiscal_period, fiscal_year, timeframe))`,
  `CREATE INDEX IF NOT EXISTS idx_fin_ticker ON company_financials(ticker)`,
  `CREATE INDEX IF NOT EXISTS idx_fin_period ON company_financials(end_date)`,

  `CREATE TABLE IF NOT EXISTS collection_state (
    data_type TEXT PRIMARY KEY,
    last_offset INTEGER DEFAULT 0, last_run TEXT,
    last_count INTEGER DEFAULT 0, total_collected INTEGER DEFAULT 0, notes TEXT)`,
];

for (const sql of sqls) {
  try {
    db.exec(sql);
    console.log('OK:', sql.substring(0, 65).replace(/\n/g, ' ').trim());
  } catch (e) {
    console.log('ERR:', e.message.substring(0, 80));
  }
}

const created = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('news_sentiment','social_sentiment','company_financials','collection_state')").all();
console.log('\nTables created:', created.map(t => t.name).join(', '));
db.close();
