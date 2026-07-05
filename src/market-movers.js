/**
 * market-movers.js — News-driven tweet generator
 *
 * Monitors ALL companies (not just the top 20) for material events:
 *   1. Price moves: >=7% daily change (requires market cap > $100M)
 *   2. CEO changes: 8-K filings with Item 5.02 (leadership changes)
 *   3. Financing events: 8-K filings with Item 1.01 or shelf registrations (S-3)
 *
 * Generates factual, data-only tweets — no recommendations.
 * Posts are queued into social_posts table (same as origin-autoposter.js).
 *
 * Usage:
 *   node src/market-movers.js --scan              # Detect all events, queue tweets
 *   node src/market-movers.js --scan-price         # Price moves only
 *   node src/market-movers.js --scan-ceo           # CEO changes only
 *   node src/market-movers.js --scan-financing     # Financing events only
 *   node src/market-movers.js --review             # Show pending mover posts
 *   node src/market-movers.js --stats              # Event counts
 *   node src/market-movers.js --snapshot           # Save daily portfolio snapshot
 *
 * Cron: Run --scan daily after market close (e.g. 0 22 * * 1-5 UTC)
 *       Run --snapshot daily after quotes pulled (0 23 * * 1-5 UTC)
 */
import db from './db.js';
import { createHash } from 'crypto';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = join(__dirname, '..', '.env');
if (existsSync(envPath)) {
  readFileSync(envPath, 'utf-8').split('\n').forEach(line => {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim();
  });
}

// ============================================================
// Schema — Market event log
// ============================================================
db.exec(`
  CREATE TABLE IF NOT EXISTS market_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    event_type TEXT NOT NULL,
    event_date TEXT NOT NULL,
    detail TEXT,
    magnitude REAL,
    social_post_id INTEGER,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_market_events_ticker ON market_events(ticker);
  CREATE INDEX IF NOT EXISTS idx_market_events_date ON market_events(event_date);
  CREATE INDEX IF NOT EXISTS idx_market_events_type ON market_events(event_type);
`);

// ============================================================
// Twitter handles (shared with origin-autoposter.js)
// ============================================================
const TWITTER_HANDLES = {
  NVDA: '@nvidia', AAPL: '@Apple', MSFT: '@Microsoft', GOOGL: '@Google',
  AMZN: '@amazon', META: '@Meta', TSLA: '@Tesla', JPM: '@JPMorgan',
  V: '@Visa', MA: '@Mastercard', INTC: '@intel', AMD: '@AMD',
  WMT: '@Walmart', DIS: '@Disney', ORCL: '@Oracle', IBM: '@IBM',
  AXP: '@AmericanExpress', PFE: '@pfizer', UNH: '@UnitedHealthGrp',
  BA: '@Boeing', CAT: '@CaterpillarInc', DELL: '@Dell', NET: '@Cloudflare',
  ADBE: '@Adobe', CRM: '@salesforce', PYPL: '@PayPal', SBUX: '@Starbucks',
  MCD: '@McDonalds', UPS: '@UPS', F: '@Ford', GM: '@GM',
  COST: '@Costco', TGT: '@Target', GS: '@GoldmanSachs', MS: '@MorganStanley',
  C: '@Citi', BAC: '@BankofAmerica', UBER: '@Uber', ABNB: '@Airbnb',
  CRWD: '@CrowdStrike', PANW: '@PaloAltoNtwks', SNOW: '@SnowflakeDB',
  MSTR: '@MicroStrategy', COIN: '@coinaborase', PLTR: '@PalantirTech',
  LLY: '@LillyPad', SMCI: '@Supermicro_SMCI',
};

const DISCLAIMER_LINE = 'Data observation, not investment advice.';

// ============================================================
// 1. Price Move Detection (>=7% daily change, >$100M market cap)
// ============================================================
function scanPriceMoves() {
  console.log('Scanning for 7%+ daily price moves...');

  // Get the most recent quote date
  const latestDate = db.prepare(
    "SELECT MAX(quote_date) as d FROM stock_quotes"
  ).get()?.d;

  if (!latestDate) {
    console.log('  No quotes in database');
    return [];
  }

  // Find previous trading day
  const prevDate = db.prepare(
    "SELECT MAX(quote_date) as d FROM stock_quotes WHERE quote_date < ?"
  ).get(latestDate)?.d;

  if (!prevDate) {
    console.log('  No previous trading day found');
    return [];
  }

  console.log(`  Comparing ${prevDate} → ${latestDate}`);

  // Get all tickers with quotes on both days + market cap > $100M
  const movers = db.prepare(`
    SELECT
      q2.ticker,
      q1.close as prev_close,
      q2.close as curr_close,
      q2.volume,
      q2.quote_date,
      td.market_cap,
      c.name
    FROM stock_quotes q2
    JOIN stock_quotes q1 ON q1.ticker = q2.ticker AND q1.quote_date = ?
    LEFT JOIN ticker_details td ON UPPER(td.ticker) = UPPER(q2.ticker)
    LEFT JOIN companies c ON UPPER(c.ticker) = UPPER(q2.ticker)
    WHERE q2.quote_date = ?
      AND q1.close > 0
      AND ABS((q2.close - q1.close) / q1.close) >= 0.07
      AND (td.market_cap IS NULL OR td.market_cap > 100000000)
    ORDER BY ABS((q2.close - q1.close) / q1.close) DESC
  `).all(prevDate, latestDate);

  console.log(`  Found ${movers.length} stocks with 7%+ moves`);

  const posts = [];
  for (const m of movers) {
    const changePct = ((m.curr_close - m.prev_close) / m.prev_close * 100);
    const direction = changePct > 0 ? 'up' : 'down';
    const arrow = changePct > 0 ? '\u25b2' : '\u25bc';
    const handle = TWITTER_HANDLES[m.ticker] || '$' + m.ticker;
    const mcap = m.market_cap ? ' \u00b7 ' + (m.market_cap > 1e9 ? '$' + (m.market_cap / 1e9).toFixed(0) + 'B' : '$' + (m.market_cap / 1e6).toFixed(0) + 'M') : '';
    const vol = m.volume ? (m.volume / 1e6).toFixed(1) + 'M shares' : '';

    // Check if we have filing signals for context
    let signalLine = '';
    try {
      const company = db.prepare("SELECT cik FROM companies WHERE UPPER(ticker) = ?").get(m.ticker);
      if (company) {
        const signals = db.prepare(`
          SELECT signal_type, MAX(match_count) as match_count FROM filing_signals
          WHERE cik = ? AND signal_type NOT IN ('risk_factor', 'risk_concentration')
          GROUP BY signal_type ORDER BY match_count DESC LIMIT 2
        `).all(company.cik);
        if (signals.length > 0) {
          signalLine = '\nFiling signals: ' + signals.map(s => s.signal_type.replace(/_/g, ' ') + ' (' + s.match_count + '\u00d7)').join(', ');
        }
      }
    } catch {}

    // Check if already posted this event
    const existing = db.prepare(
      "SELECT id FROM market_events WHERE ticker = ? AND event_type = 'price_move' AND event_date = ?"
    ).get(m.ticker, m.quote_date);
    if (existing) continue;

    const content = `${arrow} ${handle}${mcap} ${direction} ${Math.abs(changePct).toFixed(1)}% today

$${m.prev_close.toFixed(2)} \u2192 $${m.curr_close.toFixed(2)}${vol ? ' \u00b7 ' + vol : ''}${signalLine}

${DISCLAIMER_LINE}

origin.rootz.global/coverage/${m.ticker}`;

    posts.push({
      ticker: m.ticker,
      type: 'price_move',
      date: m.quote_date,
      magnitude: changePct,
      content,
      detail: `${changePct.toFixed(1)}% (${m.prev_close} → ${m.curr_close})`,
    });
  }

  return posts;
}

// ============================================================
// 2. CEO Change Detection (8-K Item 5.02)
// ============================================================
function scanCeoChanges() {
  console.log('Scanning for CEO/leadership changes (8-K Item 5.02)...');

  // Look for recent 8-K filings that mention leadership changes
  // Item 5.02 = "Departure of Directors or Certain Officers; Election of Directors; Appointment of Certain Officers"
  const recentDate = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];

  let ceoFilings = [];
  try {
    ceoFilings = db.prepare(`
      SELECT f.ticker, f.cik, f.filed_date, f.accession, f.extracted_text,
        c.name, td.market_cap
      FROM filings f
      JOIN companies c ON c.cik = f.cik
      LEFT JOIN ticker_details td ON UPPER(td.ticker) = UPPER(f.ticker)
      WHERE f.form_type = '8-K'
        AND f.filed_date >= ?
        AND (td.market_cap IS NULL OR td.market_cap > 100000000)
        AND (
          f.extracted_text LIKE '%Item 5.02%'
          OR f.extracted_text LIKE '%Chief Executive Officer%'
          OR f.extracted_text LIKE '%principal executive officer%'
          OR f.extracted_text LIKE '%appointed as%CEO%'
          OR f.extracted_text LIKE '%resignation%Chief Executive%'
          OR f.extracted_text LIKE '%departure%Chief Executive%'
        )
      ORDER BY f.filed_date DESC
      LIMIT 20
    `).all(recentDate);
  } catch {}

  console.log(`  Found ${ceoFilings.length} potential CEO-related 8-K filings`);

  const posts = [];
  for (const f of ceoFilings) {
    // Check if already processed
    const existing = db.prepare(
      "SELECT id FROM market_events WHERE ticker = ? AND event_type = 'ceo_change' AND event_date = ?"
    ).get(f.ticker, f.filed_date);
    if (existing) continue;

    const handle = TWITTER_HANDLES[f.ticker] || '$' + f.ticker;
    const mcap = f.market_cap ? (f.market_cap > 1e9 ? '$' + (f.market_cap / 1e9).toFixed(0) + 'B' : '$' + (f.market_cap / 1e6).toFixed(0) + 'M') : '';

    // Try to extract the name from the filing text
    let personInfo = '';
    if (f.extracted_text) {
      const text = f.extracted_text.substring(0, 3000);
      // Look for patterns like "appointed John Smith as CEO" or "resignation of Jane Doe"
      const appointMatch = text.match(/(?:appointed|named|elected)\s+([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:as\s+)?(?:Chief Executive|CEO|President)/i);
      const departMatch = text.match(/(?:resignation|departure|termination)\s+of\s+([A-Z][a-z]+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);

      if (appointMatch) personInfo = `New CEO: ${appointMatch[1]}. `;
      else if (departMatch) personInfo = `CEO departure: ${departMatch[1]}. `;
    }

    const content = `${handle}${mcap ? ' \u00b7 ' + mcap : ''} \u2014 Leadership change filed (8-K Item 5.02)

${personInfo}Filed ${f.filed_date} with the SEC.

Leadership transitions are material events. Origin tracks every 8-K filing for ${f.name || f.ticker}.

${DISCLAIMER_LINE}

origin.rootz.global/coverage/${f.ticker}`;

    posts.push({
      ticker: f.ticker,
      type: 'ceo_change',
      date: f.filed_date,
      magnitude: null,
      content,
      detail: personInfo || 'Leadership change (Item 5.02)',
    });
  }

  return posts;
}

// ============================================================
// 3. Financing Event Detection (8-K Item 1.01, S-3 shelf)
// ============================================================
function scanFinancingEvents() {
  console.log('Scanning for financing events (offerings, shelf registrations)...');

  const recentDate = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];

  let financingFilings = [];
  try {
    financingFilings = db.prepare(`
      SELECT f.ticker, f.cik, f.filed_date, f.form_type, f.accession, f.extracted_text,
        c.name, td.market_cap
      FROM filings f
      JOIN companies c ON c.cik = f.cik
      LEFT JOIN ticker_details td ON UPPER(td.ticker) = UPPER(f.ticker)
      WHERE f.filed_date >= ?
        AND (td.market_cap IS NULL OR td.market_cap > 100000000)
        AND (
          (f.form_type = '8-K' AND (
            f.extracted_text LIKE '%Item 1.01%'
            OR f.extracted_text LIKE '%public offering%'
            OR f.extracted_text LIKE '%private placement%'
            OR f.extracted_text LIKE '%convertible notes%'
            OR f.extracted_text LIKE '%credit facility%'
            OR f.extracted_text LIKE '%credit agreement%'
          ))
          OR f.form_type = 'S-3'
          OR f.form_type = 'S-1'
          OR f.form_type LIKE 'SC 13D%'
        )
      ORDER BY f.filed_date DESC
      LIMIT 20
    `).all(recentDate);
  } catch {}

  console.log(`  Found ${financingFilings.length} potential financing filings`);

  const posts = [];
  for (const f of financingFilings) {
    const existing = db.prepare(
      "SELECT id FROM market_events WHERE ticker = ? AND event_type = 'financing' AND event_date = ?"
    ).get(f.ticker, f.filed_date);
    if (existing) continue;

    const handle = TWITTER_HANDLES[f.ticker] || '$' + f.ticker;
    const mcap = f.market_cap ? (f.market_cap > 1e9 ? '$' + (f.market_cap / 1e9).toFixed(0) + 'B' : '$' + (f.market_cap / 1e6).toFixed(0) + 'M') : '';

    // Try to extract the dollar amount
    let amountInfo = '';
    if (f.extracted_text) {
      const text = f.extracted_text.substring(0, 3000);
      const amountMatch = text.match(/\$\s*([\d,.]+)\s*(billion|million|B|M)/i);
      if (amountMatch) {
        const num = parseFloat(amountMatch[1].replace(/,/g, ''));
        const unit = amountMatch[2].toLowerCase().startsWith('b') ? 'B' : 'M';
        amountInfo = `$${num}${unit} `;
      }
    }

    let eventLabel = 'Financing event';
    if (f.form_type === 'S-3') eventLabel = 'Shelf registration (S-3)';
    else if (f.form_type === 'S-1') eventLabel = 'IPO/registration (S-1)';
    else if (f.form_type.startsWith('SC 13D')) eventLabel = 'Activist stake (SC 13D)';
    else if (f.extracted_text?.includes('public offering')) eventLabel = 'Public offering';
    else if (f.extracted_text?.includes('private placement')) eventLabel = 'Private placement';
    else if (f.extracted_text?.includes('convertible')) eventLabel = 'Convertible notes';
    else if (f.extracted_text?.includes('credit')) eventLabel = 'Credit facility';

    const content = `${handle}${mcap ? ' \u00b7 ' + mcap : ''} \u2014 ${amountInfo}${eventLabel}

Filed ${f.filed_date} (${f.form_type}) with SEC EDGAR.

Capital structure changes affect every shareholder. Origin tracks all filings for ${f.name || f.ticker}.

${DISCLAIMER_LINE}

origin.rootz.global/coverage/${f.ticker}`;

    posts.push({
      ticker: f.ticker,
      type: 'financing',
      date: f.filed_date,
      magnitude: null,
      content,
      detail: `${amountInfo}${eventLabel} (${f.form_type})`,
    });
  }

  return posts;
}

// ============================================================
// Queue posts to social_posts table
// ============================================================
function queuePosts(posts) {
  const insert = db.prepare(`
    INSERT INTO social_posts (post_type, ticker, content, hashtags, link, status)
    VALUES (?, ?, ?, ?, ?, 'pending')
  `);

  const insertEvent = db.prepare(`
    INSERT INTO market_events (ticker, event_type, event_date, detail, magnitude, social_post_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  let queued = 0;
  for (const p of posts) {
    // Dedup: check for same ticker + type in last 24h in social_posts
    const dup = db.prepare(`
      SELECT id FROM social_posts
      WHERE ticker = ? AND post_type = ? AND created_at > datetime('now', '-1 day')
    `).get(p.ticker, p.type);
    if (dup) continue;

    const result = insert.run(p.type, p.ticker, p.content, '#stocks #AlternativeData', `https://origin.rootz.global/coverage/${p.ticker}`);
    insertEvent.run(p.ticker, p.type, p.date, p.detail, p.magnitude, result.lastInsertRowid);
    queued++;
    console.log(`  Queued: ${p.ticker} — ${p.type} ${p.detail || ''}`);
  }

  return queued;
}

// ============================================================
// Daily Portfolio Snapshot
// ============================================================
function takeSnapshot() {
  const positions = db.prepare("SELECT * FROM portfolio_positions WHERE status = 'open'").all();
  if (positions.length === 0) {
    console.log('No open positions for snapshot.');
    return;
  }

  const capital = parseFloat(db.prepare("SELECT value FROM portfolio_config WHERE key = 'initial_capital'").get()?.value || '100000');

  // Compute cash from capital minus entry cost (don't trust config — backtest may not update it)
  let entryCost = 0;
  positions.forEach(p => { entryCost += p.shares * p.entry_price; });
  const cashVal = capital - entryCost;

  let invested = 0;
  const today = new Date().toISOString().split('T')[0];

  for (const pos of positions) {
    const q = db.prepare("SELECT close FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1")
      .get(pos.ticker);
    const price = q?.close || pos.entry_price;
    invested += pos.shares * price;

    // Update current price on position
    db.prepare("UPDATE portfolio_positions SET current_price = ?, current_date = ? WHERE id = ?")
      .run(price, today, pos.id);
  }

  const totalValue = cashVal + invested;

  // SPY benchmark
  let benchmarkValue = null;
  const inceptionDate = db.prepare("SELECT value FROM portfolio_config WHERE key = 'inception_date'").get()?.value;
  if (inceptionDate) {
    const spyInception = db.prepare("SELECT close FROM stock_quotes WHERE ticker = 'SPY' AND quote_date >= ? ORDER BY quote_date ASC LIMIT 1")
      .get(inceptionDate);
    const spyNow = db.prepare("SELECT close FROM stock_quotes WHERE ticker = 'SPY' ORDER BY quote_date DESC LIMIT 1").get();
    if (spyInception && spyNow) {
      benchmarkValue = capital * (spyNow.close / spyInception.close);
    }
  }

  // Don't duplicate today's snapshot
  const existing = db.prepare("SELECT id FROM portfolio_snapshots WHERE snapshot_date = ?").get(today);
  if (existing) {
    db.prepare("UPDATE portfolio_snapshots SET total_value = ?, cash = ?, invested = ?, positions = ?, benchmark_value = ? WHERE snapshot_date = ?")
      .run(totalValue, cashVal, invested, positions.length, benchmarkValue, today);
    console.log(`Updated snapshot for ${today}: $${totalValue.toFixed(2)}`);
  } else {
    db.prepare(`
      INSERT INTO portfolio_snapshots (snapshot_date, total_value, cash, invested, positions, benchmark_value)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(today, totalValue, cashVal, invested, positions.length, benchmarkValue);
    console.log(`Saved snapshot for ${today}: $${totalValue.toFixed(2)}`);
  }

  const ret = (totalValue - capital) / capital * 100;
  console.log(`  Return: ${ret >= 0 ? '+' : ''}${ret.toFixed(2)}%`);
  if (benchmarkValue) {
    const benchRet = (benchmarkValue - capital) / capital * 100;
    console.log(`  SPY:    ${benchRet >= 0 ? '+' : ''}${benchRet.toFixed(2)}%`);
    console.log(`  Alpha:  ${(ret - benchRet) >= 0 ? '+' : ''}${(ret - benchRet).toFixed(2)}%`);
  }
}

// ============================================================
// CLI
// ============================================================
const args = process.argv.slice(2);

if (args.includes('--scan') || args.includes('--scan-price') || args.includes('--scan-ceo') || args.includes('--scan-financing')) {
  const allPosts = [];

  if (args.includes('--scan') || args.includes('--scan-price')) {
    allPosts.push(...scanPriceMoves());
  }
  if (args.includes('--scan') || args.includes('--scan-ceo')) {
    allPosts.push(...scanCeoChanges());
  }
  if (args.includes('--scan') || args.includes('--scan-financing')) {
    allPosts.push(...scanFinancingEvents());
  }

  console.log(`\nTotal events detected: ${allPosts.length}`);

  if (allPosts.length > 0) {
    const queued = queuePosts(allPosts);
    console.log(`Queued ${queued} new posts`);
    console.log('\nReview: node src/market-movers.js --review');
    console.log('Approve: node src/origin-autoposter.js --approve-all');
  }

} else if (args.includes('--review')) {
  const pending = db.prepare(
    "SELECT * FROM social_posts WHERE post_type IN ('price_move','ceo_change','financing') AND status = 'pending' ORDER BY id DESC"
  ).all();

  console.log(`\n=== MARKET MOVER POSTS (${pending.length} pending) ===\n`);
  for (const p of pending) {
    console.log(`--- #${p.id} [${p.post_type}] ${p.ticker || 'general'} ---`);
    console.log(p.content);
    console.log(`  Chars: ${p.content.length}`);
    console.log('');
  }

} else if (args.includes('--stats')) {
  console.log('\n=== MARKET EVENTS ===\n');
  const stats = db.prepare(`
    SELECT event_type, COUNT(*) as total,
      COUNT(CASE WHEN event_date >= date('now', '-7 days') THEN 1 END) as last_7d,
      COUNT(CASE WHEN event_date >= date('now', '-1 day') THEN 1 END) as today
    FROM market_events GROUP BY event_type
  `).all();

  console.log('Type            Total  7-day  Today');
  console.log('\u2500'.repeat(45));
  for (const s of stats) {
    console.log(`${s.event_type.padEnd(16)}${String(s.total).padStart(5)}  ${String(s.last_7d).padStart(5)}  ${String(s.today).padStart(5)}`);
  }

  // Top movers
  const topMovers = db.prepare(`
    SELECT ticker, event_type, magnitude, event_date, detail
    FROM market_events
    WHERE event_date >= date('now', '-7 days')
    ORDER BY ABS(magnitude) DESC
    LIMIT 10
  `).all();

  if (topMovers.length > 0) {
    console.log('\nTop movers (7 days):');
    for (const m of topMovers) {
      console.log(`  ${m.ticker} ${m.event_type} ${m.detail || ''} (${m.event_date})`);
    }
  }

} else if (args.includes('--snapshot')) {
  takeSnapshot();

} else {
  console.log(`
Market Movers — Event-driven tweet generator

Monitors all companies (>$100M market cap) for material events:
  - Price moves: 7%+ daily change
  - CEO changes: 8-K Item 5.02 filings
  - Financing: Offerings, shelf registrations, credit facilities

Usage:
  node src/market-movers.js --scan              Detect all events, queue tweets
  node src/market-movers.js --scan-price        Price moves only
  node src/market-movers.js --scan-ceo          CEO changes only
  node src/market-movers.js --scan-financing    Financing events only
  node src/market-movers.js --review            Show pending posts
  node src/market-movers.js --stats             Event counts
  node src/market-movers.js --snapshot          Save daily portfolio snapshot

Cron setup:
  0 22 * * 1-5  node src/market-movers.js --scan       # After market close
  0 23 * * 1-5  node src/market-movers.js --snapshot    # After quotes pulled

All posts are factual observations. No buy/sell recommendations.
  `);
}
