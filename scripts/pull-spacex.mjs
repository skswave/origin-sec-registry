/**
 * Pull SpaceX S-1 and all filings directly from EDGAR submissions API
 */
import db from '../src/db.js';
import { createHash } from 'crypto';

const UA = 'Origin-SEC-Registry/1.0 (discover@rootz.global)';
const CIK = '0001181412';
const PADDED = CIK.replace(/^0+/, '').padStart(10, '0');

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

console.log('=== PULLING SPACEX DATA FROM EDGAR ===\n');

// Step 1: Get company submissions
const url = `https://data.sec.gov/submissions/CIK${PADDED}.json`;
console.log('Fetching:', url);
const res = await fetch(url, { headers: { 'User-Agent': UA } });
if (!res.ok) { console.log('Failed:', res.status); process.exit(1); }
const data = await res.json();

console.log('Name:', data.name);
console.log('CIK:', data.cik);
console.log('SIC:', data.sic, '-', data.sicDescription);
console.log('Tickers:', data.tickers?.join(', '));
console.log('Exchanges:', data.exchanges?.join(', '));
console.log('');

// Update company
db.prepare("UPDATE companies SET name = ?, sic = ? WHERE cik = ?").run(data.name, data.sic, CIK);

// Step 2: Pull all filings
const recent = data.filings?.recent;
if (!recent) { console.log('No filings found'); process.exit(0); }

// Check what columns the filings table has
const cols = db.prepare("PRAGMA table_info(filings)").all().map(c => c.name);
console.log('Filings table columns:', cols.join(', '));
console.log('');

let inserted = 0;
const total = recent.accessionNumber?.length || 0;
console.log('Total filings on EDGAR:', total);

for (let i = 0; i < total; i++) {
  const accession = recent.accessionNumber[i];
  const form = recent.form[i];
  const filed = recent.filingDate[i];
  const doc = recent.primaryDocument?.[i] || '';
  const desc = recent.primaryDocDescription?.[i] || '';

  // Check if exists
  const existing = db.prepare("SELECT id FROM filings WHERE accession = ?").get(accession);
  if (existing) continue;

  // Build the EDGAR URL for the filing
  const accessionClean = accession.replace(/-/g, '');
  const edgarUrl = `https://www.sec.gov/Archives/edgar/data/${CIK.replace(/^0+/, '')}/${accessionClean}/${doc}`;

  try {
    db.prepare(`
      INSERT OR IGNORE INTO filings (cik, accession, form_type, filed_date)
      VALUES (?, ?, ?, ?)
    `).run(CIK, accession, form, filed);
    inserted++;

    if (form === 'S-1' || form === 'S-1/A') {
      console.log('*** S-1: ' + filed + ' ' + accession);
      console.log('    URL: ' + edgarUrl);
    }
  } catch (e) {
    console.log('Insert error for ' + accession + ':', e.message);
  }
}

console.log('\nInserted:', inserted, 'new filings');

// Step 3: Show all SpaceX filings now in DB
const allFilings = db.prepare("SELECT form_type, COUNT(*) as n, MAX(filed_date) as latest FROM filings WHERE cik = ? GROUP BY form_type ORDER BY latest DESC").all(CIK);
console.log('\nSpaceX filings by type:');
for (const f of allFilings) {
  console.log('  ' + f.form_type.padEnd(12) + f.n + ' filing(s)  latest: ' + f.latest);
}

// Step 4: Try to pull the S-1 text
const s1Filing = db.prepare("SELECT * FROM filings WHERE cik = ? AND form_type = 'S-1' ORDER BY filed_date DESC LIMIT 1").get(CIK);
if (s1Filing) {
  console.log('\nLatest S-1:', s1Filing.accession, 'filed', s1Filing.filed_date);

  // Try to fetch the filing text
  const accClean = s1Filing.accession.replace(/-/g, '');
  // Get the filing index to find the main document
  const indexUrl = `https://www.sec.gov/Archives/edgar/data/${CIK.replace(/^0+/, '')}/${accClean}/index.json`;
  console.log('Fetching index:', indexUrl);
  await sleep(200);

  try {
    const idxResp = await fetch(indexUrl, { headers: { 'User-Agent': UA } });
    if (idxResp.ok) {
      const idx = await idxResp.json();
      const items = idx.directory?.item || [];
      const htmFiles = items.filter(i => i.name?.endsWith('.htm') && !i.name?.includes('exhibit'));
      console.log('Filing documents:', items.length, '(' + htmFiles.length + ' HTM files)');

      // Find the main S-1 document (usually the largest .htm file)
      const mainDoc = htmFiles.sort((a, b) => (b.size || 0) - (a.size || 0))[0];
      if (mainDoc) {
        console.log('Main document:', mainDoc.name, '(' + ((mainDoc.size || 0) / 1024 / 1024).toFixed(1) + ' MB)');
        console.log('URL: https://www.sec.gov/Archives/edgar/data/' + CIK.replace(/^0+/, '') + '/' + accClean + '/' + mainDoc.name);
      }
    }
  } catch (e) {
    console.log('Index fetch error:', e.message);
  }
}

// Step 5: Run signal scan on SpaceX
console.log('\nTo extract S-1 text and scan signals:');
console.log('  node src/filing-puller.js --batch 1 --form S-1 --cik ' + CIK);
console.log('  node src/filing-signals.js --company SPCX');

console.log('\n=== DONE ===');
console.log('SpaceX (SPCX) is now in Origin with', inserted, 'filings');
console.log('Total companies:', db.prepare("SELECT COUNT(*) as n FROM companies").get().n);
