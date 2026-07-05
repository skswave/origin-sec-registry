/**
 * IR Deep Scraper — Find transcript PDFs by navigating deeper into IR sites
 *
 * Problem: Many IR sites require 2-3 clicks to reach quarterly results.
 * Solution: Use Puppeteer to navigate from the IR landing page to
 *          "quarterly results" or "financial results" subpages where PDFs live.
 *
 * Strategy:
 *   1. Start at known IR landing page
 *   2. Find links containing "quarterly", "financial results", "earnings"
 *   3. Navigate to those subpages
 *   4. Extract PDF/transcript links from deeper pages
 *   5. Download everything found
 *
 * Usage:
 *   node src/ir-deep-scraper.js MSFT INTC TSLA   # specific tickers
 *   node src/ir-deep-scraper.js --all-empty        # all scraped with 0 transcripts
 */
import 'dotenv/config';
import puppeteer from 'puppeteer-core';
import { createHash } from 'crypto';
import { writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync } from 'fs';
import { join, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import tls from 'tls';
import dns from 'dns/promises';
import db from './db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const IR_DIR = join(__dirname, '..', 'data', 'ir');
const TRANSCRIPTS_DIR = join(IR_DIR, 'transcripts');
const PR_DIR = join(IR_DIR, 'press-releases');
const SNAPSHOTS_DIR = join(IR_DIR, 'snapshots');
[TRANSCRIPTS_DIR, PR_DIR, SNAPSHOTS_DIR].forEach(d => mkdirSync(d, { recursive: true }));

const CHROME_PATH = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

// Keywords that indicate pages with quarterly results / transcripts
const DEEPER_KEYWORDS = [
  'quarterly results', 'quarterly-results', 'quarterly_results',
  'financial results', 'financial-results',
  'earnings', 'earnings-results',
  'investor events', 'events-and-presentations',
  'press releases', 'press-releases', 'news-releases',
  'sec filings', 'sec-filings',
];

const TRANSCRIPT_KEYWORDS = [
  'transcript', 'earnings call', 'earnings-call',
  'conference call', 'conference-call',
  'quarterly result', 'quarterly-result',
  'earnings release', 'earnings-release',
  'earnings presentation', 'earnings-presentation',
  'published script', 'call script', 'earnings script',
  'prepared remarks', 'results snapshot',
];

function hashBuffer(buf) {
  return createHash('sha384').update(buf).digest('hex');
}

// ============================================================
// Find the IR landing page for a ticker
// ============================================================
// Load manual IR sites at module level
let MANUAL_IR_SITES = {};
try {
  const manual = await import('./ir-manual-sites.js');
  MANUAL_IR_SITES = manual.MANUAL_IR_SITES || {};
} catch {}

function getIRLandingPages(ticker) {
  const pages = [];

  // Manual overrides
  if (MANUAL_IR_SITES[ticker]) {
    const m = MANUAL_IR_SITES[ticker];
    if (m.ir) pages.push(m.ir);
    if (m.events) pages.push(m.events);
  }

  // Fortune500 discovered
  const f500Path = join(__dirname, '..', 'data', 'fortune500.json');
  if (existsSync(f500Path)) {
    try {
      const f500 = JSON.parse(readFileSync(f500Path, 'utf8'));
      if (f500.discovered?.[ticker]?.ir_url) {
        pages.push(f500.discovered[ticker].ir_url);
      }
    } catch {}
  }

  // Previous scan results (get the domain)
  const scanPath = join(IR_DIR, `${ticker}_ir_download.json`);
  if (existsSync(scanPath)) {
    try {
      const scan = JSON.parse(readFileSync(scanPath, 'utf8'));
      if (scan.domain) {
        // Try common quarterly results paths
        const domain = scan.domain;
        pages.push(
          `https://${domain}/financial-information/quarterly-results`,
          `https://${domain}/quarterly-results`,
          `https://${domain}/news-events/press-releases`,
          `https://${domain}/financial-info/quarterly-results`,
          `https://${domain}/investors/quarterly-results`,
        );
      }
    } catch {}
  }

  return [...new Set(pages)];
}

// ============================================================
// Deep scrape: navigate IR page, find subpages, extract content
// ============================================================
async function deepScrape(browser, ticker) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`${ticker} — Deep Scrape`);
  console.log('='.repeat(60));

  const landingPages = getIRLandingPages(ticker);
  if (landingPages.length === 0) {
    console.log('  No IR landing pages known');
    return { ticker, transcripts: 0, prs: 0 };
  }

  const allPdfLinks = new Set();
  const allPrLinks = new Set();
  const pagesVisited = new Set();

  for (const startUrl of landingPages) {
    if (pagesVisited.has(startUrl)) continue;
    pagesVisited.add(startUrl);

    console.log(`\n  [landing] ${startUrl}`);
    const page = await browser.newPage();
    await page.setUserAgent('Rootz Origin Scraper/0.2 (research@rootz.global)');

    try {
      await page.goto(startUrl, { waitUntil: 'networkidle2', timeout: 25000 });
      await new Promise(r => setTimeout(r, 2000));

      // Step 1: Find deeper subpage links
      const subpageLinks = await page.evaluate((keywords) => {
        return Array.from(document.querySelectorAll('a[href]'))
          .map(a => ({ href: a.href, text: (a.textContent || '').trim().toLowerCase() }))
          .filter(l => {
            const combined = l.href.toLowerCase() + ' ' + l.text;
            return keywords.some(k => combined.includes(k));
          })
          .map(l => l.href);
      }, DEEPER_KEYWORDS);

      const uniqueSubpages = [...new Set(subpageLinks)]
        .filter(u => !pagesVisited.has(u))
        .slice(0, 5); // max 5 subpages per landing

      // Step 2: Extract PDFs/transcripts from landing page
      const landingLinks = await extractContentLinks(page);
      landingLinks.pdfs.forEach(u => allPdfLinks.add(u));
      landingLinks.prs.forEach(u => allPrLinks.add(u));

      console.log(`    Landing: ${landingLinks.pdfs.size || 0} PDFs, ${landingLinks.prs.size || 0} PRs, ${uniqueSubpages.length} subpages to visit`);

      // Step 3: Visit each subpage
      for (const subUrl of uniqueSubpages) {
        if (pagesVisited.has(subUrl)) continue;
        pagesVisited.add(subUrl);

        console.log(`  [subpage] ${subUrl}`);
        try {
          await page.goto(subUrl, { waitUntil: 'networkidle2', timeout: 20000 });
          await new Promise(r => setTimeout(r, 2000));

          const subLinks = await extractContentLinks(page);
          subLinks.pdfs.forEach(u => allPdfLinks.add(u));
          subLinks.prs.forEach(u => allPrLinks.add(u));

          console.log(`    Found: ${subLinks.pdfs.size || 0} PDFs, ${subLinks.prs.size || 0} PRs`);
        } catch (e) {
          console.log(`    Error: ${e.message.substring(0, 60)}`);
        }
        await new Promise(r => setTimeout(r, 1000));
      }

    } catch (e) {
      console.log(`    Error: ${e.message.substring(0, 60)}`);
    } finally {
      await page.close();
    }
  }

  // Step 4: Download transcript PDFs
  const transcriptPdfs = [...allPdfLinks].filter(url => {
    const lower = url.toLowerCase();
    return TRANSCRIPT_KEYWORDS.some(k => lower.includes(k.replace(' ', '-')) || lower.includes(k.replace(' ', '_')) || lower.includes(k.replace(' ', '')));
  });

  // Also grab any PDF with "q1", "q2", "q3", "q4" + year
  const quarterlyPdfs = [...allPdfLinks].filter(url => {
    const lower = url.toLowerCase();
    return /q[1-4].*20\d{2}|20\d{2}.*q[1-4]/i.test(lower) && lower.endsWith('.pdf');
  });

  const toDownload = [...new Set([...transcriptPdfs, ...quarterlyPdfs])];

  console.log(`\n  Total unique PDFs found: ${allPdfLinks.size}`);
  console.log(`  Transcript/quarterly PDFs: ${toDownload.length}`);

  let downloaded = 0;
  for (const url of toDownload.slice(0, 30)) { // cap at 30 per company
    try {
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'Rootz Origin Scraper/0.2' },
        redirect: 'follow',
      });
      if (!resp.ok) continue;

      const contentType = resp.headers.get('content-type') || '';
      if (contentType.includes('audio/') || contentType.includes('video/')) continue;

      const buffer = Buffer.from(await resp.arrayBuffer());
      if (buffer.length > 50 * 1024 * 1024) continue; // skip >50MB

      const hash = hashBuffer(buffer);
      let filename;
      try {
        filename = `${ticker}_${basename(new URL(url).pathname)}`;
      } catch {
        filename = `${ticker}_${hash.substring(0, 12)}.pdf`;
      }

      const dest = join(TRANSCRIPTS_DIR, filename);
      if (existsSync(dest)) {
        console.log(`    Already have: ${filename}`);
      } else {
        writeFileSync(dest, buffer);
        console.log(`    Saved: ${filename} (${(buffer.length / 1024).toFixed(1)}KB)`);
        downloaded++;
      }
    } catch (e) {
      // skip
    }
    await new Promise(r => setTimeout(r, 500));
  }

  console.log(`\n  ${ticker}: ${downloaded} new files downloaded`);
  return { ticker, transcripts: downloaded, prs: 0, pagesVisited: pagesVisited.size };
}

async function extractContentLinks(page) {
  const links = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('a[href]'))
      .map(a => ({
        href: a.href,
        text: (a.textContent || '').trim().toLowerCase(),
      }))
      .filter(l => !l.href.includes('javascript:') && !l.href.includes('mailto:'));
  });

  const pdfs = new Set();
  const prs = new Set();

  for (const link of links) {
    const href = link.href.toLowerCase();
    if (href.endsWith('.pdf') || href.includes('.pdf?')) {
      pdfs.add(link.href);
    }
    if (href.includes('press-release') || href.includes('news-release') || href.includes('/news/')) {
      prs.add(link.href);
    }
  }

  return { pdfs, prs };
}

// ============================================================
// Main
// ============================================================
async function main() {
  const args = process.argv.slice(2);

  let tickers;
  if (args.includes('--all-empty')) {
    // Find all scraped tickers with 0 transcripts
    const scanFiles = readdirSync(IR_DIR).filter(f => f.endsWith('_ir_download.json')).map(f => f.split('_')[0]);
    const withTranscripts = new Set(
      db.prepare('SELECT DISTINCT ticker FROM transcripts').all().map(r => r.ticker)
    );
    tickers = scanFiles.filter(t => !withTranscripts.has(t));
    console.log(`Deep scraping ${tickers.length} companies with 0 transcripts`);
  } else {
    tickers = args.map(t => t.toUpperCase());
  }

  if (tickers.length === 0) {
    console.log('No tickers to scrape. Use --all-empty or provide tickers.');
    return;
  }

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
  });

  let totalNew = 0;
  for (const ticker of tickers) {
    try {
      const result = await deepScrape(browser, ticker);
      totalNew += result.transcripts;
    } catch (e) {
      console.error(`  FATAL ${ticker}: ${e.message.substring(0, 80)}`);
    }
  }

  await browser.close();

  console.log(`\n${'='.repeat(60)}`);
  console.log(`Deep scrape complete: ${totalNew} new files across ${tickers.length} companies`);
  console.log('Run: npm run transcripts');
}

main().catch(e => {
  console.error('Fatal:', e);
  process.exit(1);
});
