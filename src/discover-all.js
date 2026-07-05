/**
 * Origin IR Site Discovery — All Active Companies
 *
 * Discovers IR sites for ALL companies with recent SEC filings.
 * Writes directly to ir_site_registry (single source of truth).
 * Resumes where it left off — safe to interrupt and restart.
 *
 * $0 cost — just HTTP HEAD requests with 5s timeout.
 *
 * Usage:
 *   node src/discover-all.js                    # Discover all undiscovered companies
 *   node src/discover-all.js --batch 500        # Limit to 500 companies per run
 *   node src/discover-all.js --status           # Show discovery stats
 *   node src/discover-all.js --ticker AAPL      # Discover one ticker
 */
import db from './db.js';
import { logHarvest } from './harvest-recipes.js';

// IR URL patterns to try (same as fortune500-builder)
const IR_PATTERNS = [
  (d) => `https://investor.${d}/`,
  (d) => `https://investors.${d}/`,
  (d) => `https://ir.${d}/`,
  (d) => `https://shareholder.${d}/`,
  (d) => `https://www.${d}/investor/`,
  (d) => `https://www.${d}/investors/`,
  (d) => `https://www.${d}/ir/`,
  (d) => `https://www.${d}/investor-relations/`,
  (d) => `https://investor.${d}/financial-information/quarterly-results`,
  (d) => `https://investors.${d}/financial-information/quarterly-results`,
  (d) => `https://ir.${d}/financial-information/quarterly-results`,
  (d) => `https://investor.${d}/events-and-presentations/`,
  (d) => `https://ir.${d}/news-events/press-releases`,
];

// Generate candidate domains from company name + ticker
function generateDomains(name, ticker) {
  const domains = new Set();

  // From company name: strip corporate suffixes, normalize
  const clean = name.toLowerCase()
    .replace(/\s*(inc\.?|corp\.?|corporation|co\.?|ltd\.?|llc|plc|group|holdings?|technologies|technology|systems|international|enterprises?|partners|financial|bancorp|capital)\s*/gi, '')
    .replace(/,?\s*$/, '').trim();

  const simple = clean.replace(/[^a-z0-9]/g, '');
  const hyphen = clean.replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  const firstWord = clean.split(/\s+/)[0]?.replace(/[^a-z0-9]/g, '');

  if (simple.length >= 3) domains.add(`${simple}.com`);
  if (hyphen.length >= 3 && hyphen !== simple) domains.add(`${hyphen}.com`);
  if (firstWord && firstWord.length >= 3) domains.add(`${firstWord}.com`);
  domains.add(`${ticker.toLowerCase()}.com`);

  return [...domains];
}

// Test a single URL with HEAD request
async function testURL(url) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'Rootz Origin research@rootz.global' },
    });
    clearTimeout(timeout);
    return resp.ok ? resp.url : null;
  } catch {
    return null;
  }
}

// Discover IR site for one company
async function discover(ticker, name) {
  const domains = generateDomains(name, ticker);
  const urls = [];
  for (const d of domains) {
    for (const pattern of IR_PATTERNS) {
      urls.push(pattern(d));
    }
  }

  for (const url of urls) {
    const finalUrl = await testURL(url);
    if (finalUrl) {
      const domain = new URL(finalUrl).hostname;
      return { found: true, url, finalUrl, domain };
    }
  }

  return { found: false };
}

// Upsert into ir_site_registry
const upsertFound = db.prepare(`
  INSERT INTO ir_site_registry (ticker, cik, company_name, ir_domain, ir_landing_url, discovery_method, discovery_date, difficulty, difficulty_reason, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, 'auto_discover', datetime('now'), 'unknown', 'newly discovered — not yet scraped', datetime('now'), datetime('now'))
  ON CONFLICT(ticker) DO UPDATE SET
    ir_domain = COALESCE(ir_domain, excluded.ir_domain),
    ir_landing_url = COALESCE(ir_landing_url, excluded.ir_landing_url),
    updated_at = datetime('now')
`);

const upsertNotFound = db.prepare(`
  INSERT INTO ir_site_registry (ticker, cik, company_name, discovery_method, discovery_date, difficulty, difficulty_reason, created_at, updated_at)
  VALUES (?, ?, ?, 'auto_discover', datetime('now'), 'impossible', 'no IR site found via URL pattern testing', datetime('now'), datetime('now'))
  ON CONFLICT(ticker) DO NOTHING
`);

// ============================================================
// Main discovery loop
// ============================================================
async function discoverAll(batchSize = 99999) {
  // Get all active companies NOT yet in ir_site_registry
  const companies = db.prepare(`
    SELECT DISTINCT c.ticker, c.cik, c.name
    FROM companies c
    JOIN filings f ON c.cik = f.cik
    WHERE c.ticker IS NOT NULL AND c.ticker != ''
      AND f.form_type IN ('10-K', '10-Q')
      AND f.filed_date >= '2024-01-01'
      AND c.ticker NOT IN (SELECT ticker FROM ir_site_registry)
    ORDER BY c.name
    LIMIT ?
  `).all(batchSize);

  console.log(`Origin IR Site Discovery — ${companies.length} companies to check`);
  console.log('='.repeat(60));

  let found = 0;
  let notFound = 0;
  let errors = 0;
  const startTime = Date.now();

  for (let i = 0; i < companies.length; i++) {
    const { ticker, cik, name } = companies[i];

    if (i % 100 === 0 && i > 0) {
      const elapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
      const rate = (i / (Date.now() - startTime) * 60000).toFixed(0);
      console.log(`  --- Progress: ${i}/${companies.length} (${found} found, ${notFound} not found) — ${elapsed} min, ${rate}/min ---`);
    }

    try {
      const result = await discover(ticker, name);

      if (result.found) {
        upsertFound.run(ticker, cik, name, result.domain, result.finalUrl);
        found++;
        console.log(`  ✓ ${ticker}: ${result.domain}`);
      } else {
        upsertNotFound.run(ticker, cik, name);
        notFound++;
      }
    } catch (e) {
      errors++;
    }

    // Small delay to be polite
    if (i % 10 === 9) await new Promise(r => setTimeout(r, 500));
  }

  const elapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(1);

  console.log('\n' + '='.repeat(60));
  console.log(`DISCOVERY COMPLETE — ${elapsed} minutes`);
  console.log(`  Found: ${found}`);
  console.log(`  Not found: ${notFound}`);
  console.log(`  Errors: ${errors}`);
  console.log(`  Total IR sites: ${db.prepare('SELECT COUNT(*) as n FROM ir_site_registry').get().n}`);

  logHarvest('*', 'discover', 'success', 'batch_discovery', {
    checked: companies.length,
    found,
    notFound,
    elapsed_min: elapsed,
  });

  return { found, notFound, errors };
}

// ============================================================
// CLI
// ============================================================
const args = process.argv.slice(2);

if (args.includes('--retry-impossible')) {
  // Retry companies marked impossible that have no IR domain
  const batchSize = parseInt(args[args.indexOf('--retry-impossible') + 1]) || 500;
  const companies = db.prepare(`
    SELECT ticker, cik, company_name as name FROM ir_site_registry
    WHERE difficulty = 'impossible'
    AND (ir_domain IS NULL OR ir_domain = '')
    ORDER BY RANDOM()
    LIMIT ?
  `).all(batchSize);

  console.log(`Retrying ${companies.length} impossible companies...`);
  let found = 0, notFound = 0;
  for (let i = 0; i < companies.length; i++) {
    const { ticker, cik, name } = companies[i];
    if (i % 100 === 0 && i > 0) console.log(`  Progress: ${i}/${companies.length} (${found} found)`);
    try {
      const result = await discover(ticker, name || ticker);
      if (result.found) {
        db.prepare("UPDATE ir_site_registry SET ir_domain = ?, ir_landing_url = ?, difficulty = 'unknown', updated_at = datetime('now') WHERE ticker = ?")
          .run(result.domain, result.finalUrl, ticker);
        found++;
        console.log(`  ✓ ${ticker}: ${result.domain}`);
      } else { notFound++; }
    } catch { notFound++; }
    if (i % 10 === 9) await new Promise(r => setTimeout(r, 500));
  }
  console.log(`\nRetry complete: ${found} found, ${notFound} still missing`);
  console.log(`Run ir-contact-scraper.js to get emails for newly found sites`);
  process.exit(0);
}

if (args.includes('--status')) {
  const total = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry').get().n;
  const withUrl = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_landing_url IS NOT NULL').get().n;
  const active = db.prepare(`
    SELECT COUNT(DISTINCT c.ticker) as n
    FROM companies c JOIN filings f ON c.cik = f.cik
    WHERE c.ticker IS NOT NULL AND f.form_type IN ('10-K', '10-Q') AND f.filed_date >= '2024-01-01'
  `).get().n;
  const remaining = db.prepare(`
    SELECT COUNT(DISTINCT c.ticker) as n
    FROM companies c JOIN filings f ON c.cik = f.cik
    WHERE c.ticker IS NOT NULL AND c.ticker != ''
      AND f.form_type IN ('10-K', '10-Q') AND f.filed_date >= '2024-01-01'
      AND c.ticker NOT IN (SELECT ticker FROM ir_site_registry)
  `).get().n;

  console.log('IR Site Discovery Status:');
  console.log(`  Active companies: ${active}`);
  console.log(`  In registry: ${total} (${withUrl} with URLs)`);
  console.log(`  Remaining to discover: ${remaining}`);

} else if (args.includes('--ticker')) {
  const ticker = args[args.indexOf('--ticker') + 1]?.toUpperCase();
  const company = db.prepare('SELECT cik, name FROM companies WHERE UPPER(ticker) = ?').get(ticker);
  if (!company) { console.log('Not found'); process.exit(1); }
  const result = await discover(ticker, company.name);
  console.log(ticker + ':', result.found ? result.domain + ' → ' + result.finalUrl : 'not found');

} else {
  const batch = parseInt(args.find(a => a.match(/^\d+$/)) || args[args.indexOf('--batch') + 1]) || 99999;
  await discoverAll(batch);
}
