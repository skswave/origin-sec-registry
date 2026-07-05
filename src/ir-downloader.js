/**
 * IR Downloader — Scrape, Download, Hash, and Sign All IR Content
 *
 * Two-stage pipeline:
 *   Stage 1: Headless Chrome visits IR pages, renders JS, discovers real links
 *   Stage 2: Downloads every transcript PDF and press release, hashes and stores
 *
 * Identity chain:
 *   SSL/DNS snapshot (domain identity at capture time)
 *     → Downloaded PDF/HTML content (SHA-384 hash = anchor artifact)
 *       → Extracted JSON + MD (leaves linking back to content hash)
 *
 * The company publishes content on their IR page.
 * We capture it with identity proof. We never modify it.
 * "The PDF is the evidence."
 *
 * Usage:
 *   node src/ir-downloader.js NVDA          # scrape + download for NVIDIA
 *   node src/ir-downloader.js NVDA INTC     # multiple companies
 *   node src/ir-downloader.js               # all 25+ configured companies
 *   node src/ir-downloader.js --list        # show what we'd scrape without doing it
 *
 * AI cost: $0. This is all local code — Puppeteer + fetch. No API calls.
 */
import 'dotenv/config';
import puppeteerExtra from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
puppeteerExtra.use(StealthPlugin());
const puppeteer = puppeteerExtra;
import { createHash } from 'crypto';
import { writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync } from 'fs';
import { join, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import https from 'https';
import tls from 'tls';
import dns from 'dns/promises';
import db from './db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const IR_DIR = join(__dirname, '..', 'data', 'ir');
const TRANSCRIPTS_DIR = join(IR_DIR, 'transcripts');
const PR_DIR = join(IR_DIR, 'press-releases');
const SNAPSHOTS_DIR = join(IR_DIR, 'snapshots');
const DOWNLOADS_DIR = join(IR_DIR, 'downloads'); // raw downloaded content

// Ensure dirs exist
[TRANSCRIPTS_DIR, PR_DIR, SNAPSHOTS_DIR, DOWNLOADS_DIR].forEach(d => mkdirSync(d, { recursive: true }));

// Chrome executable path
const CHROME_PATH = process.env.CHROME_PATH
  || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

// ============================================================
// Known IR page configurations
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
  KR: { domain: 'ir.kroger.com', ir: 'https://ir.kroger.com/financials/quarterly-results/default.aspx', events: 'https://ir.kroger.com/events-and-presentations/default.aspx' },
};

// ============================================================
// Capture SSL Certificate (same as ir-scraper.js)
// ============================================================
async function captureSSL(domain) {
  return new Promise((resolve) => {
    const socket = tls.connect(443, domain, { servername: domain }, () => {
      const cert = socket.getPeerCertificate();
      socket.end();
      if (!cert || !cert.subject) return resolve({ error: 'No certificate' });
      resolve({
        subject: { CN: cert.subject.CN, O: cert.subject.O },
        issuer: { CN: cert.issuer.CN, O: cert.issuer.O },
        valid_from: cert.valid_from,
        valid_to: cert.valid_to,
        fingerprint256: cert.fingerprint256,
        serial: cert.serialNumber,
        san: cert.subjectaltname,
      });
    });
    socket.setTimeout(10000);
    socket.on('timeout', () => { socket.destroy(); resolve({ error: 'timeout' }); });
    socket.on('error', (e) => resolve({ error: e.message }));
  });
}

async function captureDNS(domain) {
  const result = {};
  try { result.A = await dns.resolve4(domain); } catch { result.A = []; }
  try { result.AAAA = await dns.resolve6(domain); } catch { result.AAAA = []; }
  try { result.CNAME = await dns.resolveCname(domain); } catch { result.CNAME = []; }
  return result;
}

function hashBuffer(buf) {
  return createHash('sha384').update(buf).digest('hex');
}

function hashString(str) {
  return createHash('sha384').update(str).digest('hex');
}

// ============================================================
// Stage 1: Use Puppeteer to discover links on JS-rendered IR pages
// ============================================================
async function discoverLinks(browser, url, ticker) {
  console.log(`  [discover] ${url}`);
  const page = await browser.newPage();
  // Stealth plugin handles User-Agent — don't override it

  try {
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
    // Wait for lazy-loaded content + simulate scroll
    await new Promise(r => setTimeout(r, 3000));
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
    await new Promise(r => setTimeout(r, 1000));

    // Extract all links from the rendered DOM
    const links = await page.evaluate(() => {
      const anchors = Array.from(document.querySelectorAll('a[href]'));
      return anchors.map(a => ({
        href: a.href,
        text: (a.textContent || '').trim().substring(0, 200),
        title: a.title || '',
      }));
    });

    // Classify links
    const classified = {
      transcripts: [],
      press_releases: [],
      pdfs: [],
      events: [],
    };

    for (const link of links) {
      const href = link.href.toLowerCase();
      const text = link.text.toLowerCase();
      const combined = href + ' ' + text;

      // Skip internal navigation, anchors, JS
      if (href.startsWith('javascript:') || href.startsWith('mailto:') || href === '#') continue;
      if (href.includes('linkedin.com') || href.includes('twitter.com') || href.includes('facebook.com')) continue;

      // Skip audio/video files (too large, not parseable)
      if (href.endsWith('.wav') || href.endsWith('.mp3') || href.endsWith('.mp4')
          || href.endsWith('.webm') || href.endsWith('.m4a')) continue;

      // PDFs — always capture
      if (href.endsWith('.pdf') || href.includes('.pdf?')) {
        classified.pdfs.push({ url: link.href, text: link.text, type: 'pdf' });
      }

      // Transcripts — expanded keywords from manual site review (GM, ABBV, AMAT)
      if (combined.includes('transcript') || combined.includes('earnings call') ||
          combined.includes('earnings-call') || combined.includes('quarterly result') ||
          combined.includes('published script') || combined.includes('earnings script') ||
          combined.includes('call script') || combined.includes('prepared remarks') ||
          combined.includes('earnings presentation') || combined.includes('results snapshot')) {
        classified.transcripts.push({ url: link.href, text: link.text });
      }

      // Press releases
      if (combined.includes('press release') || combined.includes('press-release') ||
          combined.includes('news release') || combined.includes('news-release') ||
          (combined.includes('/news/') && !combined.includes('newsletter'))) {
        classified.press_releases.push({ url: link.href, text: link.text });
      }

      // Events / webcasts
      if (combined.includes('webcast') || combined.includes('event') ||
          combined.includes('conference') || combined.includes('presentation')) {
        classified.events.push({ url: link.href, text: link.text });
      }
    }

    // Deduplicate by URL
    for (const key of Object.keys(classified)) {
      const seen = new Set();
      classified[key] = classified[key].filter(item => {
        if (seen.has(item.url)) return false;
        seen.add(item.url);
        return true;
      });
    }

    console.log(`    Found: ${classified.transcripts.length} transcripts, ${classified.press_releases.length} PRs, ${classified.pdfs.length} PDFs, ${classified.events.length} events`);
    return classified;

  } catch (e) {
    console.log(`    ERROR: ${e.message}`);
    return { transcripts: [], press_releases: [], pdfs: [], events: [] };
  } finally {
    await page.close();
  }
}

// ============================================================
// Stage 2: Download content and hash it
// Tries plain fetch first, falls back to Puppeteer browser session
// for sites that require cookies (q4web static-files, etc.)
// ============================================================
async function downloadAndHash(url, destDir, filenamePrefix, browser = null) {
  console.log(`  [download] ${url}`);

  try {
    let resp;
    try {
      resp = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept': 'application/pdf, text/html, */*',
        },
        redirect: 'follow',
      });
    } catch (fetchErr) {
      // Plain fetch failed — try via Puppeteer browser session
      if (browser) {
        console.log(`    Retrying via browser session...`);
        const page = await browser.newPage();
        try {
          const response = await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
          if (response && response.ok()) {
            const buffer = Buffer.from(await response.buffer());
            const hash = hashBuffer(buffer);
            const contentType = response.headers()['content-type'] || '';
            const isPdf = contentType.includes('pdf') || buffer[0] === 0x25; // %PDF magic byte
            let ext = isPdf ? '.pdf' : '.html';
            let urlFilename = '';
            try { urlFilename = basename(new URL(url).pathname); } catch {}
            // Always ensure PDF extension for PDF content
            let filename = urlFilename && urlFilename.length > 3
              ? `${filenamePrefix}_${urlFilename}`
              : `${filenamePrefix}_${hash.substring(0, 12)}${ext}`;
            if (isPdf && !filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';
            const destPath = join(destDir, filename);
            if (existsSync(destPath) && hashBuffer(readFileSync(destPath)) === hash) {
              console.log(`    Already have (hash match): ${filename}`);
              await page.close();
              return { filename, path: destPath, hash, size: buffer.length, contentType, skipped: true };
            }
            writeFileSync(destPath, buffer);
            console.log(`    Saved via browser: ${filename} (${(buffer.length / 1024).toFixed(1)}KB)`);
            await page.close();
            return { filename, path: destPath, hash, size: buffer.length, contentType, skipped: false };
          }
        } catch (e2) {
          console.log(`    Browser download failed: ${e2.message?.substring(0, 80)}`);
        } finally {
          try { await page.close(); } catch {}
        }
        return null;
      }
      throw fetchErr;
    }

    if (!resp.ok) {
      console.log(`    HTTP ${resp.status} — skipping`);
      return null;
    }

    const contentType = resp.headers.get('content-type') || '';

    // Skip audio/video content types
    if (contentType.includes('audio/') || contentType.includes('video/')) {
      console.log(`    Skipping audio/video: ${contentType}`);
      return null;
    }

    // Check content-length before downloading (skip >50MB)
    const contentLength = parseInt(resp.headers.get('content-length') || '0');
    if (contentLength > 50 * 1024 * 1024) {
      console.log(`    Skipping large file: ${(contentLength / 1024 / 1024).toFixed(1)}MB`);
      return null;
    }

    const buffer = Buffer.from(await resp.arrayBuffer());

    // Double-check size after download
    if (buffer.length > 50 * 1024 * 1024) {
      console.log(`    Skipping large download: ${(buffer.length / 1024 / 1024).toFixed(1)}MB`);
      return null;
    }
    const hash = hashBuffer(buffer);

    // Determine filename
    const isPdf = contentType.includes('pdf') || url.toLowerCase().endsWith('.pdf') || url.toLowerCase().includes('.pdf?') || buffer[0] === 0x25;
    let ext = isPdf ? '.pdf' : '.html';

    // Try to get filename from URL
    let urlFilename = '';
    try {
      const urlPath = new URL(url).pathname;
      urlFilename = basename(urlPath);
    } catch {}

    let filename = urlFilename && urlFilename.length > 3
      ? `${filenamePrefix}_${urlFilename}`
      : `${filenamePrefix}_${hash.substring(0, 12)}${ext}`;
    // Always ensure PDF extension for PDF content
    if (isPdf && !filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    const destPath = join(destDir, filename);

    // Don't re-download if we already have this exact content
    if (existsSync(destPath)) {
      const existingHash = hashBuffer(readFileSync(destPath));
      if (existingHash === hash) {
        console.log(`    Already have (hash match): ${filename}`);
        return { filename, path: destPath, hash, size: buffer.length, contentType, skipped: true };
      }
    }

    writeFileSync(destPath, buffer);
    console.log(`    Saved: ${filename} (${(buffer.length / 1024).toFixed(1)}KB, ${ext})`);

    return { filename, path: destPath, hash, size: buffer.length, contentType, skipped: false };

  } catch (e) {
    console.log(`    ERROR downloading: ${e.message}`);
    return null;
  }
}

// ============================================================
// Build identity snapshot for a domain
// ============================================================
async function captureIdentity(domain, ticker) {
  console.log(`  [identity] ${domain}`);
  const [ssl, dnsRecords] = await Promise.all([
    captureSSL(domain),
    captureDNS(domain),
  ]);

  const snapshot = {
    domain,
    ticker,
    captured_at: new Date().toISOString(),
    ssl_certificate: ssl,
    dns_records: dnsRecords,
    origin_note: 'SSL certificate and DNS records captured at scrape time as identity proof.',
  };

  const snapshotPath = join(SNAPSHOTS_DIR, `${ticker}_${new Date().toISOString().split('T')[0]}.json`);
  writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2));

  console.log(`    SSL: ${ssl.subject?.O || ssl.subject?.CN || ssl.error || 'unknown'}`);
  console.log(`    IPs: ${(dnsRecords.A || []).join(', ') || 'none'}`);

  return { path: snapshotPath, data: snapshot, hash: hashString(JSON.stringify(snapshot)) };
}

// ============================================================
// Load discovered IR sites from fortune500.json
// ============================================================
// Load manual IR site overrides
let MANUAL_IR_SITES = {};
try {
  const manual = await import('./ir-manual-sites.js');
  MANUAL_IR_SITES = manual.MANUAL_IR_SITES || {};
} catch {}

function getIRConfig(ticker) {
  // Priority 1: ir_site_registry DB (single source of truth from harvest recipes)
  try {
    const dbSite = db.prepare('SELECT * FROM ir_site_registry WHERE ticker = ?').get(ticker);
    if (dbSite?.ir_landing_url) {
      return {
        domain: dbSite.ir_domain,
        ir: dbSite.ir_landing_url,
        events: dbSite.ir_quarterly_url || dbSite.ir_events_url,
        fromDB: true,
      };
    }
  } catch {}

  // Priority 2: Hardcoded sites
  if (IR_SITES[ticker]) return IR_SITES[ticker];

  // Priority 3: Manual overrides
  if (MANUAL_IR_SITES[ticker]) return MANUAL_IR_SITES[ticker];

  // Priority 4: fortune500.json
  const f500Path = join(__dirname, '..', 'data', 'fortune500.json');
  if (existsSync(f500Path)) {
    try {
      const f500 = JSON.parse(readFileSync(f500Path, 'utf8'));
      const discovered = f500.discovered?.[ticker];
      if (discovered?.status === 'discovered' && discovered.ir_url) {
        const domain = new URL(discovered.ir_url).hostname;
        return { domain, ir: discovered.ir_url };
      }
    } catch {}
  }

  return null;
}

// ============================================================
// Main: Scrape a single company's IR content
// ============================================================
async function scrapeCompany(browser, ticker) {
  const config = getIRConfig(ticker);
  if (!config) {
    console.log(`  No IR site configured for ${ticker}`);
    return null;
  }

  console.log(`\n${'='.repeat(60)}`);
  console.log(`${ticker} — ${config.domain}`);
  console.log('='.repeat(60));

  const result = {
    ticker,
    domain: config.domain,
    identity: null,
    transcripts: { discovered: 0, downloaded: 0, files: [] },
    press_releases: { discovered: 0, downloaded: 0, files: [] },
    pdfs: { discovered: 0, downloaded: 0, files: [] },
  };

  // Step 1: Capture identity snapshot
  result.identity = await captureIdentity(config.domain, ticker);

  // Step 2: Discover links — start at root/landing, then sub-pages
  const allLinks = { transcripts: [], press_releases: [], pdfs: [], events: [] };

  // Build page list: root URL first, then specific sub-pages
  const rootUrl = config.ir?.replace(/\/[^/]*$/, '/') || `https://${config.domain}/`;
  const pages = new Set([config.ir, config.events, rootUrl].filter(Boolean));

  for (const pageUrl of pages) {
    const links = await discoverLinks(browser, pageUrl, ticker);
    for (const key of Object.keys(allLinks)) {
      allLinks[key].push(...(links[key] || []));
    }
    // Rate limit between pages
    await new Promise(r => setTimeout(r, 2000));

    // If landing page found sub-pages with "quarterly" or "earnings" in the URL, visit those too
    if (pageUrl === config.ir || pageUrl === rootUrl) {
      const irSubPages = (links.events || [])
        .filter(e => e.url.includes('quarterly') || e.url.includes('earnings') || e.url.includes('financial'))
        .map(e => e.url)
        .filter(u => !pages.has(u))
        .slice(0, 3); // max 3 sub-pages
      for (const subUrl of irSubPages) {
        pages.add(subUrl);
        console.log(`  [sub-page] ${subUrl}`);
        const subLinks = await discoverLinks(browser, subUrl, ticker);
        for (const key of Object.keys(allLinks)) {
          allLinks[key].push(...(subLinks[key] || []));
        }
        await new Promise(r => setTimeout(r, 2000));
      }
    }
  }

  // Deduplicate across pages
  for (const key of Object.keys(allLinks)) {
    const seen = new Set();
    allLinks[key] = allLinks[key].filter(item => {
      if (seen.has(item.url)) return false;
      seen.add(item.url);
      return true;
    });
  }

  console.log(`\n  Total discovered: ${allLinks.transcripts.length} transcripts, ${allLinks.press_releases.length} PRs, ${allLinks.pdfs.length} PDFs`);

  // Step 3: Download transcript content (PDFs and pages)
  const transcriptUrls = [
    ...allLinks.transcripts,
    ...allLinks.pdfs.filter(p => {
      const combined = (p.url + ' ' + p.text).toLowerCase();
      return combined.includes('transcript') || combined.includes('earnings') || combined.includes('quarterly');
    }),
  ];

  // Deduplicate
  const seenTranscriptUrls = new Set();
  const uniqueTranscripts = transcriptUrls.filter(t => {
    if (seenTranscriptUrls.has(t.url)) return false;
    seenTranscriptUrls.add(t.url);
    return true;
  });

  result.transcripts.discovered = uniqueTranscripts.length;
  console.log(`\n  Downloading ${uniqueTranscripts.length} transcript(s)...`);

  for (const t of uniqueTranscripts) {
    const dl = await downloadAndHash(t.url, TRANSCRIPTS_DIR, ticker, browser);
    if (dl) {
      result.transcripts.downloaded++;
      result.transcripts.files.push({
        ...dl,
        source_url: t.url,
        link_text: t.text,
        identity_snapshot_hash: result.identity.hash,
      });
    }
    await new Promise(r => setTimeout(r, 1000));
  }

  // Step 4: Download press releases
  // Only follow direct PR links (not listing pages)
  const prUrls = allLinks.press_releases.filter(pr => {
    const href = pr.url.toLowerCase();
    // Skip listing/index pages, pagination, RSS — only get individual PRs
    return !href.endsWith('/press-releases') && !href.endsWith('/news-releases')
      && !href.endsWith('/press-releases/') && !href.endsWith('/news-releases/')
      && !href.includes('rss') && !href.includes('email-alert')
      && !href.includes('?page=') && !href.includes('&page=');
  }).slice(0, 20); // Cap at 20 most recent PRs per company

  result.press_releases.discovered = prUrls.length;
  console.log(`\n  Downloading ${prUrls.length} press release(s)...`);

  for (const pr of prUrls) {
    const dl = await downloadAndHash(pr.url, PR_DIR, ticker, browser);
    if (dl) {
      result.press_releases.downloaded++;
      result.press_releases.files.push({
        ...dl,
        source_url: pr.url,
        link_text: pr.text,
        identity_snapshot_hash: result.identity.hash,
      });
    }
    await new Promise(r => setTimeout(r, 1000));
  }

  // Step 5: Download any other PDFs found (annual reports, presentations, etc.)
  const otherPdfs = allLinks.pdfs.filter(p => !seenTranscriptUrls.has(p.url)).slice(0, 10);
  result.pdfs.discovered = otherPdfs.length;

  if (otherPdfs.length > 0) {
    console.log(`\n  Downloading ${otherPdfs.length} other PDF(s)...`);
    for (const p of otherPdfs) {
      const dl = await downloadAndHash(p.url, DOWNLOADS_DIR, ticker, browser);
      if (dl) {
        result.pdfs.downloaded++;
        result.pdfs.files.push({
          ...dl,
          source_url: p.url,
          link_text: p.text,
          identity_snapshot_hash: result.identity.hash,
        });
      }
      await new Promise(r => setTimeout(r, 1000));
    }
  }

  // Save scan result
  const scanPath = join(IR_DIR, `${ticker}_ir_download.json`);
  writeFileSync(scanPath, JSON.stringify(result, null, 2));

  // Update IR Site Registry — remember where we looked and what we found
  try {
    const company = db.prepare('SELECT cik, name FROM companies WHERE UPPER(ticker) = ?').get(ticker);
    const ssl = result.identity?.data?.ssl_certificate;
    const transcripts = result.transcripts?.downloaded || 0;
    const prs = result.press_releases?.downloaded || 0;

    let difficulty = 'impossible', reason = 'No downloadable content found';
    if (transcripts > 5) { difficulty = 'easy'; reason = 'Transcript PDFs directly on IR page'; }
    else if (transcripts > 0) { difficulty = 'moderate'; reason = 'Some transcripts found'; }
    else if (prs > 0) { difficulty = 'hard'; reason = 'Press releases only, no transcript PDFs'; }

    db.prepare(`
      INSERT INTO ir_site_registry (
        ticker, cik, company_name, ir_domain, ir_landing_url,
        discovery_method, discovery_date,
        has_transcript_pdfs, has_press_releases,
        transcript_count, pr_count,
        difficulty, difficulty_reason,
        ssl_org, ssl_cn,
        last_scraped, last_scrape_status, total_scrapes
      ) VALUES (?, ?, ?, ?, ?, 'scraper', date('now'), ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, 1)
      ON CONFLICT(ticker) DO UPDATE SET
        ir_domain = excluded.ir_domain,
        has_transcript_pdfs = MAX(ir_site_registry.has_transcript_pdfs, excluded.has_transcript_pdfs),
        has_press_releases = MAX(ir_site_registry.has_press_releases, excluded.has_press_releases),
        transcript_count = MAX(ir_site_registry.transcript_count, excluded.transcript_count),
        pr_count = MAX(ir_site_registry.pr_count, excluded.pr_count),
        difficulty = excluded.difficulty,
        difficulty_reason = excluded.difficulty_reason,
        ssl_org = COALESCE(excluded.ssl_org, ir_site_registry.ssl_org),
        ssl_cn = COALESCE(excluded.ssl_cn, ir_site_registry.ssl_cn),
        last_scraped = datetime('now'),
        last_scrape_status = excluded.last_scrape_status,
        total_scrapes = ir_site_registry.total_scrapes + 1,
        updated_at = datetime('now')
    `).run(
      ticker, company?.cik, company?.name, config.domain, config.ir,
      transcripts > 0 ? 1 : 0, prs > 0 ? 1 : 0,
      transcripts, prs,
      difficulty, reason,
      ssl?.subject?.O || null, ssl?.subject?.CN || null,
      transcripts > 0 ? 'success' : (prs > 0 ? 'partial' : 'no_content')
    );
  } catch (e) {
    // Don't fail the scrape if registry update fails
  }

  // Summary
  console.log(`\n  ${ticker} Summary:`);
  console.log(`    Identity: ${config.domain} (SSL: ${result.identity.data.ssl_certificate?.subject?.CN || 'unknown'})`);
  console.log(`    Transcripts: ${result.transcripts.downloaded} downloaded of ${result.transcripts.discovered} found`);
  console.log(`    Press Releases: ${result.press_releases.downloaded} downloaded of ${result.press_releases.discovered} found`);
  console.log(`    Other PDFs: ${result.pdfs.downloaded} downloaded of ${result.pdfs.discovered} found`);

  return result;
}

// ============================================================
// Main
// ============================================================
async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--list')) {
    console.log('Configured IR sites:');
    for (const [ticker, config] of Object.entries(IR_SITES)) {
      console.log(`  ${ticker.padEnd(6)} ${config.domain.padEnd(45)} ${config.ir}`);
    }
    console.log(`\nTotal: ${Object.keys(IR_SITES).length} companies`);
    console.log('Run without --list to scrape.');
    return;
  }

  const tickers = args.length > 0
    ? args.map(t => t.toUpperCase())
    : Object.keys(IR_SITES);

  console.log('Origin IR Downloader — Scrape, Download, Hash, Sign');
  console.log('AI cost: $0 (all local code, no API calls)');
  console.log(`Companies: ${tickers.length}`);
  console.log(`Chrome: ${CHROME_PATH}`);
  console.log();

  // Launch browser
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu', '--window-size=1920,1080'],
    defaultViewport: { width: 1920, height: 1080 },
  });

  const results = [];
  let success = 0;

  for (const ticker of tickers) {
    try {
      const result = await scrapeCompany(browser, ticker);
      if (result) {
        results.push(result);
        success++;
      }
    } catch (e) {
      console.error(`  FATAL for ${ticker}: ${e.message}`);
    }
  }

  await browser.close();

  // Grand summary
  console.log('\n' + '='.repeat(60));
  console.log('IR DOWNLOAD COMPLETE');
  console.log('='.repeat(60));
  console.log(`Companies scraped: ${success} of ${tickers.length}`);

  let totalTranscripts = 0, totalPRs = 0, totalPDFs = 0;
  for (const r of results) {
    totalTranscripts += r.transcripts.downloaded;
    totalPRs += r.press_releases.downloaded;
    totalPDFs += r.pdfs.downloaded;
  }

  console.log(`Total transcripts downloaded: ${totalTranscripts}`);
  console.log(`Total press releases downloaded: ${totalPRs}`);
  console.log(`Total other PDFs downloaded: ${totalPDFs}`);
  console.log(`\nAll content hashed (SHA-384) and linked to SSL/DNS identity snapshots.`);
  console.log(`Run 'npm run transcripts' to extract facts from downloaded transcripts.`);
  console.log(`\n"The PDF is the evidence. Keep the chain alive."`);
}

main().catch(e => {
  console.error('Fatal:', e);
  process.exit(1);
});
