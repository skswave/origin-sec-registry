/**
 * Import press releases from JSON export
 * Usage: node src/import-prs.js
 */
import db from './db.js';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rows = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'pr-sync.json'), 'utf8'));
console.log('Importing', rows.length, 'press releases...');

const cols = ['cik','ticker','title','content_text','publish_date','source_url','source_domain',
  'filename','file_path','content_type','content_hash','content_size',
  'identity_snapshot_path','identity_snapshot_hash',
  'origin_leaf','origin_parent','origin_timestamp',
  'extraction_status','extracted_at'];

const placeholders = cols.map(c => '@' + c).join(', ');
const stmt = db.prepare(`INSERT OR IGNORE INTO press_releases (${cols.join(', ')}) VALUES (${placeholders})`);

const insert = db.transaction((items) => {
  for (const item of items) {
    const row = {};
    for (const c of cols) row[c] = item[c] ?? null;
    stmt.run(row);
  }
});

insert(rows);

const total = db.prepare('SELECT COUNT(*) as n FROM press_releases').get().n;
const tickers = db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM press_releases').get().n;
console.log('Server press releases:', total, 'across', tickers, 'tickers');
