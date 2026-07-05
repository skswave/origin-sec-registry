/**
 * Batch IR Scrape — Run stealth Puppeteer across many companies
 *
 * Reads from ir_site_registry, scrapes companies that have URLs but
 * haven't been successfully scraped yet (or are due for refresh).
 * Parses transcripts after each company. Tracks progress.
 *
 * Usage:
 *   node src/batch-scrape.js                    # Scrape next 20 unscraped companies
 *   node src/batch-scrape.js --limit 50         # Scrape next 50
 *   node src/batch-scrape.js --ticker AMAT GM   # Specific tickers
 *   node src/batch-scrape.js --status           # Show scrape coverage
 *   node src/batch-scrape.js --all              # ALL companies with URLs (hours)
 */
import 'dotenv/config';
import puppeteerExtra from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
puppeteerExtra.use(StealthPlugin());
import { createHash } from 'crypto';
import { writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync, renameSync } from 'fs';
import { join, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';
import db from './db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CHROME_PATH = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TRANSCRIPTS_DIR = join(__dirname, '..', 'data', 'ir', 'transcripts');
const LOG_DIR = join(__dirname, '..', 'data', 'logs');
mkdirSync(LOG_DIR, { recursive: true });

const args = process.argv.slice(2);

// ============================================================
// Status
// ============================================================
if (args.includes('--status')) {
  const total = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_landing_url IS NOT NULL').get().n;
  const scraped = db.prepare("SELECT COUNT(*) as n FROM ir_site_registry WHERE last_scraped IS NOT NULL AND last_scrape_status IN ('success', 'partial')").get().n;
  const withTranscripts = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry WHERE transcript_count > 0').get().n;
  const impossible = db.prepare("SELECT COUNT(*) as n FROM ir_site_registry WHERE difficulty = 'impossible'").get().n;
  const unscraped = db.prepare("SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_landing_url IS NOT NULL AND (last_scraped IS NULL OR difficulty IN ('impossible', 'unknown'))").get().n;
  const transcripts = db.prepare('SELECT COUNT(*) as n FROM transcripts').get().n;
  const tickers = db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM transcripts').get().n;

  console.log('=== BATCH SCRAPE STATUS ===');
  console.log(`IR sites with URLs: ${total}`);
  console.log(`Successfully scraped: ${scraped}`);
  console.log(`With transcripts: ${withTranscripts}`);
  console.log(`Impossible/unknown (re-try with stealth): ${unscraped}`);
  console.log(`Total transcripts: ${transcripts} (${tickers} tickers)`);
  process.exit(0);
}

// ============================================================
// Get targets
// ============================================================
let tickers;
if (args.includes('--ticker')) {
  tickers = args.filter(a => !a.startsWith('--') && a === a.toUpperCase());
} else {
  const limit = args.includes('--all') ? 9999 : parseInt(args.find(a => a.match(/^\d+$/)) || args[args.indexOf('--limit') + 1]) || 20;

  // Priority: companies with URLs that are impossible/unknown/never-scraped
  // Skip ones we already have transcripts for
  tickers = db.prepare(`
    SELECT ir.ticker FROM ir_site_registry ir
    WHERE ir.ir_landing_url IS NOT NULL
      AND ir.ticker NOT IN (SELECT DISTINCT ticker FROM transcripts)
      AND (ir.difficulty IN ('impossible', 'unknown') OR ir.difficulty IS NULL OR ir.last_scraped IS NULL)
    ORDER BY
      CASE WHEN ir.ticker IN (SELECT DISTINCT ticker FROM stock_quotes) THEN 0 ELSE 1 END,
      ir.company_name
    LIMIT ?
  `).all(limit).map(r => r.ticker);
}

if (tickers.length === 0) {
  console.log('No companies to scrape. Use --status to see coverage.');
  process.exit(0);
}

console.log(`Origin Batch Scrape — ${tickers.length} companies`);
console.log('='.repeat(60));
console.log(`Tickers: ${tickers.slice(0, 20).join(', ')}${tickers.length > 20 ? '...' : ''}`);
console.log(`Chrome: ${CHROME_PATH}`);
console.log('');

// ============================================================
// Launch browser once, reuse for all companies
// ============================================================
const browser = await puppeteerExtra.launch({
  executablePath: CHROME_PATH,
  headless: 'new',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu', '--window-size=1920,1080'],
  defaultViewport: { width: 1920, height: 1080 },
});

let totalTranscripts = 0;
let totalPRs = 0;
let successes = 0;
let failures = 0;
const startTime = Date.now();

for (let i = 0; i < tickers.length; i++) {
  const ticker = tickers[i];
  const elapsed = ((Date.now() - startTime) / 60000).toFixed(1);
  console.log(`\n[${i + 1}/${tickers.length}] ${ticker} (${elapsed} min elapsed)`);

  try {
    // Run ir-downloader for this ticker (it uses stealth from the import)
    const output = execSync(
      `node "${join(__dirname, 'ir-downloader.js')}" ${ticker}`,
      { cwd: join(__dirname, '..'), timeout: 300000, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }
    );

    // Parse results from output
    const tcMatch = output.match(/Total transcripts downloaded: (\d+)/);
    const prMatch = output.match(/Total press releases downloaded: (\d+)/);
    const tc = parseInt(tcMatch?.[1]) || 0;
    const pr = parseInt(prMatch?.[1]) || 0;

    totalTranscripts += tc;
    totalPRs += pr;

    if (tc > 0 || pr > 0) {
      successes++;
      console.log(`  ✓ ${tc} transcripts, ${pr} PRs`);

      // Rename UUID files to .pdf
      try {
        const files = readdirSync(TRANSCRIPTS_DIR);
        for (const f of files) {
          if (f.startsWith(ticker + '_') && f.match(/[0-9a-f]{8}-/) && !f.endsWith('.pdf')) {
            renameSync(join(TRANSCRIPTS_DIR, f), join(TRANSCRIPTS_DIR, f + '.pdf'));
          }
        }
      } catch {}

      // Parse transcripts immediately
      if (tc > 0) {
        try {
          execSync(`node "${join(__dirname, 'transcript-parser.js')}" ${ticker}`,
            { cwd: join(__dirname, '..'), timeout: 120000, encoding: 'utf8', stdio: 'pipe' });
          console.log(`  ✓ Transcripts parsed`);
        } catch (e) {
          console.log(`  ⚠ Parse failed: ${e.message?.substring(0, 60)}`);
        }
      }
    } else {
      failures++;
      console.log(`  — No content found`);
    }

    // Update ir_site_registry
    db.prepare(`
      UPDATE ir_site_registry SET
        last_scraped = datetime('now'),
        last_scrape_status = ?,
        transcript_count = COALESCE(transcript_count, 0) + ?,
        pr_count = COALESCE(pr_count, 0) + ?,
        difficulty = CASE
          WHEN ? > 5 THEN 'easy'
          WHEN ? > 0 THEN 'moderate'
          WHEN ? > 0 THEN 'hard'
          ELSE 'impossible'
        END,
        updated_at = datetime('now')
      WHERE ticker = ?
    `).run(tc > 0 ? 'success' : (pr > 0 ? 'partial' : 'no_content'), tc, pr, tc, tc, pr, ticker);

  } catch (e) {
    failures++;
    console.log(`  ✗ ERROR: ${e.message?.substring(0, 80)}`);

    db.prepare(`
      UPDATE ir_site_registry SET
        last_scraped = datetime('now'),
        last_scrape_status = 'failed',
        consecutive_failures = COALESCE(consecutive_failures, 0) + 1,
        last_failure_reason = ?,
        updated_at = datetime('now')
      WHERE ticker = ?
    `).run(e.message?.substring(0, 200), ticker);
  }

  // Progress summary every 10 companies
  if ((i + 1) % 10 === 0) {
    const rate = ((i + 1) / (Date.now() - startTime) * 60000).toFixed(1);
    console.log(`\n  --- Progress: ${i + 1}/${tickers.length} | ${totalTranscripts} transcripts | ${totalPRs} PRs | ${rate}/min ---\n`);
  }
}

await browser.close();

const elapsed = ((Date.now() - startTime) / 60000).toFixed(1);
console.log('\n' + '='.repeat(60));
console.log('BATCH SCRAPE COMPLETE');
console.log('='.repeat(60));
console.log(`Companies: ${tickers.length} (${successes} with content, ${failures} empty/failed)`);
console.log(`Transcripts: ${totalTranscripts}`);
console.log(`Press releases: ${totalPRs}`);
console.log(`Time: ${elapsed} min`);

// Final DB stats
const dbT = db.prepare('SELECT COUNT(*) as n FROM transcripts').get().n;
const dbF = db.prepare('SELECT COUNT(*) as n FROM transcript_facts').get().n;
const dbTk = db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM transcripts').get().n;
console.log(`\nDatabase: ${dbT} transcripts, ${dbF} facts, ${dbTk} tickers`);
