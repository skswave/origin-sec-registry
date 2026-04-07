/**
 * Daily Update — runs via cron on the server
 *
 * 1. Check SEC EDGAR for new filings (last 24 hours)
 * 2. Download and index any new filings
 * 3. Re-extract companies that got new 10-K filings
 * 4. Log results
 *
 * Cron: 0 6 * * * (6am UTC daily)
 */
import 'dotenv/config';
import db from './db.js';
import { writeFileSync, appendFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOG_DIR = join(__dirname, '..', 'data', 'logs');
mkdirSync(LOG_DIR, { recursive: true });

const USER_AGENT = 'Rootz Corp research@rootz.global';
const RATE_LIMIT_MS = 150;
let lastRequestTime = 0;

async function secFetch(url) {
  const now = Date.now();
  const elapsed = now - lastRequestTime;
  if (elapsed < RATE_LIMIT_MS) {
    await new Promise(r => setTimeout(r, RATE_LIMIT_MS - elapsed));
  }
  lastRequestTime = Date.now();
  const resp = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (resp.status === 429) {
    await new Promise(r => setTimeout(r, 30000));
    return secFetch(url);
  }
  if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
  return resp;
}

function log(msg) {
  const ts = new Date().toISOString();
  const line = `${ts} ${msg}`;
  console.log(line);
  const logFile = join(LOG_DIR, `daily-${new Date().toISOString().split('T')[0]}.log`);
  appendFileSync(logFile, line + '\n');
}

async function main() {
  log('=== Daily Update Started ===');

  // Step 1: Get list of companies we track
  const companies = db.prepare('SELECT cik, ticker, name FROM companies WHERE ticker IS NOT NULL LIMIT 500').all();
  log(`Companies to check: ${companies.length}`);

  // Step 2: For each company, check for new filings via submissions API
  let newFilings = 0;
  let updatedCompanies = 0;
  const companiesNeedingExtraction = [];

  for (const company of companies) {
    try {
      const paddedCik = company.cik.padStart(10, '0');
      const resp = await secFetch(`https://data.sec.gov/submissions/CIK${paddedCik}.json`);
      const data = await resp.json();

      const recent = data.filings?.recent || {};
      const accessions = recent.accessionNumber || [];
      const forms = recent.form || [];
      const dates = recent.filingDate || [];
      const acceptances = recent.acceptanceDateTime || [];
      const fileNumbers = recent.fileNumber || [];
      const filmNumbers = recent.filmNumber || [];
      const sizes = recent.size || [];
      const isXbrl = recent.isXBRL || [];

      // Only check recent filings (last 7 days for safety)
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 7);
      const cutoffStr = cutoff.toISOString().split('T')[0];

      let companyNew = 0;
      for (let i = 0; i < accessions.length; i++) {
        if (dates[i] < cutoffStr) continue;

        const formType = forms[i];
        const interestingForms = ['10-K', '10-K/A', '10-Q', '10-Q/A', '8-K', '8-K/A'];
        if (!interestingForms.includes(formType)) continue;

        // Check if we already have this filing
        const existing = db.prepare('SELECT id FROM filings WHERE accession = ?').get(accessions[i]);
        if (existing) continue;

        // New filing — insert it
        const accessionClean = accessions[i].replace(/-/g, '');
        const agentCik = accessions[i].split('-')[0];

        db.prepare(`
          INSERT OR IGNORE INTO filings (cik, form_type, period_ending, filed_date, acceptance_datetime,
            accession, filing_agent_cik, file_number, film_number,
            edgar_url, total_size, is_xbrl, pem_signed, pem_originator, extraction_status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'webmaster@www.sec.gov', 'pending')
        `).run(
          company.cik, formType,
          recent.reportDate?.[i] || null, dates[i], acceptances?.[i] || null,
          accessions[i], agentCik,
          fileNumbers?.[i] || null, filmNumbers?.[i] || null,
          `https://www.sec.gov/Archives/edgar/data/${parseInt(company.cik)}/${accessionClean}/`,
          sizes?.[i] || null, isXbrl?.[i] ? 1 : 0
        );

        companyNew++;
        newFilings++;

        // If it's a 10-K, queue for extraction
        if (formType === '10-K') {
          companiesNeedingExtraction.push(company.ticker);
        }
      }

      if (companyNew > 0) {
        updatedCompanies++;
        log(`  ${company.ticker}: ${companyNew} new filings`);
      }
    } catch (e) {
      // Don't fail the whole run for one company
    }
  }

  log(`New filings found: ${newFilings} across ${updatedCompanies} companies`);

  // Step 3: Extract any companies with new 10-Ks (if API key available)
  if (companiesNeedingExtraction.length > 0 && process.env.ANTHROPIC_API_KEY) {
    log(`Companies needing extraction: ${companiesNeedingExtraction.join(', ')}`);
    // Import extractor dynamically
    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);

    for (const ticker of companiesNeedingExtraction) {
      try {
        log(`  Extracting ${ticker}...`);
        const { stdout } = await execAsync(
          `cd /var/www/origin.rootz.global && node src/extractor.js ${ticker}`,
          { timeout: 60000, env: { ...process.env } }
        );
        log(`  ${ticker}: done`);
      } catch (e) {
        log(`  ${ticker}: extraction failed — ${e.message}`);
      }
    }
  }

  // Step 4: Summary
  const stats = {
    companies: db.prepare('SELECT COUNT(*) as n FROM companies').get().n,
    filings: db.prepare('SELECT COUNT(*) as n FROM filings').get().n,
    profiles: db.prepare("SELECT COUNT(*) as n FROM companies WHERE summary IS NOT NULL").get().n,
    queries_24h: db.prepare("SELECT COUNT(*) as n FROM agent_access_log WHERE created_at > datetime('now', '-1 day')").get().n,
  };

  log(`=== Daily Update Complete ===`);
  log(`Companies: ${stats.companies} | Filings: ${stats.filings} | Profiles: ${stats.profiles} | Queries 24h: ${stats.queries_24h}`);
  log(`New filings: ${newFilings} | Extracted: ${companiesNeedingExtraction.length}`);
}

main().catch(e => {
  log(`FATAL: ${e.message}`);
  process.exit(1);
});
