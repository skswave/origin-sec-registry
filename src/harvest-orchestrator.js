/**
 * Origin Harvest — Orchestrator
 *
 * The single cron entry point that drives all data collection.
 * Detect → Prioritize → Scrape → Parse → Learn → Sync
 *
 * Usage:
 *   node src/harvest-orchestrator.js                    # Full cycle: detect + process
 *   node src/harvest-orchestrator.js --detect           # Run detectors only
 *   node src/harvest-orchestrator.js --process-server   # Process non-Puppeteer items
 *   node src/harvest-orchestrator.js --process-local    # Process Puppeteer items (Windows)
 *   node src/harvest-orchestrator.js --manual NVDA      # Force-queue + process a ticker
 *   node src/harvest-orchestrator.js --status           # Queue state + harvest stats
 */
import db from './db.js';
import { runAllDetectors, detectSECChanges } from './harvest-detect.js';
import { getRecipe, learnRecipe, logHarvest, queueHarvest, applyPlatformKnowledge } from './harvest-recipes.js';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ============================================================
// Process Queue — Execute pending work items
// ============================================================
async function processQueue(filter = {}) {
  const now = new Date().toISOString();
  let sql = `
    SELECT * FROM harvest_queue
    WHERE status = 'pending'
      AND (scheduled_after IS NULL OR scheduled_after <= ?)
  `;
  const params = [now];

  if (filter.serverOnly) {
    sql += ' AND requires_puppeteer = 0';
  }
  if (filter.localOnly) {
    sql += ' AND requires_puppeteer = 1';
  }
  if (filter.ticker) {
    sql += ' AND ticker = ?';
    params.push(filter.ticker.toUpperCase());
  }

  sql += ' ORDER BY priority ASC, created_at ASC LIMIT ?';
  params.push(filter.limit || 50);

  const items = db.prepare(sql).all(...params);

  if (items.length === 0) {
    console.log('  No pending items to process.');
    return { processed: 0, succeeded: 0, failed: 0 };
  }

  console.log(`  Processing ${items.length} queue items...`);

  let succeeded = 0;
  let failed = 0;

  for (const item of items) {
    // Mark as running
    db.prepare("UPDATE harvest_queue SET status = 'running', started_at = datetime('now') WHERE id = ?").run(item.id);

    const start = Date.now();
    let result;

    try {
      console.log(`\n  [P${item.priority}] ${item.ticker} — ${item.action} (${item.trigger_reason})`);

      switch (item.action) {
        case 'scrape_ir':
          result = await processScrapeIR(item);
          break;
        case 'parse_transcripts':
          result = await parseTranscripts(item.ticker);
          break;
        case 'parse_prs':
          result = await parsePressReleases(item.ticker);
          break;
        default:
          result = { success: false, error: `Unknown action: ${item.action}` };
      }

      const duration = Date.now() - start;

      if (result.success) {
        db.prepare("UPDATE harvest_queue SET status = 'completed', completed_at = datetime('now'), result = ? WHERE id = ?")
          .run(JSON.stringify(result), item.id);
        succeeded++;

        logHarvest(item.ticker, item.action, 'success', item.trigger_reason, result, result.items_found || 0, result.items_new || 0, duration);

        // Learn from the scrape
        if (item.action === 'scrape_ir' && result.scrapeResult) {
          const learned = learnRecipe(item.ticker, result.scrapeResult);
          console.log(`    Learned: difficulty=${learned.difficulty}, next_scrape=${learned.next_scrape_date}`);

          // Cross-company platform learning
          if (result.scrapeResult.platform) {
            applyPlatformKnowledge(result.scrapeResult.platform, item.ticker);
          }
        }
      } else {
        const retryCount = item.retry_count + 1;
        if (retryCount < item.max_retries) {
          db.prepare("UPDATE harvest_queue SET status = 'pending', retry_count = ?, result = ? WHERE id = ?")
            .run(retryCount, JSON.stringify(result), item.id);
          console.log(`    Failed (retry ${retryCount}/${item.max_retries}): ${result.error}`);
        } else {
          db.prepare("UPDATE harvest_queue SET status = 'failed', completed_at = datetime('now'), result = ? WHERE id = ?")
            .run(JSON.stringify(result), item.id);
          console.log(`    Failed permanently: ${result.error}`);
        }
        failed++;

        logHarvest(item.ticker, item.action, 'failed', item.trigger_reason, result, 0, 0, duration, result.error);
      }
    } catch (e) {
      db.prepare("UPDATE harvest_queue SET status = 'failed', completed_at = datetime('now'), result = ? WHERE id = ?")
        .run(JSON.stringify({ error: e.message }), item.id);
      failed++;
      logHarvest(item.ticker, item.action, 'failed', item.trigger_reason, {}, 0, 0, Date.now() - start, e.message);
      console.log(`    ERROR: ${e.message}`);
    }
  }

  return { processed: items.length, succeeded, failed };
}

// ============================================================
// Process: Scrape IR Site
// Uses ir-downloader.js (Puppeteer) or ir-scraper.js (HTTP-only)
// ============================================================
async function processScrapeIR(item) {
  const recipe = getRecipe(item.ticker);
  if (!recipe || !recipe.landing_url) {
    return { success: false, error: 'No recipe or landing URL' };
  }

  try {
    // Shell out to ir-downloader.js (it handles Puppeteer, SSL/DNS, downloads)
    const output = execSync(
      `node "${join(__dirname, 'ir-downloader.js')}" ${item.ticker}`,
      { cwd: join(__dirname, '..'), timeout: 300000, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }
    );

    // Parse the output to understand what happened
    const transcripts = (output.match(/transcripts found: (\d+)/i) || output.match(/Total transcripts downloaded: (\d+)/i) || [null, '0'])[1];
    const prs = (output.match(/press releases downloaded: (\d+)/i) || output.match(/Total press releases downloaded: (\d+)/i) || [null, '0'])[1];
    const tc = parseInt(transcripts) || 0;
    const pc = parseInt(prs) || 0;

    return {
      success: true,
      transcripts: tc,
      prs: pc,
      items_found: tc + pc,
      items_new: tc + pc,
      scrapeResult: {
        success: true,
        transcripts: tc,
        prs: pc,
        method: recipe.requires_js ? 'puppeteer' : 'http_only',
      },
    };
  } catch (e) {
    return {
      success: false,
      error: e.message?.substring(0, 200),
      scrapeResult: { success: false, error: e.message?.substring(0, 200) },
    };
  }
}

// ============================================================
// Process: Parse Transcripts
// ============================================================
async function parseTranscripts(ticker) {
  try {
    const output = execSync(
      `node "${join(__dirname, 'transcript-parser.js')}" ${ticker}`,
      { cwd: join(__dirname, '..'), timeout: 120000, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }
    );

    const processed = (output.match(/Processed: (\d+)/i) || [null, '0'])[1];
    return { success: true, items_found: parseInt(processed) || 0, items_new: parseInt(processed) || 0 };
  } catch (e) {
    return { success: false, error: e.message?.substring(0, 200) };
  }
}

// ============================================================
// Process: Parse Press Releases
// ============================================================
async function parsePressReleases(ticker) {
  try {
    const output = execSync(
      `node "${join(__dirname, 'pr-parser.js')}" ${ticker}`,
      { cwd: join(__dirname, '..'), timeout: 60000, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }
    );

    const processed = (output.match(/Processed: (\d+)/i) || [null, '0'])[1];
    return { success: true, items_found: parseInt(processed) || 0, items_new: parseInt(processed) || 0 };
  } catch (e) {
    return { success: false, error: e.message?.substring(0, 200) };
  }
}

// ============================================================
// Status — Show harvest state
// ============================================================
function showStatus() {
  console.log('=== ORIGIN HARVEST STATUS ===\n');

  // Queue
  const pending = db.prepare("SELECT COUNT(*) as n FROM harvest_queue WHERE status = 'pending'").get().n;
  const running = db.prepare("SELECT COUNT(*) as n FROM harvest_queue WHERE status = 'running'").get().n;
  const completed = db.prepare("SELECT COUNT(*) as n FROM harvest_queue WHERE status = 'completed'").get().n;
  const failed = db.prepare("SELECT COUNT(*) as n FROM harvest_queue WHERE status = 'failed'").get().n;

  console.log('QUEUE:');
  console.log(`  Pending: ${pending} | Running: ${running} | Completed: ${completed} | Failed: ${failed}`);

  if (pending > 0) {
    const items = db.prepare("SELECT ticker, action, priority, trigger_reason FROM harvest_queue WHERE status = 'pending' ORDER BY priority LIMIT 10").all();
    items.forEach(i => console.log(`  [P${i.priority}] ${i.ticker} — ${i.action} (${i.trigger_reason})`));
  }

  // Recipes
  const totalSites = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry').get().n;
  const withPatterns = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry WHERE transcript_link_pattern IS NOT NULL').get().n;
  const needsScrape = db.prepare("SELECT COUNT(*) as n FROM ir_site_registry WHERE next_scrape_date <= date('now') AND difficulty != 'impossible'").get().n;

  console.log('\nRECIPES:');
  console.log(`  Total sites: ${totalSites} | Learned patterns: ${withPatterns} | Due for scrape: ${needsScrape}`);

  // Recent activity
  const recentLog = db.prepare("SELECT action, status, COUNT(*) as n FROM harvest_log WHERE created_at >= datetime('now', '-24 hours') GROUP BY action, status ORDER BY n DESC").all();
  if (recentLog.length > 0) {
    console.log('\nLAST 24 HOURS:');
    recentLog.forEach(l => console.log(`  ${l.action} ${l.status}: ${l.n}`));
  }

  // Data totals
  const transcripts = db.prepare('SELECT COUNT(*) as n FROM transcripts').get().n;
  const facts = db.prepare('SELECT COUNT(*) as n FROM transcript_facts').get().n;
  const quotes = db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM stock_quotes').get().n;

  console.log('\nDATA:');
  console.log(`  Transcripts: ${transcripts} | Facts: ${facts} | Quote tickers: ${quotes}`);
}

// ============================================================
// CLI
// ============================================================
const args = process.argv.slice(2);

if (args.includes('--status')) {
  showStatus();

} else if (args.includes('--detect')) {
  console.log('Origin Harvest — Detection Phase\n');
  await runAllDetectors();

} else if (args.includes('--detect-sec')) {
  console.log('Origin Harvest — SEC Detection\n');
  const r = detectSECChanges();
  console.log(`Checked: ${r.checked}, Queued: ${r.queued}`);

} else if (args.includes('--process-server')) {
  console.log('Origin Harvest — Processing Server Queue\n');
  const r = await processQueue({ serverOnly: true });
  console.log(`\nDone: ${r.succeeded} succeeded, ${r.failed} failed of ${r.processed}`);

} else if (args.includes('--process-local')) {
  console.log('Origin Harvest — Processing Local Queue (Puppeteer)\n');
  const r = await processQueue({ localOnly: true });
  console.log(`\nDone: ${r.succeeded} succeeded, ${r.failed} failed of ${r.processed}`);

} else if (args.includes('--manual')) {
  const ticker = args[args.indexOf('--manual') + 1]?.toUpperCase();
  if (!ticker) { console.log('Usage: --manual TICKER'); process.exit(1); }

  console.log(`Origin Harvest — Manual: ${ticker}\n`);
  const recipe = getRecipe(ticker);
  if (!recipe) {
    console.log(`No recipe for ${ticker}. Run: node src/harvest-recipes.js --consolidate`);
    process.exit(1);
  }

  queueHarvest(ticker, 'scrape_ir', 0, 'manual', {
    requiresPuppeteer: recipe.requires_js === 1,
  });
  console.log(`Queued ${ticker} for scraping.`);

  const r = await processQueue({ ticker });
  console.log(`\nDone: ${r.succeeded} succeeded, ${r.failed} failed`);

} else {
  // Full cycle: detect + process
  console.log('Origin Harvest — Full Cycle');
  console.log('='.repeat(50));

  console.log('\n--- PHASE 1: DETECTION ---');
  await runAllDetectors();

  console.log('\n--- PHASE 2: PROCESSING ---');
  // Process all items (both server and local if running locally)
  const r = await processQueue();
  console.log(`\nProcessed: ${r.succeeded} succeeded, ${r.failed} failed of ${r.processed}`);

  console.log('\n--- STATUS ---');
  showStatus();
}
