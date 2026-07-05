/**
 * IR Scraper — Capture Transcripts and PR from Company Investor Relations Pages
 *
 * Since company websites don't sign their content, we capture
 * environmental identity proofs at time of scrape:
 *
 *   1. SSL Certificate — proves domain ownership (issuer, CN, validity, fingerprint)
 *   2. DNS Records — proves domain resolution (A, AAAA, CNAME, TXT, MX)
 *   3. HTTP Headers — server identity, cache headers, timestamps
 *   4. Content Hash — SHA-384 of the raw content captured
 *   5. Capture Timestamp — when we grabbed it
 *
 * Together these create an "identity snapshot" — not as strong as
 * SEC PEM signatures, but the best available origin proof when
 * the source doesn't sign their own content.
 *
 * Provenance chain:
 *   DNS+SSL snapshot (domain identity) → content hash (integrity) →
 *   Rootz wallet signature (extraction) → origin leaf (chain)
 */
import 'dotenv/config';
import { createHash } from 'crypto';
import { execSync } from 'child_process';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import https from 'https';
import tls from 'tls';
import dns from 'dns/promises';

const __dirname = dirname(fileURLToPath(import.meta.url));
const IR_DIR = join(__dirname, '..', 'data', 'ir');
mkdirSync(join(IR_DIR, 'transcripts'), { recursive: true });
mkdirSync(join(IR_DIR, 'press-releases'), { recursive: true });
mkdirSync(join(IR_DIR, 'snapshots'), { recursive: true });

// ============================================================
// Known IR page URLs for major companies
// ============================================================
const IR_SITES = {
  AAPL: { domain: 'investor.apple.com', paths: { events: '/investor-relations/', sec: '/sec-filings/' } },
  MSFT: { domain: 'www.microsoft.com', paths: { ir: '/en-us/Investor/', events: '/en-us/Investor/events/' } },
  GOOGL: { domain: 'abc.xyz', paths: { ir: '/investor/' } },
  AMZN: { domain: 'ir.aboutamazon.com', paths: { ir: '/', sec: '/sec-filings/' } },
  META: { domain: 'investor.fb.com', paths: { ir: '/', events: '/investor-events/' } },
  INTC: { domain: 'www.intc.com', paths: { ir: '/investor-relations/' } },
  IBM: { domain: 'www.ibm.com', paths: { ir: '/investor/' } },
  NVDA: { domain: 'investor.nvidia.com', paths: { ir: '/', sec: '/financial-info/sec-filings/', events: '/events-and-presentations/' } },
  TSLA: { domain: 'ir.tesla.com', paths: { ir: '/' } },
  AMD: { domain: 'ir.amd.com', paths: { ir: '/' } },
  JPM: { domain: 'www.jpmorganchase.com', paths: { ir: '/ir/' } },
  GS: { domain: 'www.goldmansachs.com', paths: { ir: '/investor-relations/' } },
  COIN: { domain: 'investor.coinbase.com', paths: { ir: '/' } },
  DELL: { domain: 'investors.delltechnologies.com', paths: { ir: '/' } },
  CRM: { domain: 'investor.salesforce.com', paths: { ir: '/' } },
  ORCL: { domain: 'www.oracle.com', paths: { ir: '/investor/' } },
  F: { domain: 'shareholder.ford.com', paths: { ir: '/' } },
  GM: { domain: 'investor.gm.com', paths: { ir: '/' } },
  BA: { domain: 'investors.boeing.com', paths: { ir: '/' } },
  KO: { domain: 'investors.coca-colacompany.com', paths: { ir: '/' } },
  PEP: { domain: 'www.pepsico.com', paths: { ir: '/investors/' } },
  WMT: { domain: 'stock.walmart.com', paths: { ir: '/' } },
  PYPL: { domain: 'investor.pypl.com', paths: { ir: '/' } },
  CRWD: { domain: 'ir.crowdstrike.com', paths: { ir: '/' } },
  PANW: { domain: 'investors.paloaltonetworks.com', paths: { ir: '/' } },
};

// ============================================================
// Capture SSL Certificate
// ============================================================
async function captureSSL(domain) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(443, domain, { servername: domain }, () => {
      const cert = socket.getPeerCertificate();
      socket.end();

      if (!cert || !cert.subject) {
        return resolve({ error: 'No certificate' });
      }

      resolve({
        subject: {
          CN: cert.subject.CN,
          O: cert.subject.O,
          L: cert.subject.L,
          ST: cert.subject.ST,
          C: cert.subject.C,
        },
        issuer: {
          CN: cert.issuer.CN,
          O: cert.issuer.O,
        },
        valid_from: cert.valid_from,
        valid_to: cert.valid_to,
        fingerprint: cert.fingerprint,
        fingerprint256: cert.fingerprint256,
        serial: cert.serialNumber,
        san: cert.subjectaltname, // Subject Alternative Names
      });
    });

    socket.setTimeout(10000);
    socket.on('timeout', () => { socket.destroy(); reject(new Error('SSL timeout')); });
    socket.on('error', (e) => resolve({ error: e.message }));
  });
}

// ============================================================
// Capture DNS Records
// ============================================================
async function captureDNS(domain) {
  const result = {};

  try { result.A = await dns.resolve4(domain); } catch (e) { result.A = []; }
  try { result.AAAA = await dns.resolve6(domain); } catch (e) { result.AAAA = []; }
  try { result.CNAME = await dns.resolveCname(domain); } catch (e) { result.CNAME = []; }
  try { result.TXT = (await dns.resolveTxt(domain)).map(r => r.join('')); } catch (e) { result.TXT = []; }
  try { result.MX = await dns.resolveMx(domain); } catch (e) { result.MX = []; }
  try { result.NS = await dns.resolveNs(domain); } catch (e) { result.NS = []; }

  return result;
}

// ============================================================
// Fetch page with identity capture
// ============================================================
async function fetchWithIdentity(url) {
  const urlObj = new URL(url);
  const domain = urlObj.hostname;

  console.log(`  Capturing identity for ${domain}...`);

  // Capture SSL + DNS in parallel
  const [ssl, dnsRecords] = await Promise.all([
    captureSSL(domain).catch(e => ({ error: e.message })),
    captureDNS(domain).catch(e => ({ error: e.message })),
  ]);

  console.log(`    SSL: ${ssl.subject?.O || ssl.subject?.CN || ssl.error || 'unknown'}`);
  console.log(`    DNS: ${(dnsRecords.A || []).join(', ') || 'no A records'}`);

  // Fetch the actual content
  console.log(`  Fetching ${url}...`);
  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'Rootz Origin Scraper/0.1 (research@rootz.global)',
      'Accept': 'text/html,application/xhtml+xml,*/*',
    },
    redirect: 'follow',
  });

  const headers = {};
  resp.headers.forEach((v, k) => { headers[k] = v; });

  const body = await resp.text();
  const contentHash = createHash('sha384').update(body).digest('hex');

  const captureTimestamp = new Date().toISOString();

  // Build the identity snapshot
  const snapshot = {
    url,
    domain,
    captured_at: captureTimestamp,
    http_status: resp.status,
    final_url: resp.url, // after redirects

    // Identity proofs
    ssl_certificate: ssl,
    dns_records: dnsRecords,
    http_headers: {
      server: headers['server'],
      'content-type': headers['content-type'],
      date: headers['date'],
      'last-modified': headers['last-modified'],
      etag: headers['etag'],
      'x-powered-by': headers['x-powered-by'],
      'strict-transport-security': headers['strict-transport-security'],
    },

    // Content integrity
    content_hash: contentHash,
    content_length: body.length,

    // Provenance
    origin_note: 'This content was captured from a website that does not sign its own content. '
      + 'SSL certificate and DNS records serve as circumstantial identity proof — '
      + 'they confirm the domain resolved to these IPs with this certificate at capture time. '
      + 'Content hash proves the captured text has not been altered since capture.',
  };

  return { body, snapshot, headers };
}

// ============================================================
// Extract links to transcripts and press releases from IR page
// ============================================================
function extractIRLinks(html, baseUrl) {
  const links = {
    transcripts: [],
    press_releases: [],
    sec_filings: [],
    events: [],
    other: [],
  };

  // Find all links
  const linkRegex = /href="([^"]+)"/gi;
  let match;
  while ((match = linkRegex.exec(html)) !== null) {
    let href = match[1];
    if (href.startsWith('/')) href = `https://${new URL(baseUrl).hostname}${href}`;
    if (href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:')) continue;

    const lower = href.toLowerCase();

    if (lower.includes('transcript') || lower.includes('earnings-call') || lower.includes('earnings_call')) {
      links.transcripts.push(href);
    } else if (lower.includes('press-release') || lower.includes('press_release') || lower.includes('news-release') || lower.includes('newsrelease')) {
      links.press_releases.push(href);
    } else if (lower.includes('sec-filing') || lower.includes('sec_filing') || lower.includes('edgar') || lower.includes('10-k') || lower.includes('10-q')) {
      links.sec_filings.push(href);
    } else if (lower.includes('event') || lower.includes('webcast') || lower.includes('conference')) {
      links.events.push(href);
    }
  }

  // Also look for text patterns near links
  const textPatterns = [
    { pattern: /(?:Q[1-4]\s*(?:FY)?\s*20\d{2}|(?:first|second|third|fourth)\s+quarter)\s*(?:20\d{2})?\s*(?:earnings|results)/gi, type: 'transcripts' },
    { pattern: /press\s+release|news\s+release/gi, type: 'press_releases' },
  ];

  return links;
}

// ============================================================
// Main: Scrape a company's IR page
// ============================================================
async function scrapeCompanyIR(ticker) {
  const irConfig = IR_SITES[ticker.toUpperCase()];
  if (!irConfig) {
    console.log(`  No IR site configured for ${ticker}`);
    return null;
  }

  console.log(`\n=== ${ticker} IR Scrape ===`);
  console.log(`  Domain: ${irConfig.domain}`);

  const results = {
    ticker,
    domain: irConfig.domain,
    pages_scraped: [],
    links_found: { transcripts: [], press_releases: [], sec_filings: [], events: [] },
    identity_snapshot: null,
  };

  // Scrape each configured path
  for (const [name, path] of Object.entries(irConfig.paths)) {
    const url = `https://${irConfig.domain}${path}`;
    console.log(`\n  Page: ${name} (${url})`);

    try {
      const { body, snapshot } = await fetchWithIdentity(url);

      // Save identity snapshot (first page only, SSL/DNS same for domain)
      if (!results.identity_snapshot) {
        results.identity_snapshot = snapshot;
        const snapshotPath = join(IR_DIR, 'snapshots', `${ticker}_${new Date().toISOString().split('T')[0]}.json`);
        writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2));
        console.log(`    Identity snapshot saved: ${snapshotPath}`);
      }

      // Extract links
      const links = extractIRLinks(body, url);
      console.log(`    Found: ${links.transcripts.length} transcripts, ${links.press_releases.length} PRs, ${links.sec_filings.length} SEC, ${links.events.length} events`);

      results.links_found.transcripts.push(...links.transcripts);
      results.links_found.press_releases.push(...links.press_releases);
      results.links_found.sec_filings.push(...links.sec_filings);
      results.links_found.events.push(...links.events);

      results.pages_scraped.push({
        name,
        url,
        status: snapshot.http_status,
        content_hash: snapshot.content_hash,
        content_length: body.length,
      });

      // Rate limit between pages
      await new Promise(r => setTimeout(r, 2000));

    } catch (e) {
      console.log(`    ERROR: ${e.message}`);
      results.pages_scraped.push({ name, url, error: e.message });
    }
  }

  // Deduplicate links
  for (const key of Object.keys(results.links_found)) {
    results.links_found[key] = [...new Set(results.links_found[key])];
  }

  // Summary
  console.log(`\n  Summary for ${ticker}:`);
  console.log(`    Pages scraped: ${results.pages_scraped.length}`);
  console.log(`    Transcript links: ${results.links_found.transcripts.length}`);
  console.log(`    Press release links: ${results.links_found.press_releases.length}`);
  console.log(`    SEC filing links: ${results.links_found.sec_filings.length}`);
  console.log(`    Event links: ${results.links_found.events.length}`);
  if (results.identity_snapshot) {
    const ssl = results.identity_snapshot.ssl_certificate;
    console.log(`    SSL: ${ssl.subject?.O || ssl.subject?.CN || 'unknown'} (${ssl.issuer?.O || 'unknown'})`);
    console.log(`    IPs: ${(results.identity_snapshot.dns_records?.A || []).join(', ')}`);
  }

  // Save full results
  const resultPath = join(IR_DIR, `${ticker}_ir_scan.json`);
  writeFileSync(resultPath, JSON.stringify(results, null, 2));

  return results;
}

// ============================================================
// Main
// ============================================================
async function main() {
  const args = process.argv.slice(2);
  let tickers;

  if (args.length > 0) {
    tickers = args.map(t => t.toUpperCase());
  } else {
    tickers = Object.keys(IR_SITES);
  }

  console.log('Origin IR Scraper — Capturing company investor relations data');
  console.log(`Companies: ${tickers.length}`);
  console.log(`Capturing: SSL certificates, DNS records, page content, links`);
  console.log();

  let success = 0;
  for (const ticker of tickers) {
    try {
      const result = await scrapeCompanyIR(ticker);
      if (result) success++;
    } catch (e) {
      console.log(`  FATAL for ${ticker}: ${e.message}`);
    }
  }

  console.log(`\n=== IR Scrape Complete ===`);
  console.log(`${success} of ${tickers.length} companies scraped`);
}

main().catch(e => {
  console.error('Fatal:', e);
  process.exit(1);
});
