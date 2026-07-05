/**
 * Import IR site registry from local discovery
 * Uses INSERT OR REPLACE — local discovery data is authoritative for IR sites
 */
import db from './db.js';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const sites = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'ir-registry-sync.json'), 'utf8'));
console.log('Importing', sites.length, 'IR sites...');

const before = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry').get().n;

const cols = ['ticker','cik','company_name','ir_domain','ir_landing_url','ir_quarterly_url',
  'ir_press_url','ir_events_url','discovery_method','discovery_date',
  'has_transcript_pdfs','has_press_releases','has_earnings_slides','has_sec_filings','has_webcasts',
  'transcript_count','pr_count','difficulty','difficulty_reason','ir_platform',
  'ssl_org','ssl_cn','ssl_issuer','last_scraped','last_scrape_status','last_transcript_found',
  'total_scrapes','notes','created_at','updated_at',
  'transcript_link_pattern','pr_link_pattern','file_naming_pattern',
  'scrape_method','scrape_interval_days','next_scrape_date',
  'consecutive_failures','last_failure_reason','content_hashes',
  'requires_js','bot_blocked','recipe_version','recipe_updated_at'];

const placeholders = cols.map(c => '@' + c).join(', ');
const stmt = db.prepare(`INSERT OR REPLACE INTO ir_site_registry (${cols.join(', ')}) VALUES (${placeholders})`);

const insert = db.transaction((items) => {
  for (const item of items) {
    const row = {};
    for (const c of cols) row[c] = item[c] ?? null;
    stmt.run(row);
  }
});

insert(sites);

const after = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry').get().n;
console.log('Before:', before, '| After:', after, '| New:', after - before);
