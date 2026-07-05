/**
 * pull-s1-filings.mjs — Scan EDGAR for recent S-1 filings and add new companies
 *
 * Pulls from SEC EDGAR full-text search for S-1 filings filed in 2026.
 * Adds any missing companies to the database.
 * Specifically handles SpaceX (CIK 0001181412).
 */
import db from '../src/db.js';
import { createHash } from 'crypto';

const SEC_BASE = 'https://efts.sec.gov/LATEST/search-index?q=*&dateRange=custom&startdt=2026-01-01&forms=S-1&from=0&size=100';
const EDGAR_COMPANY = 'https://data.sec.gov/submissions/CIK';
const UA = 'Origin-SEC-Registry/1.0 (discover@rootz.global)';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function fetchEdgar(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text().then(t => t.substring(0, 200))}`);
  return res.json();
}

// Known important S-1s to pull
const PRIORITY_CIKS = [
  { cik: '0001181412', name: 'Space Exploration Technologies Corp', ticker: 'SPCX', note: 'SpaceX IPO May 2026' },
];

console.log('=== S-1 FILING SCANNER ===\n');

// Step 1: Pull priority companies first
for (const p of PRIORITY_CIKS) {
  const existing = db.prepare("SELECT * FROM companies WHERE cik = ?").get(p.cik);
  if (existing) {
    console.log(p.ticker + ': Already in DB as ' + existing.name);
  } else {
    console.log(p.ticker + ': ADDING ' + p.name);
    try {
      db.prepare(`
        INSERT OR IGNORE INTO companies (cik, name, ticker, exchange)
        VALUES (?, ?, ?, 'Nasdaq')
      `).run(p.cik, p.name, p.ticker);
      console.log('  Added to companies table');
    } catch (e) {
      console.log('  Error adding:', e.message);
    }
  }

  // Pull filing index from EDGAR
  console.log('  Fetching EDGAR submissions...');
  try {
    const paddedCik = p.cik.replace(/^0+/, '').padStart(10, '0');
    const data = await fetchEdgar(`https://data.sec.gov/submissions/CIK${paddedCik}.json`);

    if (data.name) {
      db.prepare("UPDATE companies SET name = ? WHERE cik = ?").run(data.name, p.cik);
      console.log('  Name: ' + data.name);
    }
    if (data.tickers?.length) console.log('  Tickers:', data.tickers.join(', '));
    if (data.exchanges?.length) console.log('  Exchanges:', data.exchanges.join(', '));
    console.log('  SIC:', data.sic, data.sicDescription);
    console.log('  State:', data.stateOfIncorporation);
    console.log('  Fiscal year end:', data.fiscalYearEnd);

    // Update company record
    try {
      db.prepare(`
        UPDATE companies SET
          name = COALESCE(?, name),
          exchange = COALESCE(?, exchange),
          sic = COALESCE(?, sic)
        WHERE cik = ?
      `).run(data.name, data.exchanges?.[0], data.sic, p.cik);
    } catch (e) { console.log('  Update error:', e.message); }

    // Pull recent filings
    const recent = data.filings?.recent;
    if (recent) {
      let added = 0;
      const insertFiling = db.prepare(`
        INSERT OR IGNORE INTO filings (cik, accession, form_type, filed_date, primary_document, description)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      for (let i = 0; i < Math.min(recent.accessionNumber?.length || 0, 50); i++) {
        const accession = recent.accessionNumber[i];
        const form = recent.form[i];
        const filed = recent.filingDate[i];
        const doc = recent.primaryDocument[i];
        const desc = recent.primaryDocDescription?.[i] || '';

        try {
          insertFiling.run(p.cik, accession, form, filed, doc, desc);
          added++;
        } catch {}
      }
      console.log('  Added ' + added + ' filings');

      // Show S-1 specifically
      for (let i = 0; i < (recent.form?.length || 0); i++) {
        if (recent.form[i] === 'S-1' || recent.form[i] === 'S-1/A') {
          console.log('  *** S-1: ' + recent.filingDate[i] + ' ' + recent.accessionNumber[i] + ' ' + (recent.primaryDocument[i] || ''));
        }
      }
    }
  } catch (e) {
    console.log('  EDGAR fetch error:', e.message);
  }

  await sleep(200); // SEC rate limit
}

// Step 2: Scan EDGAR for recent S-1 filings we don't have
console.log('\n--- SCANNING EDGAR FOR RECENT S-1 FILINGS ---');
try {
  // Use EDGAR full-text search API
  const searchUrl = 'https://efts.sec.gov/LATEST/search-index?q=%22S-1%22&dateRange=custom&startdt=2026-04-01&forms=S-1,S-1/A';
  // Actually use the EDGAR filing feed
  const feedUrl = 'https://efts.sec.gov/LATEST/search-index?q=*&forms=S-1,S-1/A&dateRange=custom&startdt=2026-04-01&enddt=2026-05-23';

  // Simpler approach: use EDGAR full-text search
  const searchResp = await fetch('https://efts.sec.gov/LATEST/search-index?q=*&forms=S-1&dateRange=custom&startdt=2026-04-01', {
    headers: { 'User-Agent': UA }
  });

  if (searchResp.ok) {
    const results = await searchResp.json();
    console.log('EDGAR search returned:', results.hits?.total?.value || 'unknown', 'results');

    const hits = results.hits?.hits || [];
    for (const hit of hits.slice(0, 30)) {
      const src = hit._source || {};
      const cik = src.entity_id || '';
      const name = src.entity_name || '';
      const filed = src.file_date || '';
      console.log('  ' + filed + '  ' + cik.padEnd(12) + name.substring(0, 40));

      // Check if we have this company
      const existing = db.prepare("SELECT * FROM companies WHERE cik = ?").get(cik);
      if (!existing && cik) {
        console.log('    -> NEW COMPANY, adding...');
        try {
          db.prepare("INSERT OR IGNORE INTO companies (cik, name) VALUES (?, ?)").run(cik, name);
        } catch {}
      }
    }
  } else {
    console.log('EDGAR search failed:', searchResp.status);

    // Fallback: use the RSS feed
    console.log('Trying RSS feed...');
    const rssResp = await fetch('https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&type=S-1&dateb=&owner=include&count=40&search_text=&action=getcompany&output=atom', {
      headers: { 'User-Agent': UA }
    });
    if (rssResp.ok) {
      const rss = await rssResp.text();
      // Count entries
      const entries = rss.match(/<entry>/g);
      console.log('RSS feed entries:', entries?.length || 0);
    }
  }
} catch (e) {
  console.log('S-1 scan error:', e.message);
}

// Step 3: Run filing-signals scan on SpaceX if we have filings now
const spacexFilings = db.prepare("SELECT COUNT(*) as n FROM filings WHERE cik = '0001181412'").get().n;
console.log('\nSpaceX filings in DB:', spacexFilings);

// Summary
console.log('\n=== SUMMARY ===');
const totalS1 = db.prepare("SELECT COUNT(*) as n FROM filings WHERE form_type LIKE 'S-1%' AND filed_date >= '2026-01-01'").get().n;
console.log('Total S-1/S-1A filings (2026):', totalS1);
const totalCompanies = db.prepare("SELECT COUNT(*) as n FROM companies").get().n;
console.log('Total companies in DB:', totalCompanies);
