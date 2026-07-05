/**
 * IR Contact Scraper — Discovers IR team email addresses from investor relations pages.
 *
 * Approach:
 * 1. For companies with ir_site_registry entries → fetch IR page, look for contact emails
 * 2. For companies with ticker_details.homepage_url → try common IR URL patterns
 * 3. Parse HTML for mailto: links, contact sections, IR team info
 * 4. Store in sales_pipeline (contact_email, contact_name, contact_title)
 *
 * Usage:
 *   node --env-file=.env src/ir-contact-scraper.js                # Scrape next batch of 50
 *   node --env-file=.env src/ir-contact-scraper.js --limit 200    # Scrape 200
 *   node --env-file=.env src/ir-contact-scraper.js --ticker NVDA  # Scrape one
 *   node --env-file=.env src/ir-contact-scraper.js --status       # Show progress
 */

import db from './db.js';

const args = process.argv.slice(2);
const showStatus = args.includes('--status');
const tickerIdx = args.indexOf('--ticker');
const singleTicker = tickerIdx >= 0 ? args[tickerIdx + 1]?.toUpperCase() : null;
const limitIdx = args.indexOf('--limit');
const batchLimit = limitIdx >= 0 ? parseInt(args[limitIdx + 1]) || 50 : 50;

const UA = 'Mozilla/5.0 (compatible; OriginBot/1.0; +https://origin.rootz.global)';

// Add ir_contact columns to ir_site_registry if they don't exist
const contactColumns = [
  ['ir_contact_email', 'TEXT'],
  ['ir_contact_name', 'TEXT'],
  ['ir_contact_title', 'TEXT'],
  ['ir_contact_phone', 'TEXT'],
  ['ir_contact_source', 'TEXT'],   // 'scraped', 'manual', 'sec_filing'
  ['ir_contact_scraped_at', 'TEXT'],
];
for (const [col, type] of contactColumns) {
  try { db.exec(`ALTER TABLE ir_site_registry ADD COLUMN ${col} ${type}`); } catch {}
}

if (showStatus) {
  const total = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_domain IS NOT NULL').get().n;
  const scraped = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_contact_scraped_at IS NOT NULL').get().n;
  const found = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_contact_email IS NOT NULL').get().n;
  const pipeline = db.prepare('SELECT COUNT(*) as n FROM sales_pipeline WHERE contact_email IS NOT NULL').get().n;
  console.log('IR Contact Scraper Status:');
  console.log(`  Total IR sites:     ${total}`);
  console.log(`  Scraped:            ${scraped}`);
  console.log(`  Contacts found:     ${found} (${(100 * found / Math.max(total, 1)).toFixed(1)}%)`);
  console.log(`  Pipeline contacts:  ${pipeline}`);
  console.log(`  Remaining:          ${total - scraped}`);
  process.exit(0);
}

// Email extraction patterns
const EMAIL_RE = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
const IR_EMAIL_KEYWORDS = ['investor', 'ir@', 'invest', 'shareholder', 'stockholder', 'corporate.secretary'];
const EXCLUDE_EMAILS = ['sampleemail', 'example.com', 'test@', 'noreply', 'donotreply', 'unsubscribe', 'privacy', 'abuse', 'webmaster', 'postmaster', 'info@sec.gov'];

function isIREmail(email) {
  const lower = email.toLowerCase();
  if (EXCLUDE_EMAILS.some(ex => lower.includes(ex))) return false;
  if (lower.endsWith('.gov') || lower.endsWith('.edu')) return false;
  // Prefer IR-specific emails
  return true;
}

function scoreEmail(email, html) {
  const lower = email.toLowerCase();
  let score = 0;
  if (IR_EMAIL_KEYWORDS.some(kw => lower.includes(kw))) score += 10;
  // Check if email appears near IR-related text
  const idx = html.toLowerCase().indexOf(lower);
  if (idx >= 0) {
    const context = html.substring(Math.max(0, idx - 200), idx + 200).toLowerCase();
    if (context.includes('investor relation')) score += 5;
    if (context.includes('ir contact') || context.includes('ir team')) score += 5;
    if (context.includes('shareholder')) score += 3;
    if (context.includes('contact')) score += 2;
    if (context.includes('secretary')) score += 1;
  }
  return score;
}

function extractContactName(html, email) {
  // Look for name near the email address
  const idx = html.toLowerCase().indexOf(email.toLowerCase());
  if (idx < 0) return null;
  const before = html.substring(Math.max(0, idx - 300), idx);
  // Try to find a name pattern (Title Case words before the email)
  const nameMatch = before.match(/([A-Z][a-z]+ [A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\s*(?:<[^>]+>\s*)*$/);
  return nameMatch ? nameMatch[1].trim() : null;
}

function extractTitle(html, email) {
  const idx = html.toLowerCase().indexOf(email.toLowerCase());
  if (idx < 0) return null;
  const context = html.substring(Math.max(0, idx - 400), idx + 200);
  // Common IR titles
  const titlePatterns = [
    /(?:Vice President|VP|Director|Head|Manager|SVP|EVP|Senior Vice President)[^<\n]{0,60}(?:Investor Relations|IR|Corporate Communications|Finance)/i,
    /(?:Investor Relations|IR)\s*(?:Officer|Director|Manager|Contact|Lead|Head)/i,
    /(?:Chief Financial Officer|CFO|Chief Investor Relations Officer|CIRO)/i,
  ];
  for (const pat of titlePatterns) {
    const m = context.match(pat);
    if (m) return m[0].trim();
  }
  return null;
}

async function scrapeIRContact(ticker, url) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(url, {
      headers: { 'User-Agent': UA },
      signal: controller.signal,
      redirect: 'follow',
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const html = await res.text();

    // Extract all emails
    const allEmails = [...new Set(html.match(EMAIL_RE) || [])];
    const validEmails = allEmails.filter(isIREmail);

    if (validEmails.length === 0) return null;

    // Score each email
    const scored = validEmails.map(email => ({
      email,
      score: scoreEmail(email, html),
      name: extractContactName(html, email),
      title: extractTitle(html, email),
    })).sort((a, b) => b.score - a.score);

    return scored[0]; // Best match
  } catch (e) {
    return null;
  }
}

// Common IR URL patterns to try
function getIRUrls(ticker, irDomain, irLandingUrl, homepageUrl) {
  const urls = [];
  if (irLandingUrl) urls.push(irLandingUrl);
  if (irDomain) {
    urls.push(`https://${irDomain}/`);
    urls.push(`https://${irDomain}/contact`);
    urls.push(`https://${irDomain}/corporate-governance/contact-us`);
    urls.push(`https://${irDomain}/resources/contact-us`);
  }
  if (homepageUrl) {
    const base = homepageUrl.replace(/\/$/, '');
    urls.push(`${base}/investor-relations`);
    urls.push(`${base}/investors`);
    urls.push(`${base}/ir`);
  }
  return [...new Set(urls)];
}

// Main scrape loop
async function run() {
  let targets;
  if (singleTicker) {
    targets = db.prepare(`
      SELECT r.ticker, r.ir_domain, r.ir_landing_url, t.homepage_url, c.name as company_name, c.cik
      FROM ir_site_registry r
      LEFT JOIN ticker_details t ON r.ticker = t.ticker
      LEFT JOIN companies c ON r.cik = c.cik
      WHERE r.ticker = ?
    `).all(singleTicker);
  } else {
    // Get unscraped companies, prioritized by query volume
    targets = db.prepare(`
      SELECT r.ticker, r.ir_domain, r.ir_landing_url, t.homepage_url, c.name as company_name, c.cik,
             COALESCE(q.queries, 0) as queries
      FROM ir_site_registry r
      LEFT JOIN ticker_details t ON r.ticker = t.ticker
      LEFT JOIN companies c ON r.cik = c.cik
      LEFT JOIN (SELECT cik_requested, COUNT(*) as queries FROM agent_access_log GROUP BY cik_requested) q ON c.cik = q.cik_requested
      WHERE r.ir_domain IS NOT NULL
        AND r.ir_contact_scraped_at IS NULL
      ORDER BY queries DESC
      LIMIT ?
    `).all(batchLimit);
  }

  console.log(`Scraping IR contacts for ${targets.length} companies...`);
  let found = 0, empty = 0, errors = 0;

  for (const target of targets) {
    const urls = getIRUrls(target.ticker, target.ir_domain, target.ir_landing_url, target.homepage_url);
    let bestContact = null;

    for (const url of urls.slice(0, 4)) { // Try up to 4 URLs
      const contact = await scrapeIRContact(target.ticker, url);
      if (contact && (!bestContact || contact.score > bestContact.score)) {
        bestContact = contact;
        bestContact.source_url = url;
      }
      if (bestContact && bestContact.score >= 10) break; // Good enough
      await new Promise(r => setTimeout(r, 500)); // Rate limit
    }

    // Update ir_site_registry
    if (bestContact) {
      db.prepare(`
        UPDATE ir_site_registry SET
          ir_contact_email = ?, ir_contact_name = ?, ir_contact_title = ?,
          ir_contact_source = 'scraped', ir_contact_scraped_at = datetime('now')
        WHERE ticker = ?
      `).run(bestContact.email, bestContact.name, bestContact.title, target.ticker);

      // Upsert sales_pipeline
      db.prepare(`
        INSERT INTO sales_pipeline (ticker, cik, company_name, contact_email, contact_name, contact_title, stage)
        VALUES (?, ?, ?, ?, ?, ?, 'prospect')
        ON CONFLICT(ticker) DO UPDATE SET
          contact_email = COALESCE(excluded.contact_email, contact_email),
          contact_name = COALESCE(excluded.contact_name, contact_name),
          contact_title = COALESCE(excluded.contact_title, contact_title),
          updated_at = datetime('now')
      `).run(target.ticker, target.cik, target.company_name, bestContact.email, bestContact.name, bestContact.title);

      console.log(`  ${target.ticker}: ${bestContact.email} ${bestContact.name || ''} (score ${bestContact.score})`);
      found++;
    } else {
      db.prepare("UPDATE ir_site_registry SET ir_contact_scraped_at = datetime('now') WHERE ticker = ?").run(target.ticker);
      console.log(`  ${target.ticker}: no email found`);
      empty++;
    }

    // Rate limit: 1 second between companies
    await new Promise(r => setTimeout(r, 1000));
  }

  console.log(`\nDone. Found: ${found}  Empty: ${empty}  Errors: ${errors}`);
  console.log('Run --status to see overall progress.');
}

run().catch(e => { console.error(e); process.exit(1); });
