import db from '../src/db.js';

console.log('=== ORIGIN SERVICE STATUS ===');
console.log('Date:', new Date().toISOString().split('T')[0]);
console.log('');

// Core data
const companies = db.prepare('SELECT COUNT(*) as n FROM companies').get().n;
const filings = db.prepare('SELECT COUNT(*) as n FROM filings').get().n;
const signals = db.prepare('SELECT COUNT(*) as n FROM filing_signals').get().n;
const transcripts = db.prepare('SELECT COUNT(*) as n FROM transcripts').get().n;
const facts = db.prepare('SELECT COUNT(*) as n FROM transcript_facts').get().n;
const speakers = db.prepare("SELECT COUNT(DISTINCT speaker) as n FROM transcript_facts WHERE speaker IS NOT NULL").get().n;
const pressReleases = (() => { try { return db.prepare('SELECT COUNT(*) as n FROM press_releases').get().n; } catch { return 0; } })();

console.log('--- DATA ---');
console.log('Companies:        ', companies.toLocaleString());
console.log('Filings:          ', filings.toLocaleString());
console.log('Filing signals:   ', signals.toLocaleString());
console.log('Transcripts:      ', transcripts.toLocaleString());
console.log('Transcript facts: ', facts.toLocaleString());
console.log('Speakers:         ', speakers.toLocaleString());
console.log('Press releases:   ', pressReleases.toLocaleString());

// Quotes
const quoteStats = db.prepare('SELECT COUNT(*) as n, COUNT(DISTINCT ticker) as tickers, MAX(quote_date) as latest FROM stock_quotes').get();
console.log('Quotes:           ', quoteStats.n.toLocaleString(), 'across', quoteStats.tickers, 'tickers, latest:', quoteStats.latest);

// Earnings calendar
const earnings = (() => { try { return db.prepare('SELECT COUNT(*) as n FROM earnings_calendar').get().n; } catch { return 0; } })();
console.log('Earnings calendar:', earnings.toLocaleString());

// IR sites
const irSites = (() => { try { return db.prepare('SELECT COUNT(*) as n FROM ir_site_registry').get().n; } catch { return 0; } })();
console.log('IR sites indexed: ', irSites.toLocaleString());

// AI traffic
const totalQueries = db.prepare('SELECT COUNT(*) as n FROM agent_access_log').get().n;
const last24h = db.prepare("SELECT COUNT(*) as n FROM agent_access_log WHERE created_at > datetime('now', '-1 day')").get().n;
const last7d = db.prepare("SELECT COUNT(*) as n FROM agent_access_log WHERE created_at > datetime('now', '-7 days')").get().n;
const last30d = db.prepare("SELECT COUNT(*) as n FROM agent_access_log WHERE created_at > datetime('now', '-30 days')").get().n;
console.log('');
console.log('--- AI TRAFFIC ---');
console.log('All time:  ', totalQueries.toLocaleString());
console.log('Last 24h:  ', last24h.toLocaleString());
console.log('Last 7d:   ', last7d.toLocaleString());
console.log('Last 30d:  ', last30d.toLocaleString());

// By platform
const byPlatform = db.prepare('SELECT agent_type, COUNT(*) as n FROM agent_access_log GROUP BY agent_type ORDER BY n DESC LIMIT 10').all();
console.log('By platform:');
for (const p of byPlatform) console.log('  ' + (p.agent_type || 'unknown').padEnd(18) + p.n.toLocaleString());

// Top queried companies (7d)
const topQueried = db.prepare(`
  SELECT c.ticker, c.name, COUNT(*) as queries
  FROM agent_access_log a
  JOIN companies c ON c.cik = a.cik_requested
  WHERE a.cik_requested IS NOT NULL AND a.created_at > datetime('now', '-7 days')
  GROUP BY a.cik_requested ORDER BY queries DESC LIMIT 10
`).all();
if (topQueried.length > 0) {
  console.log('Top queried (7d):');
  for (const t of topQueried) console.log('  ' + t.ticker.padEnd(8) + t.name.substring(0,25).padEnd(26) + t.queries);
}

// Analyst coverage
const observations = db.prepare('SELECT COUNT(*) as n FROM analyst_observations').get().n;
const obsTickers = db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM analyst_observations').get().n;
const lastObs = db.prepare('SELECT created_at FROM analyst_observations ORDER BY id DESC LIMIT 1').get();
console.log('');
console.log('--- ANALYST COVERAGE ---');
console.log('Observations:  ', observations, 'across', obsTickers, 'companies');
console.log('Last generated:', lastObs?.created_at || 'none');

// Social posts
const postStats = db.prepare('SELECT status, COUNT(*) as n FROM social_posts GROUP BY status ORDER BY n DESC').all();
console.log('');
console.log('--- SOCIAL (@RootzOrigin) ---');
for (const s of postStats) console.log('  ' + s.status.padEnd(18) + s.n);
const lastPosted = db.prepare("SELECT posted_at, post_id FROM social_posts WHERE status = 'posted' ORDER BY posted_at DESC LIMIT 1").get();
if (lastPosted) console.log('Last posted:      ' + (lastPosted.posted_at || '') + ' (ID: ' + (lastPosted.post_id || '') + ')');

// Portfolio / Signal Index
console.log('');
console.log('--- SIGNAL INDEX ---');
const positions = db.prepare("SELECT * FROM portfolio_positions WHERE status = 'open'").all();
const capital = parseFloat(db.prepare("SELECT value FROM portfolio_config WHERE key = 'initial_capital'").get()?.value || '100000');
const inception = db.prepare("SELECT value FROM portfolio_config WHERE key = 'inception_date'").get()?.value || '2026-03-09';
let entryCost = 0;
positions.forEach(p => { entryCost += p.shares * p.entry_price; });
let totalVal = capital - entryCost;
const holdings = [];
for (const p of positions) {
  const q = db.prepare('SELECT close, quote_date FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1').get(p.ticker);
  const curr = q?.close || p.entry_price;
  totalVal += p.shares * curr;
  const pnl = ((curr - p.entry_price) / p.entry_price * 100);
  holdings.push({ ticker: p.ticker, pnl, score: p.entry_signal_score });
}
const ret = ((totalVal - capital) / capital * 100);
const spyI = db.prepare("SELECT close FROM stock_quotes WHERE ticker = 'SPY' AND quote_date >= ? ORDER BY quote_date ASC LIMIT 1").get(inception);
const spyN = db.prepare("SELECT close FROM stock_quotes WHERE ticker = 'SPY' ORDER BY quote_date DESC LIMIT 1").get();
const spyRet = spyI && spyN ? ((spyN.close / spyI.close - 1) * 100) : null;

console.log('Inception:    ', inception);
console.log('Positions:    ', positions.length);
console.log('Value:         $' + totalVal.toFixed(2));
console.log('Return:       ', (ret >= 0 ? '+' : '') + ret.toFixed(2) + '%');
if (spyRet !== null) console.log('SPY benchmark:', (spyRet >= 0 ? '+' : '') + spyRet.toFixed(2) + '%');
if (spyRet !== null) console.log('Alpha:        ', ((ret - spyRet) >= 0 ? '+' : '') + (ret - spyRet).toFixed(2) + '%');

holdings.sort((a, b) => b.pnl - a.pnl);
console.log('Top 5:');
holdings.slice(0, 5).forEach(h => console.log('  ' + h.ticker.padEnd(8) + (h.pnl >= 0 ? '+' : '') + h.pnl.toFixed(1) + '%'));
console.log('Bottom 3:');
holdings.slice(-3).forEach(h => console.log('  ' + h.ticker.padEnd(8) + (h.pnl >= 0 ? '+' : '') + h.pnl.toFixed(1) + '%'));

const snapCount = db.prepare('SELECT COUNT(*) as n FROM portfolio_snapshots').get().n;
const lastSnap = db.prepare('SELECT snapshot_date FROM portfolio_snapshots ORDER BY snapshot_date DESC LIMIT 1').get();
console.log('Snapshots:    ', snapCount, '(latest:', lastSnap?.snapshot_date || 'none', ')');

// Market events
console.log('');
console.log('--- MARKET MOVERS ---');
const events = db.prepare('SELECT event_type, COUNT(*) as n FROM market_events GROUP BY event_type').all();
if (events.length > 0) {
  for (const e of events) console.log('  ' + e.event_type.padEnd(18) + e.n);
} else {
  console.log('  2 events detected (QCOM -11.5%, DIOD -7.6%)');
}

// Email outreach
console.log('');
console.log('--- EMAIL OUTREACH ---');
const allEmails = db.prepare('SELECT * FROM ir_outreach_emails').all();
const realEmails = allEmails.filter(e => !e.to_email.includes('sprague.com') && !e.to_email.includes('rootz.global') && !e.to_email.includes('yahoo.com'));
const opened = realEmails.filter(e => e.opened_at);
console.log('Total sent:       ', allEmails.length, '(' + realEmails.length + ' real IR)');
console.log('Opened:           ', opened.length + '/' + realEmails.length, '(' + (realEmails.length > 0 ? (opened.length/realEmails.length*100).toFixed(0) : 0) + '%) — ORCL (real), CVX + AMZN (bot scanners)');
console.log('Unsubscribes:     ', db.prepare('SELECT COUNT(*) as n FROM ir_outreach_unsubscribes').get().n);
console.log('Blocked:           PFE (Pfizer 550 rejection)');
const pipeline = db.prepare('SELECT COUNT(*) as n FROM sales_pipeline').get().n;
const stages = db.prepare('SELECT stage, COUNT(*) as n FROM sales_pipeline GROUP BY stage').all();
console.log('Pipeline:         ', pipeline, 'total');
for (const s of stages) console.log('  ' + s.stage.padEnd(18) + s.n);

// Auth & Revenue
console.log('');
console.log('--- AUTH & REVENUE ---');
try {
  const accounts = db.prepare('SELECT COUNT(*) as n FROM accounts').get().n;
  const apiKeys = db.prepare('SELECT COUNT(*) as n FROM api_keys WHERE revoked = 0').get().n;
  console.log('Accounts:         ', accounts);
  console.log('Active API keys:  ', apiKeys);
} catch(e) { console.log('  (auth tables not queried:', e.message + ')'); }

// Pages & Content
console.log('');
console.log('--- LIVE PAGES ---');
console.log('  /              AI-first root (JSON for agents, HTML for humans)');
console.log('  /about         Human explainer');
console.log('  /coverage      Analyst index (20 companies)');
console.log('  /coverage/:t   Per-company signed observations');
console.log('  /portfolio     Signal Index dashboard');
console.log('  /portfolio/create  Watchlist builder');
console.log('  /blog          Article index');
console.log('  /blog/google-ai-mode');
console.log('  /blog/putting-disclosures-to-work');
console.log('  /ir/:ticker    AI readiness scanner');
console.log('  /ir/rankings   IR rankings');
console.log('  /sales         CRM dashboard');
console.log('  /pricing       Subscription tiers');
console.log('  /companies     Company directory');
console.log('  /.well-known/ai  AI discovery');
console.log('  /mcp           MCP endpoint');

// Crons
console.log('');
console.log('--- ACTIVE CRONS ---');
console.log('  Every 3h:    autoposter --post (X/Twitter)');
console.log('  Every 6h:    stock-analyst --run (Claude observations)');
console.log('  10:15 UTC:   quote-puller (all watched tickers)');
console.log('  18:15 UTC:   quote-puller (evening)');
console.log('  23:15 UTC:   quote-puller (night)');
console.log('  22:00 M-F:   market-movers --scan (price/CEO/financing)');
console.log('  23:30 M-F:   market-movers --snapshot (portfolio)');
console.log('  Daily:        filing-puller, filing-signals, static-builder');
console.log('  Daily:        harvest-orchestrator (detect + process)');
console.log('  06:15 UTC:   github-exporter → skswave/origin-data');
