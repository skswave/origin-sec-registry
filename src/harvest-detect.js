/**
 * Origin Harvest — Change Detection Engine
 *
 * Four detectors that populate the harvest queue:
 *   1. SEC Changes — New 8-K filed = earnings just happened
 *   2. Earnings Approaching — Predicted date within 5 days
 *   3. Content Changed — IR page hash differs from stored
 *   4. Routine Checks — next_scrape_date <= today
 *
 * Usage:
 *   node src/harvest-detect.js                # Run all detectors
 *   node src/harvest-detect.js --sec          # SEC changes only
 *   node src/harvest-detect.js --earnings     # Earnings calendar only
 *   node src/harvest-detect.js --routine      # Routine checks only
 *   node src/harvest-detect.js --status       # Show what would be queued
 */
import db from './db.js';
import { createHash } from 'crypto';
import { queueHarvest, logHarvest, getRecipe } from './harvest-recipes.js';

// ============================================================
// 1. Detect SEC Changes — New 8-K = earnings announced
// Priority 0 (urgent): scrape IR site 1-2 days after to get transcript
// ============================================================
export function detectSECChanges(hoursBack = 48) {
  const cutoff = new Date(Date.now() - hoursBack * 3600000).toISOString();
  const recent8Ks = db.prepare(`
    SELECT f.cik, c.ticker, c.name, f.filed_date, f.accession, f.form_type
    FROM filings f
    JOIN companies c ON f.cik = c.cik
    WHERE f.form_type IN ('8-K', '8-K/A')
      AND f.filed_date >= date(?)
      AND c.ticker IN (SELECT ticker FROM ir_site_registry)
    ORDER BY f.filed_date DESC
  `).all(cutoff.split('T')[0]);

  let queued = 0;
  for (const filing of recent8Ks) {
    // Only queue if we have an IR site for this company
    const recipe = getRecipe(filing.ticker);
    if (!recipe) continue;

    // Schedule scrape for 1 day after filing (give time for transcript to be posted)
    const scheduledAfter = new Date(new Date(filing.filed_date).getTime() + 86400000).toISOString();

    const id = queueHarvest(filing.ticker, 'scrape_ir', 0, 'new_8k_filed', {
      requiresPuppeteer: recipe.requires_js === 1,
      scheduledAfter,
    });

    if (id) {
      queued++;
      logHarvest(filing.ticker, 'detect', 'success', 'event_8k', {
        accession: filing.accession,
        filed_date: filing.filed_date,
        form_type: filing.form_type,
      });
    }
  }

  return { detector: 'sec_changes', checked: recent8Ks.length, queued };
}

// ============================================================
// 2. Detect Earnings Approaching — Predicted date within N days
// Priority 10: schedule scrape for day after predicted earnings
// ============================================================
export function detectEarningsApproaching(daysAhead = 5) {
  let earnings = [];
  try {
    earnings = db.prepare(`
      SELECT ticker, fiscal_quarter, fiscal_year, earnings_date, source_type
      FROM earnings_calendar
      WHERE status IN ('upcoming', 'confirmed')
        AND earnings_date BETWEEN date('now') AND date('now', '+' || ? || ' days')
        AND (transcript_captured IS NULL OR transcript_captured = 0)
    `).all(daysAhead);
  } catch (e) {
    // earnings_calendar table might not exist
    return { detector: 'earnings_approaching', checked: 0, queued: 0, note: 'earnings_calendar not available' };
  }

  let queued = 0;
  for (const e of earnings) {
    const recipe = getRecipe(e.ticker);
    if (!recipe) continue;

    // Schedule scrape for 1 day after predicted earnings
    const scheduledAfter = new Date(new Date(e.earnings_date).getTime() + 86400000).toISOString();

    const id = queueHarvest(e.ticker, 'scrape_ir', 10, 'earnings_approaching', {
      requiresPuppeteer: recipe.requires_js === 1,
      scheduledAfter,
    });

    if (id) {
      queued++;
      logHarvest(e.ticker, 'detect', 'success', 'event_earnings', {
        fiscal_quarter: e.fiscal_quarter,
        fiscal_year: e.fiscal_year,
        earnings_date: e.earnings_date,
      });
    }
  }

  return { detector: 'earnings_approaching', checked: earnings.length, queued };
}

// ============================================================
// 3. Detect Content Changes — Page hash differs from stored
// Priority 20: something changed on the IR page
// Only checks HTTP-accessible sites (no Puppeteer needed for HEAD)
// ============================================================
export async function detectContentChanges(tickers = null) {
  // Pick top-priority sites to check (limit to avoid rate-limit issues)
  const sites = tickers
    ? tickers.map(t => getRecipe(t)).filter(Boolean)
    : db.prepare(`
        SELECT ticker FROM ir_site_registry
        WHERE difficulty IN ('easy', 'moderate')
          AND ir_landing_url IS NOT NULL
        ORDER BY last_scraped ASC NULLS FIRST
        LIMIT 20
      `).all().map(r => getRecipe(r.ticker)).filter(Boolean);

  let queued = 0;
  let checked = 0;

  for (const recipe of sites) {
    const url = recipe.quarterly_url || recipe.landing_url;
    if (!url) continue;

    try {
      const response = await fetch(url, {
        method: 'HEAD',
        signal: AbortSignal.timeout(10000),
        headers: { 'User-Agent': 'Rootz Corp research@rootz.global' },
      });

      if (!response.ok) continue;
      checked++;

      // Build a simple fingerprint from headers
      const etag = response.headers.get('etag') || '';
      const lastModified = response.headers.get('last-modified') || '';
      const contentLength = response.headers.get('content-length') || '';
      const fingerprint = createHash('sha256').update(`${etag}|${lastModified}|${contentLength}`).digest('hex').substring(0, 16);

      const storedHashes = recipe.content_hashes || {};
      if (storedHashes.landing_fingerprint && storedHashes.landing_fingerprint !== fingerprint) {
        // Content changed!
        const id = queueHarvest(recipe.ticker, 'scrape_ir', 20, 'content_changed', {
          requiresPuppeteer: recipe.requires_js === 1,
        });

        if (id) {
          queued++;
          logHarvest(recipe.ticker, 'detect', 'success', 'content_changed', {
            old_fingerprint: storedHashes.landing_fingerprint,
            new_fingerprint: fingerprint,
          });
        }
      }

      // Update stored fingerprint
      storedHashes.landing_fingerprint = fingerprint;
      db.prepare('UPDATE ir_site_registry SET content_hashes = ? WHERE ticker = ?')
        .run(JSON.stringify(storedHashes), recipe.ticker);

      // Polite delay between checks
      await new Promise(r => setTimeout(r, 2000));
    } catch (e) {
      // Timeout or network error — skip silently
    }
  }

  return { detector: 'content_changes', checked, queued };
}

// ============================================================
// 4. Detect Routine Checks — next_scrape_date <= today
// Priority 50: scheduled maintenance scrape
// ============================================================
export function detectRoutineChecks() {
  const today = new Date().toISOString().split('T')[0];

  const due = db.prepare(`
    SELECT ticker FROM ir_site_registry
    WHERE next_scrape_date IS NOT NULL
      AND next_scrape_date <= ?
      AND difficulty != 'impossible'
      AND bot_blocked = 0
    ORDER BY next_scrape_date ASC
  `).all(today);

  let queued = 0;
  for (const { ticker } of due) {
    const recipe = getRecipe(ticker);
    if (!recipe) continue;

    const id = queueHarvest(ticker, 'scrape_ir', 50, 'routine_check', {
      requiresPuppeteer: recipe.requires_js === 1,
    });

    if (id) queued++;
  }

  if (queued > 0) {
    logHarvest('*', 'detect', 'success', 'routine', { due: due.length, queued });
  }

  return { detector: 'routine_checks', checked: due.length, queued };
}

// ============================================================
// Run All Detectors
// ============================================================
export async function runAllDetectors() {
  console.log('Origin Harvest — Change Detection');
  console.log('='.repeat(50));

  const results = [];

  console.log('\n1. SEC Changes (new 8-K filings)...');
  const sec = detectSECChanges();
  console.log(`   Checked: ${sec.checked} recent 8-Ks, Queued: ${sec.queued}`);
  results.push(sec);

  console.log('\n2. Earnings Approaching...');
  const earnings = detectEarningsApproaching();
  console.log(`   Checked: ${earnings.checked} upcoming, Queued: ${earnings.queued}`);
  if (earnings.note) console.log(`   Note: ${earnings.note}`);
  results.push(earnings);

  console.log('\n3. Content Changes (HTTP HEAD checks)...');
  const content = await detectContentChanges();
  console.log(`   Checked: ${content.checked} sites, Queued: ${content.queued}`);
  results.push(content);

  console.log('\n4. Routine Checks (overdue scrapes)...');
  const routine = detectRoutineChecks();
  console.log(`   Due: ${routine.checked}, Queued: ${routine.queued}`);
  results.push(routine);

  // Queue summary
  const pending = db.prepare("SELECT COUNT(*) as n FROM harvest_queue WHERE status = 'pending'").get().n;
  const byPriority = db.prepare("SELECT priority, COUNT(*) as n FROM harvest_queue WHERE status = 'pending' GROUP BY priority ORDER BY priority").all();
  const byPuppeteer = db.prepare("SELECT requires_puppeteer, COUNT(*) as n FROM harvest_queue WHERE status = 'pending' GROUP BY requires_puppeteer").all();

  console.log('\n' + '='.repeat(50));
  console.log(`QUEUE: ${pending} pending items`);
  byPriority.forEach(p => console.log(`  Priority ${p.priority}: ${p.n}`));
  byPuppeteer.forEach(p => console.log(`  ${p.requires_puppeteer ? 'Needs Puppeteer' : 'Server-safe'}: ${p.n}`));

  return results;
}

// ============================================================
// CLI
// ============================================================
const args = process.argv.slice(2);

if (args.includes('--sec')) {
  const r = detectSECChanges();
  console.log(JSON.stringify(r, null, 2));
} else if (args.includes('--earnings')) {
  const r = detectEarningsApproaching();
  console.log(JSON.stringify(r, null, 2));
} else if (args.includes('--routine')) {
  const r = detectRoutineChecks();
  console.log(JSON.stringify(r, null, 2));
} else if (args.includes('--content')) {
  detectContentChanges().then(r => console.log(JSON.stringify(r, null, 2)));
} else if (args.includes('--status')) {
  const pending = db.prepare("SELECT ticker, action, priority, trigger_reason, status FROM harvest_queue WHERE status = 'pending' ORDER BY priority, created_at").all();
  console.log(`Pending queue items: ${pending.length}`);
  pending.forEach(p => console.log(`  [P${p.priority}] ${p.ticker} — ${p.action} (${p.trigger_reason})`));
} else {
  runAllDetectors().catch(e => { console.error('Fatal:', e); process.exit(1); });
}
