/**
 * Origin Harvest — Recipe Management
 *
 * "Learn once, repeat the pattern. Detect change, relearn."
 *
 * Each company gets a "recipe" — a remembered set of instructions for how to
 * scrape their IR site. Recipes are stored in ir_site_registry (single source
 * of truth) and learned from scrape results.
 *
 * Usage:
 *   node src/harvest-recipes.js --consolidate     # Merge all sources into DB
 *   node src/harvest-recipes.js --status           # Show recipe coverage
 *   node src/harvest-recipes.js --recipe NVDA      # Show recipe for a ticker
 */
import db from './db.js';
import { existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');

// ============================================================
// IR_SITES from ir-downloader.js (25 companies)
// ============================================================
const IR_SITES = {
  AAPL: { domain: 'investor.apple.com', ir: 'https://investor.apple.com/investor-relations/default.aspx', events: 'https://investor.apple.com/investor-relations/default.aspx#tabs_content--events' },
  MSFT: { domain: 'www.microsoft.com', ir: 'https://www.microsoft.com/en-us/Investor/events/default.aspx', events: 'https://www.microsoft.com/en-us/Investor/events/past-events.aspx' },
  GOOGL: { domain: 'abc.xyz', ir: 'https://abc.xyz/investor/' },
  AMZN: { domain: 'ir.aboutamazon.com', ir: 'https://ir.aboutamazon.com/quarterly-results/default.aspx' },
  META: { domain: 'investor.fb.com', ir: 'https://investor.fb.com/investor-events/default.aspx' },
  INTC: { domain: 'www.intc.com', ir: 'https://www.intc.com/financial-info/quarterly-results', events: 'https://www.intc.com/news-events/press-releases' },
  IBM: { domain: 'www.ibm.com', ir: 'https://www.ibm.com/investor/events/' },
  NVDA: { domain: 'investor.nvidia.com', ir: 'https://investor.nvidia.com/events-and-presentations/', events: 'https://investor.nvidia.com/financial-info/quarterly-results/' },
  TSLA: { domain: 'ir.tesla.com', ir: 'https://ir.tesla.com/' },
  AMD: { domain: 'ir.amd.com', ir: 'https://ir.amd.com/financial-information/financial-results', events: 'https://ir.amd.com/news-events/press-releases' },
  JPM: { domain: 'www.jpmorganchase.com', ir: 'https://www.jpmorganchase.com/ir/quarterly-earnings' },
  GS: { domain: 'www.goldmansachs.com', ir: 'https://www.goldmansachs.com/investor-relations/' },
  COIN: { domain: 'investor.coinbase.com', ir: 'https://investor.coinbase.com/news-events/news-releases' },
  DELL: { domain: 'investors.delltechnologies.com', ir: 'https://investors.delltechnologies.com/news-releases' },
  CRM: { domain: 'investor.salesforce.com', ir: 'https://investor.salesforce.com/press-releases' },
  ORCL: { domain: 'www.oracle.com', ir: 'https://www.oracle.com/investor/earnings/' },
  F: { domain: 'shareholder.ford.com', ir: 'https://shareholder.ford.com/Investors/news-and-events/default.aspx' },
  GM: { domain: 'investor.gm.com', ir: 'https://investor.gm.com/news-releases' },
  BA: { domain: 'investors.boeing.com', ir: 'https://investors.boeing.com/investors/news-events/press-releases' },
  KO: { domain: 'investors.coca-colacompany.com', ir: 'https://investors.coca-colacompany.com/news-events/press-releases' },
  PEP: { domain: 'www.pepsico.com', ir: 'https://www.pepsico.com/our-stories/press-release' },
  WMT: { domain: 'stock.walmart.com', ir: 'https://stock.walmart.com/news-events/default.aspx' },
  PYPL: { domain: 'investor.pypl.com', ir: 'https://investor.pypl.com/news-events/news-releases' },
  CRWD: { domain: 'ir.crowdstrike.com', ir: 'https://ir.crowdstrike.com/news-events/press-releases' },
  PANW: { domain: 'investors.paloaltonetworks.com', ir: 'https://investors.paloaltonetworks.com/news-events/press-releases' },
};

// ============================================================
// Get Recipe — Single source of truth from DB
// ============================================================
export function getRecipe(ticker) {
  const t = ticker.toUpperCase();
  const row = db.prepare('SELECT * FROM ir_site_registry WHERE ticker = ?').get(t);
  if (!row) return null;

  return {
    ticker: t,
    domain: row.ir_domain,
    landing_url: row.ir_landing_url,
    quarterly_url: row.ir_quarterly_url,
    press_url: row.ir_press_url,
    events_url: row.ir_events_url,
    // Recipe patterns
    transcript_link_pattern: row.transcript_link_pattern,
    pr_link_pattern: row.pr_link_pattern,
    file_naming_pattern: row.file_naming_pattern,
    // Scraping config
    scrape_method: row.scrape_method || 'puppeteer',
    requires_js: row.requires_js || 0,
    scrape_interval_days: row.scrape_interval_days || 7,
    next_scrape_date: row.next_scrape_date,
    // Platform
    ir_platform: row.ir_platform,
    // Capability flags
    has_transcript_pdfs: row.has_transcript_pdfs,
    has_press_releases: row.has_press_releases,
    has_webcasts: row.has_webcasts,
    // State
    difficulty: row.difficulty,
    transcript_count: row.transcript_count,
    last_scraped: row.last_scraped,
    last_scrape_status: row.last_scrape_status,
    consecutive_failures: row.consecutive_failures || 0,
    bot_blocked: row.bot_blocked || 0,
    content_hashes: row.content_hashes ? JSON.parse(row.content_hashes) : {},
    // For ir-downloader compatibility
    ir: row.ir_landing_url,
    events: row.ir_quarterly_url || row.ir_events_url,
  };
}

// ============================================================
// Get All Recipes — For batch operations
// ============================================================
export function getAllRecipes(filter = {}) {
  let sql = 'SELECT ticker FROM ir_site_registry WHERE 1=1';
  const params = [];

  if (filter.difficulty) {
    sql += ' AND difficulty = ?';
    params.push(filter.difficulty);
  }
  if (filter.needsScrape) {
    sql += ' AND (next_scrape_date IS NULL OR next_scrape_date <= date(?))';
    params.push(filter.needsScrape);
  }
  if (filter.hasTranscripts) {
    sql += ' AND transcript_count > 0';
  }
  if (filter.requiresJs !== undefined) {
    sql += ' AND requires_js = ?';
    params.push(filter.requiresJs ? 1 : 0);
  }

  sql += ' ORDER BY ticker';
  const rows = db.prepare(sql).all(...params);
  return rows.map(r => getRecipe(r.ticker));
}

// ============================================================
// Learn Recipe — Update DB with what worked after a scrape
// ============================================================
export function learnRecipe(ticker, scrapeResult) {
  const t = ticker.toUpperCase();
  const now = new Date().toISOString();

  const updates = {};

  // Learn from success/failure
  if (scrapeResult.success) {
    updates.consecutive_failures = 0;
    updates.last_scrape_status = scrapeResult.transcripts > 0 ? 'success' : (scrapeResult.prs > 0 ? 'partial' : 'no_content');
    updates.bot_blocked = 0;
  } else {
    const existing = db.prepare('SELECT consecutive_failures FROM ir_site_registry WHERE ticker = ?').get(t);
    updates.consecutive_failures = (existing?.consecutive_failures || 0) + 1;
    updates.last_scrape_status = 'failed';
    updates.last_failure_reason = scrapeResult.error?.substring(0, 200);
    if (scrapeResult.error?.includes('403') || scrapeResult.error?.includes('bot') || scrapeResult.error?.includes('blocked')) {
      updates.bot_blocked = 1;
    }
  }

  // Learn link patterns
  if (scrapeResult.transcript_pattern) {
    updates.transcript_link_pattern = scrapeResult.transcript_pattern;
  }
  if (scrapeResult.pr_pattern) {
    updates.pr_link_pattern = scrapeResult.pr_pattern;
  }
  if (scrapeResult.file_pattern) {
    updates.file_naming_pattern = scrapeResult.file_pattern;
  }

  // Learn JS requirement
  if (scrapeResult.method === 'http_only' && scrapeResult.transcripts > 0) {
    updates.requires_js = 0;
    updates.scrape_method = 'http_only';
  }

  // Learn platform from CNAME
  if (scrapeResult.platform) {
    updates.ir_platform = scrapeResult.platform;
  }

  // Update content hashes for change detection
  if (scrapeResult.page_hashes) {
    updates.content_hashes = JSON.stringify(scrapeResult.page_hashes);
  }

  // Auto-reclassify difficulty
  const tc = scrapeResult.transcripts || 0;
  const prs = scrapeResult.prs || 0;
  if (tc > 5) updates.difficulty = 'easy';
  else if (tc > 0) updates.difficulty = 'moderate';
  else if (prs > 0) updates.difficulty = 'hard';
  else if (updates.consecutive_failures >= 3) updates.difficulty = 'impossible';

  // Set next scrape date based on difficulty
  const interval = updates.difficulty === 'easy' ? 7
    : updates.difficulty === 'moderate' ? 14
    : updates.difficulty === 'hard' ? 30
    : 90; // impossible: check quarterly
  updates.scrape_interval_days = interval;
  updates.next_scrape_date = new Date(Date.now() + interval * 86400000).toISOString().split('T')[0];

  // Update counts
  if (tc > 0) updates.transcript_count = tc;
  if (prs > 0) updates.pr_count = prs;

  // Build UPDATE SQL
  updates.last_scraped = now;
  updates.recipe_updated_at = now;
  updates.recipe_version = db.prepare('SELECT COALESCE(recipe_version, 0) + 1 as v FROM ir_site_registry WHERE ticker = ?').get(t)?.v || 1;

  const setClauses = Object.entries(updates).map(([k, v]) => `${k} = ?`).join(', ');
  const values = Object.values(updates);

  try {
    db.prepare(`UPDATE ir_site_registry SET ${setClauses}, updated_at = datetime('now') WHERE ticker = ?`).run(...values, t);
  } catch (e) {
    console.error(`  Failed to learn recipe for ${t}:`, e.message);
  }

  // Log the learning event
  logHarvest(t, 'learn', 'success', 'recipe_update', {
    updates: Object.keys(updates),
    difficulty: updates.difficulty,
    next_scrape: updates.next_scrape_date,
    recipe_version: updates.recipe_version,
  });

  return updates;
}

// ============================================================
// Detect Platform — Fingerprint IR site provider
// ============================================================
const PLATFORM_PATTERNS = {
  q4web: [/q4web\.com/i, /q4cdn\.com/i, /theq4web\.com/i],
  nasdaq_ir: [/nasdaq\.com.*investor/i, /globenewswire\.com/i],
  businesswire: [/businesswire\.com/i],
  pr_newswire: [/prnewswire\.com/i],
  notified: [/notified\.com/i, /west\.com/i],
  shareholder: [/shareholder\.com/i],
};

export function detectPlatform(domain, cnames = [], html = '') {
  const all = [domain, ...cnames, html].join(' ').toLowerCase();
  for (const [platform, patterns] of Object.entries(PLATFORM_PATTERNS)) {
    if (patterns.some(p => p.test(all))) return platform;
  }
  return 'custom';
}

// ============================================================
// Apply Platform Knowledge — Cross-company learning
// ============================================================
export function applyPlatformKnowledge(platform, ticker) {
  // When we know a platform's patterns, apply to all companies on that platform
  const platformCompanies = db.prepare(
    'SELECT ticker FROM ir_site_registry WHERE ir_platform = ? AND ticker != ? AND transcript_link_pattern IS NULL'
  ).all(platform, ticker);

  if (platformCompanies.length === 0) return 0;

  // Get the pattern from the ticker we just learned
  const source = db.prepare(
    'SELECT transcript_link_pattern, pr_link_pattern, file_naming_pattern FROM ir_site_registry WHERE ticker = ?'
  ).get(ticker);

  if (!source?.transcript_link_pattern) return 0;

  let applied = 0;
  for (const { ticker: otherTicker } of platformCompanies) {
    db.prepare(`
      UPDATE ir_site_registry
      SET transcript_link_pattern = ?, pr_link_pattern = ?, file_naming_pattern = ?, recipe_updated_at = datetime('now')
      WHERE ticker = ? AND transcript_link_pattern IS NULL
    `).run(source.transcript_link_pattern, source.pr_link_pattern, source.file_naming_pattern, otherTicker);
    applied++;
  }

  if (applied > 0) {
    console.log(`  Platform learning: applied ${source.transcript_link_pattern} from ${ticker} to ${applied} other ${platform} companies`);
  }

  return applied;
}

// ============================================================
// Consolidate Recipes — One-time merge of all sources into DB
// ============================================================
export async function consolidateRecipes() {
  console.log('Consolidating recipes from all sources into ir_site_registry...');

  const upsert = db.prepare(`
    INSERT INTO ir_site_registry (ticker, ir_domain, ir_landing_url, ir_quarterly_url, ir_events_url, discovery_method, discovery_date, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'), datetime('now'))
    ON CONFLICT(ticker) DO UPDATE SET
      ir_domain = COALESCE(ir_domain, excluded.ir_domain),
      ir_landing_url = COALESCE(ir_landing_url, excluded.ir_landing_url),
      ir_quarterly_url = COALESCE(ir_quarterly_url, excluded.ir_quarterly_url),
      ir_events_url = COALESCE(ir_events_url, excluded.ir_events_url),
      updated_at = datetime('now')
  `);

  let added = 0;

  // Source 1: IR_SITES (25 companies, highest priority — hand-configured)
  for (const [ticker, site] of Object.entries(IR_SITES)) {
    const cik = db.prepare('SELECT cik FROM companies WHERE UPPER(ticker) = ?').get(ticker)?.cik;
    upsert.run(ticker, site.domain, site.ir, site.events || null, site.events || null, 'ir_sites_hardcoded');
    if (cik) {
      db.prepare('UPDATE ir_site_registry SET cik = ?, company_name = (SELECT name FROM companies WHERE cik = ?) WHERE ticker = ? AND cik IS NULL').run(cik, cik, ticker);
    }
    added++;
  }
  console.log(`  IR_SITES: ${added} entries`);

  // Source 2: MANUAL_IR_SITES (104 companies)
  let manualCount = 0;
  try {
    const { MANUAL_IR_SITES } = await import('./ir-manual-sites.js');
    for (const [ticker, site] of Object.entries(MANUAL_IR_SITES)) {
      const cik = db.prepare('SELECT cik FROM companies WHERE UPPER(ticker) = ?').get(ticker)?.cik;
      upsert.run(ticker, site.domain, site.ir, site.events || null, site.events || null, 'manual_override');
      if (cik) {
        db.prepare('UPDATE ir_site_registry SET cik = ?, company_name = (SELECT name FROM companies WHERE cik = ?) WHERE ticker = ? AND cik IS NULL').run(cik, cik, ticker);
      }
      manualCount++;
    }
  } catch (e) {
    console.log('  MANUAL_IR_SITES: import failed —', e.message);
  }
  console.log(`  MANUAL_IR_SITES: ${manualCount} entries`);

  // Source 3: fortune500.json (dynamic discoveries)
  let f500Count = 0;
  const f500Path = join(DATA_DIR, 'fortune500.json');
  if (existsSync(f500Path)) {
    try {
      const f500 = JSON.parse(readFileSync(f500Path, 'utf8'));
      const discovered = f500.discovered || {};
      for (const [ticker, entry] of Object.entries(discovered)) {
        if (entry.status !== 'discovered') continue;
        const domain = new URL(entry.final_url || entry.ir_url).hostname;
        upsert.run(ticker, domain, entry.final_url || entry.ir_url, null, null, 'fortune500_builder');
        f500Count++;
      }
    } catch (e) {
      console.log('  fortune500.json: parse error —', e.message);
    }
  }
  console.log(`  fortune500.json: ${f500Count} entries`);

  // Set default scrape intervals based on existing difficulty
  db.prepare(`
    UPDATE ir_site_registry SET
      scrape_interval_days = CASE difficulty
        WHEN 'easy' THEN 7
        WHEN 'moderate' THEN 14
        WHEN 'hard' THEN 30
        ELSE 90
      END,
      next_scrape_date = CASE
        WHEN last_scraped IS NOT NULL THEN date(last_scraped, '+' || CASE difficulty
          WHEN 'easy' THEN '7'
          WHEN 'moderate' THEN '14'
          WHEN 'hard' THEN '30'
          ELSE '90'
        END || ' days')
        ELSE date('now')
      END,
      requires_js = CASE
        WHEN difficulty IN ('easy', 'moderate') THEN 1
        ELSE 0
      END
    WHERE scrape_interval_days = 7 AND recipe_updated_at IS NULL
  `).run();

  const total = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry').get().n;
  const withRecipe = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_landing_url IS NOT NULL').get().n;
  console.log(`\nConsolidation complete: ${total} sites total, ${withRecipe} with landing URLs`);

  return { total, withRecipe, added: added + manualCount + f500Count };
}

// ============================================================
// Harvest Log Helper
// ============================================================
export function logHarvest(ticker, action, status, triggerType, details = {}, itemsFound = 0, itemsNew = 0, durationMs = 0, error = null) {
  try {
    db.prepare(`
      INSERT INTO harvest_log (ticker, action, status, trigger_type, details, items_found, items_new, duration_ms, error_message)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(ticker, action, status, triggerType, JSON.stringify(details), itemsFound, itemsNew, durationMs, error);
  } catch (e) {
    // Don't let logging failures break the pipeline
  }
}

// ============================================================
// Queue Helper
// ============================================================
export function queueHarvest(ticker, action, priority, triggerReason, options = {}) {
  // Don't queue duplicates
  const existing = db.prepare(
    "SELECT id FROM harvest_queue WHERE ticker = ? AND action = ? AND status = 'pending'"
  ).get(ticker, action);
  if (existing) return null;

  const id = db.prepare(`
    INSERT INTO harvest_queue (ticker, action, priority, trigger_reason, requires_puppeteer, assigned_to, scheduled_after)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    ticker, action, priority, triggerReason,
    options.requiresPuppeteer ? 1 : 0,
    options.assignedTo || null,
    options.scheduledAfter || null
  ).lastInsertRowid;

  return id;
}

// ============================================================
// CLI
// ============================================================
const args = process.argv.slice(2);

if (args.includes('--consolidate')) {
  consolidateRecipes().then(result => console.log(JSON.stringify(result, null, 2)));
} else if (args.includes('--status')) {
  const total = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry').get().n;
  const withUrl = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_landing_url IS NOT NULL').get().n;
  const withPattern = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry WHERE transcript_link_pattern IS NOT NULL').get().n;
  const byDifficulty = db.prepare('SELECT difficulty, COUNT(*) as n FROM ir_site_registry GROUP BY difficulty ORDER BY n DESC').all();
  const byMethod = db.prepare('SELECT scrape_method, COUNT(*) as n FROM ir_site_registry WHERE scrape_method IS NOT NULL GROUP BY scrape_method').all();
  const needsScrape = db.prepare("SELECT COUNT(*) as n FROM ir_site_registry WHERE next_scrape_date IS NOT NULL AND next_scrape_date <= date('now')").get().n;
  const recentLog = db.prepare('SELECT COUNT(*) as n FROM harvest_log').get().n;
  const queuePending = db.prepare("SELECT COUNT(*) as n FROM harvest_queue WHERE status = 'pending'").get().n;

  console.log('=== HARVEST RECIPE STATUS ===');
  console.log(`Total sites: ${total}`);
  console.log(`With landing URL: ${withUrl}`);
  console.log(`With learned patterns: ${withPattern}`);
  console.log(`Need scraping now: ${needsScrape}`);
  console.log(`Queue pending: ${queuePending}`);
  console.log(`Harvest log entries: ${recentLog}`);
  console.log('\nBy difficulty:');
  byDifficulty.forEach(d => console.log(`  ${d.difficulty}: ${d.n}`));
  if (byMethod.length) {
    console.log('\nBy scrape method:');
    byMethod.forEach(m => console.log(`  ${m.scrape_method}: ${m.n}`));
  }
} else if (args.includes('--recipe')) {
  const ticker = args[args.indexOf('--recipe') + 1];
  if (!ticker) { console.log('Usage: --recipe TICKER'); process.exit(1); }
  const recipe = getRecipe(ticker.toUpperCase());
  if (!recipe) { console.log(`No recipe for ${ticker}`); process.exit(1); }
  console.log(JSON.stringify(recipe, null, 2));
} else {
  console.log('Usage:');
  console.log('  node src/harvest-recipes.js --consolidate   # Merge all sources into DB');
  console.log('  node src/harvest-recipes.js --status        # Show recipe coverage');
  console.log('  node src/harvest-recipes.js --recipe NVDA   # Show recipe for ticker');
}
