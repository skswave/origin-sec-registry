/**
 * Import earnings calendar from JSON export
 * Usage: node src/import-earnings.js
 */
import db from './db.js';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rows = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'earnings-sync.json'), 'utf8'));
console.log('Importing', rows.length, 'earnings entries...');

const stmt = db.prepare(`
  INSERT OR REPLACE INTO earnings_calendar
  (ticker, cik, fiscal_quarter, fiscal_year, period_ending, announced_date, earnings_date,
   earnings_time, source_type, source_accession, source_url, status, transcript_captured, origin_leaf)
  VALUES (@ticker, @cik, @fiscal_quarter, @fiscal_year, @period_ending, @announced_date, @earnings_date,
   @earnings_time, @source_type, @source_accession, @source_url, @status, @transcript_captured, @origin_leaf)
`);

const insert = db.transaction((items) => {
  for (const item of items) stmt.run(item);
});

insert(rows);

const total = db.prepare('SELECT COUNT(*) as n FROM earnings_calendar').get().n;
const tickers = db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM earnings_calendar').get().n;
console.log('Server calendar:', total, 'entries for', tickers, 'companies');
