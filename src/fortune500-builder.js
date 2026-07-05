/**
 * Fortune 500 Builder — Auto-discover IR sites and build transcript database
 *
 * Strategy:
 *   1. Start with known Fortune 500 tickers
 *   2. For each company, try common IR URL patterns to find their investor page
 *   3. Feed discovered URLs to ir-downloader for transcript/PR scraping
 *   4. Run transcript-parser on results
 *   5. Process in batches — N companies per run (default 10)
 *
 * Common IR URL patterns:
 *   investor.{company}.com        — Apple, NVIDIA, Salesforce, Coinbase
 *   ir.{company}.com              — Tesla, AMD
 *   www.{company}.com/investor    — Microsoft, Oracle, IBM
 *   investors.{company}.com       — Boeing, Dell, Palo Alto
 *   {company}.com/ir              — JPMorgan
 *   shareholder.{company}.com     — Ford
 *
 * Usage:
 *   node src/fortune500-builder.js --discover       # discover IR sites for all F500
 *   node src/fortune500-builder.js --batch 10       # scrape next 10 undone companies
 *   node src/fortune500-builder.js --status         # show progress
 *   node src/fortune500-builder.js --batch 10 --parse  # scrape + parse in one run
 */
import 'dotenv/config';
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import db from './db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const F500_FILE = join(DATA_DIR, 'fortune500.json');

// ============================================================
// Fortune 500 tickers (2025/2026 approximate — top by revenue)
// This is the target list. We'll discover IR sites for each.
// ============================================================
const FORTUNE_500_TICKERS = [
  // Top 50 by revenue/market cap — tier 1 priority
  'WMT', 'AMZN', 'AAPL', 'UNH', 'BRK.B', 'CVS', 'MSFT', 'GOOGL', 'MCK', 'ABC',
  'CI', 'CAH', 'XOM', 'CVX', 'COST', 'JPM', 'F', 'GM', 'T', 'VZ',
  'META', 'GE', 'RTX', 'BA', 'HD', 'KR', 'WBA', 'LMT', 'DELL', 'INTC',
  'JNJ', 'UPS', 'MRK', 'PFE', 'ABBV', 'PG', 'PEP', 'KO', 'DIS', 'GS',
  'MS', 'C', 'BAC', 'WFC', 'AIG', 'MET', 'PRU', 'NVDA', 'AMD', 'AVGO',

  // 50-100 — tier 2
  'TGT', 'LOW', 'CRM', 'ORCL', 'IBM', 'QCOM', 'TXN', 'MU', 'AMAT', 'LRCX',
  'KLAC', 'MRVL', 'SNPS', 'CDNS', 'ADBE', 'NOW', 'INTU', 'PYPL', 'SQ', 'COIN',
  'TSLA', 'RIVN', 'GM', 'HMC', 'TM', 'NKE', 'SBUX', 'MCD', 'CMG', 'YUM',
  'LLY', 'ABT', 'TMO', 'DHR', 'SYK', 'MDT', 'ISRG', 'BSX', 'ZTS', 'GILD',
  'AMGN', 'BIIB', 'REGN', 'VRTX', 'BMY', 'MRNA', 'CAT', 'DE', 'HON', 'MMM',

  // 100-200 — tier 3
  'GD', 'NOC', 'LHX', 'HII', 'PANW', 'CRWD', 'ZS', 'FTNT', 'NET', 'OKTA',
  'DDOG', 'SNOW', 'MDB', 'PLTR', 'UBER', 'LYFT', 'ABNB', 'BKNG', 'EXPE', 'MAR',
  'HLT', 'H', 'DAL', 'UAL', 'LUV', 'AAL', 'FDX', 'CSX', 'UNP', 'NSC',
  'WM', 'RSG', 'VRSK', 'MCO', 'SPGI', 'MSCI', 'ICE', 'CME', 'NDAQ', 'SCHW',
  'BLK', 'BX', 'KKR', 'APO', 'ARES', 'COP', 'EOG', 'SLB', 'HAL', 'OXY',

  // 200-300 — tier 4
  'NEE', 'DUK', 'SO', 'D', 'AEP', 'EXC', 'SRE', 'ED', 'XEL', 'WEC',
  'AMT', 'PLD', 'CCI', 'EQIX', 'SPG', 'O', 'PSA', 'DLR', 'WELL', 'AVB',
  'NEE', 'AEE', 'CMS', 'CNP', 'ES', 'FE', 'NI', 'PPL', 'AES', 'EIX',
  'ADP', 'PAYX', 'FIS', 'FISV', 'GPN', 'V', 'MA', 'AXP', 'COF', 'DFS',
  'SYF', 'ALLY', 'TFC', 'USB', 'PNC', 'MTB', 'KEY', 'CFG', 'HBAN', 'FITB',

  // 300-500 — tier 5 (more as we discover)
  'HPQ', 'HPE', 'CSCO', 'JNPR', 'ANET', 'MSI', 'GLW', 'TEL', 'APH', 'CDW',
  'WDC', 'STX', 'NTAP', 'PSTG', 'SMCI', 'ARM', 'ON', 'NXPI', 'ADI', 'MCHP',
  'SWKS', 'QRVO', 'MPWR', 'GFS', 'WOLF', 'ACLS', 'LSCC', 'ALGM', 'DIOD', 'AMBA',
  'CIEN', 'VIAV', 'LITE', 'II', 'COHR', 'KEYS', 'TER', 'ONTO', 'CRUS', 'SLAB',
  'GME', 'CHWY', 'ETSY', 'EBAY', 'W', 'RVTY', 'ILMN', 'A', 'WAT', 'PKI',
];

// ============================================================
// Common IR URL patterns to try for auto-discovery
// ============================================================
const IR_URL_PATTERNS = [
  // Pattern: investor.{domain}
  (domain) => `https://investor.${domain}/`,
  (domain) => `https://investors.${domain}/`,
  (domain) => `https://ir.${domain}/`,
  (domain) => `https://shareholder.${domain}/`,
  // Pattern: {domain}/investor or /ir
  (domain) => `https://www.${domain}/investor/`,
  (domain) => `https://www.${domain}/investors/`,
  (domain) => `https://www.${domain}/ir/`,
  (domain) => `https://www.${domain}/investor-relations/`,
  // Pattern: quarterly results (where transcripts live)
  (domain) => `https://investor.${domain}/financial-information/quarterly-results`,
  (domain) => `https://investors.${domain}/financial-information/quarterly-results`,
  (domain) => `https://ir.${domain}/financial-information/quarterly-results`,
  (domain) => `https://investor.${domain}/events-and-presentations/`,
  (domain) => `https://ir.${domain}/news-events/financial-calendar`,
];

// ============================================================
// Try to discover IR site for a company
// ============================================================
async function discoverIRSite(ticker) {
  // Check if we already have it in our config
  const existing = loadProgress();
  if (existing.discovered[ticker]?.ir_url) {
    return existing.discovered[ticker];
  }

  // Look up company info from our DB
  const company = db.prepare('SELECT name, ticker FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  if (!company) {
    return { ticker, status: 'not_in_db', ir_url: null };
  }

  // Try to infer domain from company name
  const name = company.name.toLowerCase()
    .replace(/\s*(inc\.?|corp\.?|co\.?|ltd\.?|llc|plc|group|holdings?|technologies|systems)\s*/gi, '')
    .replace(/,?\s*$/, '')
    .trim();

  // Generate candidate domains
  const candidates = new Set();
  const simpleName = name.replace(/[^a-z0-9]/g, '');
  const hyphenName = name.replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

  candidates.add(`${simpleName}.com`);
  candidates.add(`${hyphenName}.com`);
  candidates.add(`${ticker.toLowerCase()}.com`);

  // Try each pattern for each candidate domain
  const urls = [];
  for (const domain of candidates) {
    for (const pattern of IR_URL_PATTERNS) {
      urls.push(pattern(domain));
    }
  }

  // Test URLs (quick HEAD requests)
  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(url, {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'Rootz Origin Scraper/0.2 (research@rootz.global)' },
      });
      clearTimeout(timeout);

      if (resp.ok) {
        return {
          ticker,
          name: company.name,
          ir_url: url,
          final_url: resp.url,
          status: 'discovered',
          domain: new URL(url).hostname,
        };
      }
    } catch {
      // Skip failed URLs
    }
  }

  return { ticker, name: company.name, status: 'not_found', ir_url: null };
}

// ============================================================
// Progress tracking — save/load state
// ============================================================
function loadProgress() {
  if (existsSync(F500_FILE)) {
    return JSON.parse(readFileSync(F500_FILE, 'utf8'));
  }
  return {
    total_target: FORTUNE_500_TICKERS.length,
    discovered: {},   // ticker → { ir_url, status, ... }
    scraped: {},      // ticker → { scraped_at, transcripts, prs }
    parsed: {},       // ticker → { parsed_at, facts }
    last_updated: null,
  };
}

function saveProgress(progress) {
  progress.last_updated = new Date().toISOString();
  writeFileSync(F500_FILE, JSON.stringify(progress, null, 2));
}

// ============================================================
// Status report
// ============================================================
function showStatus() {
  const progress = loadProgress();
  const discovered = Object.values(progress.discovered).filter(d => d.status === 'discovered').length;
  const notFound = Object.values(progress.discovered).filter(d => d.status === 'not_found').length;
  const scraped = Object.keys(progress.scraped).length;
  const parsed = Object.keys(progress.parsed).length;

  // Also check DB
  const dbTranscripts = db.prepare('SELECT COUNT(*) as n FROM transcripts').get().n;
  const dbFacts = db.prepare('SELECT COUNT(*) as n FROM transcript_facts').get().n;
  const dbCompanies = db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM transcripts').get().n;

  console.log('╔══════════════════════════════════════════════╗');
  console.log('║  Fortune 500 Builder — Progress Report       ║');
  console.log('╚══════════════════════════════════════════════╝');
  console.log();
  console.log(`Target companies: ${FORTUNE_500_TICKERS.length}`);
  console.log(`IR sites discovered: ${discovered}`);
  console.log(`Not found: ${notFound}`);
  console.log(`Not yet checked: ${FORTUNE_500_TICKERS.length - discovered - notFound}`);
  console.log(`Scraped: ${scraped}`);
  console.log(`Parsed: ${parsed}`);
  console.log();
  console.log('Database:');
  console.log(`  Transcripts: ${dbTranscripts}`);
  console.log(`  Facts: ${dbFacts}`);
  console.log(`  Companies with transcripts: ${dbCompanies}`);
  console.log();

  if (discovered > 0) {
    console.log('Discovered IR sites:');
    Object.values(progress.discovered)
      .filter(d => d.status === 'discovered')
      .sort((a, b) => a.ticker.localeCompare(b.ticker))
      .forEach(d => console.log(`  ${d.ticker.padEnd(6)} ${d.ir_url}`));
  }

  // Companies still needing scraping
  const needsScraping = Object.values(progress.discovered)
    .filter(d => d.status === 'discovered' && !progress.scraped[d.ticker]);
  if (needsScraping.length > 0) {
    console.log(`\nReady to scrape (${needsScraping.length}):`);
    needsScraping.slice(0, 20).forEach(d => console.log(`  ${d.ticker}`));
    if (needsScraping.length > 20) console.log(`  ... and ${needsScraping.length - 20} more`);
  }
}

// ============================================================
// Discover phase — find IR sites for all F500 companies
// ============================================================
async function discoverAll() {
  const progress = loadProgress();
  const unchecked = FORTUNE_500_TICKERS.filter(t => !progress.discovered[t]);

  console.log(`Discovering IR sites for ${unchecked.length} companies...`);
  console.log(`(Already checked: ${Object.keys(progress.discovered).length})`);

  let found = 0;
  let notFound = 0;

  for (let i = 0; i < unchecked.length; i++) {
    const ticker = unchecked[i];
    process.stdout.write(`  [${i+1}/${unchecked.length}] ${ticker}... `);

    const result = await discoverIRSite(ticker);
    progress.discovered[ticker] = result;

    if (result.status === 'discovered') {
      console.log(`✓ ${result.ir_url}`);
      found++;
    } else {
      console.log(`✗ ${result.status}`);
      notFound++;
    }

    // Save every 10
    if ((i + 1) % 10 === 0) saveProgress(progress);
  }

  saveProgress(progress);
  console.log(`\nDiscovery complete: ${found} found, ${notFound} not found`);
}

// ============================================================
// Batch scrape — process N companies
// ============================================================
async function batchScrape(batchSize, alsoParse) {
  const progress = loadProgress();

  // Find companies with discovered IR sites that haven't been scraped
  const ready = FORTUNE_500_TICKERS
    .filter(t => progress.discovered[t]?.status === 'discovered')
    .filter(t => !progress.scraped[t])
    .slice(0, batchSize);

  if (ready.length === 0) {
    console.log('No companies ready to scrape. Run --discover first.');
    return;
  }

  console.log(`Batch scraping ${ready.length} companies...`);
  ready.forEach(t => console.log(`  ${t} — ${progress.discovered[t].ir_url}`));

  // Dynamic import of ir-downloader functions
  // We'll shell out to the downloader since it's a standalone script
  const { execSync } = await import('child_process');

  for (const ticker of ready) {
    console.log(`\n--- ${ticker} ---`);
    try {
      execSync(`node src/ir-downloader.js ${ticker}`, {
        cwd: join(__dirname, '..'),
        stdio: 'inherit',
        timeout: 120000,
      });
      progress.scraped[ticker] = { scraped_at: new Date().toISOString() };
      saveProgress(progress);
    } catch (e) {
      console.log(`  ERROR: ${e.message?.substring(0, 100)}`);
    }
  }

  // Optionally parse
  if (alsoParse) {
    console.log('\nParsing transcripts...');
    try {
      execSync('node src/transcript-parser.js', {
        cwd: join(__dirname, '..'),
        stdio: 'inherit',
        timeout: 300000,
      });
    } catch (e) {
      console.log(`  Parse error: ${e.message?.substring(0, 100)}`);
    }
  }

  saveProgress(progress);
  console.log('\nBatch complete.');
}

// ============================================================
// Main
// ============================================================
async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--status')) {
    showStatus();
  } else if (args.includes('--discover')) {
    await discoverAll();
  } else if (args.includes('--batch')) {
    const sizeIdx = args.indexOf('--batch') + 1;
    const size = parseInt(args[sizeIdx]) || 10;
    const parse = args.includes('--parse');
    await batchScrape(size, parse);
  } else {
    console.log('Fortune 500 Builder — Build the transcript database');
    console.log();
    console.log('Usage:');
    console.log('  node src/fortune500-builder.js --discover         # Find IR sites for all F500');
    console.log('  node src/fortune500-builder.js --batch 10         # Scrape next 10 companies');
    console.log('  node src/fortune500-builder.js --batch 10 --parse # Scrape + parse');
    console.log('  node src/fortune500-builder.js --status           # Show progress');
    console.log();
    console.log(`Target: ${FORTUNE_500_TICKERS.length} companies`);
    console.log('AI cost: $0 per company (all local code)');
    console.log();
    console.log('Recommended schedule:');
    console.log('  1. Run --discover once (5 min, finds IR URLs)');
    console.log('  2. Run --batch 25 --parse daily until done (~2 weeks)');
    console.log('  3. Then --batch 5 --parse weekly for new quarter updates');
  }
}

main().catch(e => {
  console.error('Fatal:', e);
  process.exit(1);
});
