/**
 * Fill Kroger (KR) data gaps:
 * 1. Download all 8 transcript PDFs from q4cdn
 * 2. Add Rob Quast to sales pipeline
 * 3. Update IR site registry with contact info
 */
import db from '../src/db.js';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { createHash } from 'crypto';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TRANSCRIPT_DIR = join(__dirname, '..', 'data', 'ir', 'transcripts');
mkdirSync(TRANSCRIPT_DIR, { recursive: true });

// All Kroger transcript PDFs from q4cdn
const TRANSCRIPTS = [
  { quarter: 'Q1', year: 2025, url: 'https://s202.q4cdn.com/463742399/files/doc_financials/2025/q1/CORRECTED-TRANSCRIPT-The-Kroger-Co-KR-US-Q1-2025-Earnings-Call-20-June-2025-10-00-AM-ET.pdf', date: '2025-06-20' },
  { quarter: 'Q2', year: 2025, url: 'https://s202.q4cdn.com/463742399/files/doc_financials/2025/q2/CORRECTED-TRANSCRIPT_-The-Kroger-Co-KR-US-Q2-2025-Earnings-Call-11-September-2025-10_00-AM-ET.pdf', date: '2025-09-11' },
  { quarter: 'Q3', year: 2025, url: 'https://s202.q4cdn.com/463742399/files/doc_financials/2025/q3/CORRECTED-TRANSCRIPT-The-Kroger-Co-KR-US-Q3-2025-Earnings-Call-4-December-2025-10-00-AM-ET.pdf', date: '2025-12-04' },
  { quarter: 'Q4', year: 2025, url: 'https://s202.q4cdn.com/463742399/files/doc_financials/2025/q4/CORRECTED-TRANSCRIPT-The-Kroger-Co-KR-US-Q4-2025-Earnings-Call-5-March-2026-8-00-AM-ET.pdf', date: '2026-03-05' },
];

// Also try 2024 quarters
const TRANSCRIPTS_2024 = [
  { quarter: 'Q1', year: 2024, url: 'https://s202.q4cdn.com/463742399/files/doc_financials/2024/q1/CORRECTED-TRANSCRIPT-The-Kroger-Co-KR-US-Q1-2024-Earnings-Call-20-June-2024-10-00-AM-ET.pdf', date: '2024-06-20' },
  { quarter: 'Q2', year: 2024, url: 'https://s202.q4cdn.com/463742399/files/doc_financials/2024/q2/CORRECTED-TRANSCRIPT-The-Kroger-Co-KR-US-Q2-2024-Earnings-Call-September-2024.pdf', date: '2024-09-12' },
  { quarter: 'Q3', year: 2024, url: 'https://s202.q4cdn.com/463742399/files/doc_financials/2024/q3/CORRECTED-TRANSCRIPT-The-Kroger-Co-KR-US-Q3-2024-Earnings-Call-December-2024.pdf', date: '2024-12-05' },
  { quarter: 'Q4', year: 2024, url: 'https://s202.q4cdn.com/463742399/files/doc_financials/2024/q4/CORRECTED-TRANSCRIPT-The-Kroger-Co-KR-US-Q4-2024-Earnings-Call-March-2025.pdf', date: '2025-03-06' },
];

const ALL = [...TRANSCRIPTS, ...TRANSCRIPTS_2024];

console.log('=== KROGER (KR) DATA FILL ===\n');

// 1. Download transcript PDFs
let downloaded = 0, skipped = 0, failed = 0;
for (const t of ALL) {
  const filename = `KR-${t.quarter}-FY${t.year}-earnings-call.pdf`;
  const filepath = join(TRANSCRIPT_DIR, filename);

  if (existsSync(filepath)) {
    console.log(`  SKIP ${filename} (exists)`);
    skipped++;
    continue;
  }

  try {
    console.log(`  Downloading ${t.quarter} FY${t.year}...`);
    const resp = await fetch(t.url, {
      headers: { 'User-Agent': 'Rootz Origin research@rootz.global' },
    });

    if (!resp.ok) {
      console.log(`    FAIL: HTTP ${resp.status}`);
      failed++;
      continue;
    }

    const buf = Buffer.from(await resp.arrayBuffer());
    const hash = createHash('sha384').update(buf).digest('hex');
    writeFileSync(filepath, buf);

    // Insert transcript record
    const existing = db.prepare("SELECT id FROM transcripts WHERE ticker = 'KR' AND fiscal_quarter = ? AND fiscal_year = ?").get(t.quarter, t.year);
    if (!existing) {
      db.prepare(`INSERT INTO transcripts (cik, ticker, title, fiscal_quarter, fiscal_year, call_date, pdf_filename, pdf_path, pdf_hash, pdf_size, source_url, source_domain, extraction_status, created_at, updated_at)
        VALUES ('0000056873', 'KR', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ir.kroger.com', 'pending', datetime('now'), datetime('now'))`)
        .run(
          `KR ${t.quarter} FY${t.year} Earnings Call Transcript`,
          t.quarter, t.year, t.date,
          filename, filepath, hash, buf.length,
          t.url
        );
    }

    console.log(`    OK ${(buf.length / 1024).toFixed(0)} KB  hash: ${hash.substring(0, 16)}...`);
    downloaded++;
  } catch (e) {
    console.log(`    ERROR: ${e.message}`);
    failed++;
  }

  // Be polite
  await new Promise(r => setTimeout(r, 500));
}

console.log(`\nTranscripts: ${downloaded} downloaded, ${skipped} skipped, ${failed} failed`);

// 2. Add to sales pipeline
try {
  db.exec(`CREATE TABLE IF NOT EXISTS sales_pipeline (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT UNIQUE,
    cik TEXT,
    company_name TEXT,
    contact_email TEXT,
    contact_name TEXT,
    contact_title TEXT,
    status TEXT DEFAULT 'prospect',
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`);
} catch {}

const existingPipeline = db.prepare("SELECT id FROM sales_pipeline WHERE UPPER(ticker) = 'KR'").get();
if (!existingPipeline) {
  db.prepare(`INSERT INTO sales_pipeline (ticker, cik, company_name, contact_email, contact_name, contact_title, status, notes)
    VALUES ('KR', '0000056873', 'KROGER CO', 'investorrelations@kroger.com', 'Rob Quast', 'Vice President of Investor Relations', 'active', 'In conversation - prioritize data completeness')`).run();
  console.log('\nPipeline: Added Rob Quast (VP IR) - investorrelations@kroger.com');
} else {
  console.log('\nPipeline: Already exists');
}

// 3. Update IR site registry with contact info
db.prepare(`UPDATE ir_site_registry SET
  ir_contact_email = 'investorrelations@kroger.com',
  ir_contact_name = 'Rob Quast',
  ir_contact_title = 'Vice President of Investor Relations',
  ir_contact_source = 'scraped',
  ir_contact_scraped_at = datetime('now'),
  ir_quarterly_url = 'https://ir.kroger.com/financials/quarterly-results/default.aspx',
  ir_press_url = 'https://ir.kroger.com/news/default.aspx',
  ir_events_url = 'https://ir.kroger.com/events-and-presentations/default.aspx',
  updated_at = datetime('now')
WHERE UPPER(ticker) = 'KR'`).run();
console.log('IR registry: Updated with contact + URLs');

// 4. Show final status
const tranCount = db.prepare("SELECT COUNT(*) as n FROM transcripts WHERE UPPER(ticker) = 'KR'").get().n;
const factCount = db.prepare("SELECT COUNT(*) as n FROM transcript_facts WHERE UPPER(ticker) = 'KR'").get().n;
console.log(`\n=== KROGER STATUS ===`);
console.log(`  Transcripts: ${tranCount}`);
console.log(`  Facts: ${factCount}`);
console.log(`  Next: run 'npm run transcripts KR' to parse PDFs into facts`);
