/**
 * SEC EDGAR Puller
 *
 * Strategy:
 *   1. Download company_tickers.json (all tickers → CIK mapping)
 *   2. For each company, call submissions API (one call = entire filing history)
 *   3. Store company identity + filing index in database
 *   4. Download raw filing content for extraction (separate step)
 *
 * Rate limit: 10 req/sec (SEC policy), we use 8/sec with politeness
 * User-Agent: Required, must include company name + contact
 *
 * The submissions API returns:
 *   - Company metadata (name, SIC, state, fiscal year)
 *   - Complete filing history (accession, dates, form types)
 *   - acceptanceDateTime to the SECOND (the nonce)
 *   - filmNumber (global sequence across all filers)
 *   - fileNumber (persistent per company)
 */
import db from './db.js';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const RAW_DIR = join(DATA_DIR, 'raw');
mkdirSync(RAW_DIR, { recursive: true });

const USER_AGENT = 'Rootz Corp research@rootz.global';
const RATE_LIMIT_MS = 125; // 8 req/sec (under 10/sec limit)

// ============================================================
// Rate-limited fetch
// ============================================================
let lastRequestTime = 0;

async function secFetch(url) {
  const now = Date.now();
  const elapsed = now - lastRequestTime;
  if (elapsed < RATE_LIMIT_MS) {
    await new Promise(r => setTimeout(r, RATE_LIMIT_MS - elapsed));
  }
  lastRequestTime = Date.now();

  const resp = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept': 'application/json,text/plain,*/*',
    }
  });

  if (resp.status === 429) {
    console.log('  Rate limited! Waiting 30 seconds...');
    await new Promise(r => setTimeout(r, 30000));
    return secFetch(url);
  }

  if (!resp.ok) {
    throw new Error(`SEC returned ${resp.status} for ${url}`);
  }

  return resp;
}

// ============================================================
// Step 1: Download company tickers mapping
// ============================================================
async function downloadTickers() {
  const tickerFile = join(DATA_DIR, 'company_tickers.json');

  if (existsSync(tickerFile)) {
    const age = Date.now() - new Date(readFileSync(tickerFile).toString().substring(0, 1) === '{' ? 0 : 0).getTime();
    console.log('  company_tickers.json exists, using cached version');
    return JSON.parse(readFileSync(tickerFile, 'utf-8'));
  }

  console.log('  Downloading company_tickers.json from SEC...');
  const resp = await secFetch('https://www.sec.gov/files/company_tickers.json');
  const data = await resp.json();
  writeFileSync(tickerFile, JSON.stringify(data, null, 2));
  console.log(`  Downloaded: ${Object.keys(data).length} companies`);
  return data;
}

// ============================================================
// Step 2: Get submissions for a company (entire filing history)
// ============================================================
async function getSubmissions(cik) {
  const paddedCik = cik.toString().padStart(10, '0');
  const url = `https://data.sec.gov/submissions/CIK${paddedCik}.json`;

  try {
    const resp = await secFetch(url);
    return await resp.json();
  } catch (e) {
    console.error(`  Failed to get submissions for CIK ${cik}: ${e.message}`);
    return null;
  }
}

// ============================================================
// Step 3: Parse accession number for provenance
// ============================================================
function parseAccession(accession) {
  // Format: XXXXXXXXXX-YY-ZZZZZZ
  const parts = accession.split('-');
  if (parts.length !== 3) return {};
  return {
    agentCik: parts[0],
    year: parts[1].length === 2 ? (parseInt(parts[1]) > 90 ? '19' + parts[1] : '20' + parts[1]) : parts[1],
    sequence: parts[2], // The nonce — monotonic within this agent
  };
}

// ============================================================
// Step 4: Ingest a company from submissions API
// ============================================================
const upsertCompany = db.prepare(`
  INSERT INTO companies (cik, name, ticker, exchange, sic, sic_description,
    state_incorporation, fiscal_year_end, status, tags)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(cik) DO UPDATE SET
    name = excluded.name,
    sic = excluded.sic,
    sic_description = excluded.sic_description,
    updated_at = datetime('now')
`);

const upsertFiling = db.prepare(`
  INSERT INTO filings (
    cik, form_type, period_ending, filed_date, acceptance_datetime,
    accession, filing_agent_cik, file_number, film_number,
    edgar_url, document_count, total_size, is_xbrl, is_inline_xbrl,
    pem_signed, pem_originator, extraction_status
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(accession) DO NOTHING
`);

function ingestCompany(data) {
  const cik = data.cik.toString().padStart(10, '0');
  const tickers = data.tickers || [];
  const exchanges = data.exchanges || [];

  // Insert company
  upsertCompany.run(
    cik,
    data.name,
    tickers[0] || null,
    exchanges[0] || null,
    data.sic || null,
    data.sicDescription || null,
    data.stateOfIncorporation || null,
    data.fiscalYearEnd || null,
    tickers.length > 0 ? 'active' : 'inactive',
    JSON.stringify([])
  );

  // Insert filings from recent
  const recent = data.filings?.recent || {};
  const count = recent.accessionNumber?.length || 0;

  let inserted = 0;
  for (let i = 0; i < count; i++) {
    const accession = recent.accessionNumber[i];
    const parsed = parseAccession(accession);
    const formType = recent.form[i];

    // Only index substantive filings
    const interestingForms = ['10-K', '10-K/A', '10-Q', '10-Q/A', '8-K', '8-K/A',
      'S-1', 'S-1/A', 'S-3', 'S-3/A', '424B1', '424B5', 'DEF 14A', '20-F', '6-K'];
    if (!interestingForms.includes(formType)) continue;

    const accessionClean = accession.replace(/-/g, '');

    try {
      upsertFiling.run(
        cik,
        formType,
        recent.reportDate?.[i] || null,
        recent.filingDate[i],
        recent.acceptanceDateTime?.[i] || null,
        accession,
        parsed.agentCik || null,
        recent.fileNumber?.[i] || null,
        recent.filmNumber?.[i] || null,
        `https://www.sec.gov/Archives/edgar/data/${parseInt(cik)}/${accessionClean}/`,
        null, // document count
        recent.size?.[i] || null,
        recent.isXBRL?.[i] ? 1 : 0,
        recent.isInlineXBRL?.[i] ? 1 : 0,
        1, // pem_signed (all EDGAR filings are)
        'webmaster@www.sec.gov',
        'pending'
      );
      inserted++;
    } catch (e) {
      // Duplicate accession, skip
    }
  }

  return { cik, name: data.name, totalFilings: count, indexedFilings: inserted };
}

// ============================================================
// Main
// ============================================================
async function main() {
  const args = process.argv.slice(2);
  const mode = args[0] || 'sample';

  console.log('SEC AI Registry — EDGAR Puller');
  console.log(`Mode: ${mode}`);
  console.log(`User-Agent: ${USER_AGENT}`);
  console.log(`Rate limit: ${1000 / RATE_LIMIT_MS} req/sec`);
  console.log();

  if (mode === 'single') {
    // Pull a single company by ticker or CIK
    const target = args[1];
    if (!target) {
      console.error('Usage: node puller.js single <TICKER or CIK>');
      process.exit(1);
    }

    // Look up CIK from ticker if needed
    let cik = target;
    if (!/^\d+$/.test(target)) {
      const tickers = await downloadTickers();
      const entry = Object.values(tickers).find(t => t.ticker === target.toUpperCase());
      if (!entry) {
        console.error(`Ticker ${target} not found in SEC database`);
        process.exit(1);
      }
      cik = entry.cik_str;
      console.log(`Resolved ${target} → CIK ${cik}`);
    }

    console.log(`Fetching submissions for CIK ${cik}...`);
    const data = await getSubmissions(cik);
    if (!data) process.exit(1);

    const result = ingestCompany(data);
    console.log(`\nIngested: ${result.name}`);
    console.log(`  CIK: ${result.cik}`);
    console.log(`  Total filings: ${result.totalFilings}`);
    console.log(`  Indexed (substantive): ${result.indexedFilings}`);

  } else if (mode === 'sample') {
    // Pull a sample of well-known companies to bootstrap
    const sampleTickers = [
      'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META',  // big tech
      'INTC', 'AMD', 'NVDA',                       // chips (TCG relevant)
      'IBM', 'HPQ', 'HPE', 'DELL',                 // enterprise (TCPA founders/partners)
      'CRM', 'ORCL', 'SAP',                        // enterprise software
      'JPM', 'GS', 'MS', 'BAC',                    // finance
      'COIN', 'SQ', 'PYPL',                        // fintech/crypto
      'TSLA', 'F', 'GM',                           // auto
    ];

    console.log(`Pulling ${sampleTickers.length} sample companies...\n`);
    const tickers = await downloadTickers();

    let success = 0;
    let failed = 0;

    for (const ticker of sampleTickers) {
      const entry = Object.values(tickers).find(t => t.ticker === ticker);
      if (!entry) {
        console.log(`  SKIP: ${ticker} not found in SEC database`);
        failed++;
        continue;
      }

      try {
        const data = await getSubmissions(entry.cik_str);
        if (data) {
          const result = ingestCompany(data);
          console.log(`  OK: ${result.name} (${ticker}) — ${result.indexedFilings} filings indexed`);
          success++;
        } else {
          failed++;
        }
      } catch (e) {
        console.log(`  FAIL: ${ticker} — ${e.message}`);
        failed++;
      }
    }

    console.log(`\nComplete: ${success} ingested, ${failed} failed`);

  } else if (mode === 'all') {
    // Pull ALL companies from company_tickers.json
    const tickers = await downloadTickers();
    const companies = Object.values(tickers);
    console.log(`Total companies to process: ${companies.length}`);
    console.log(`Estimated time: ${Math.ceil(companies.length / 8 / 60)} minutes\n`);

    let success = 0;
    let failed = 0;

    for (let i = 0; i < companies.length; i++) {
      const entry = companies[i];
      try {
        const data = await getSubmissions(entry.cik_str);
        if (data) {
          const result = ingestCompany(data);
          success++;
          if (success % 100 === 0) {
            console.log(`  Progress: ${success}/${companies.length} (${Math.round(success/companies.length*100)}%) — latest: ${result.name}`);
          }
        } else {
          failed++;
        }
      } catch (e) {
        failed++;
      }
    }

    console.log(`\nComplete: ${success} ingested, ${failed} failed out of ${companies.length}`);
  }

  // Print summary
  const stats = {
    companies: db.prepare('SELECT COUNT(*) as n FROM companies').get().n,
    filings: db.prepare('SELECT COUNT(*) as n FROM filings').get().n,
    pending: db.prepare("SELECT COUNT(*) as n FROM filings WHERE extraction_status = 'pending'").get().n,
  };
  console.log(`\n=== Registry Status ===`);
  console.log(`Companies: ${stats.companies}`);
  console.log(`Filings indexed: ${stats.filings}`);
  console.log(`Pending extraction: ${stats.pending}`);
}

main().catch(e => {
  console.error('Fatal error:', e);
  process.exit(1);
});
