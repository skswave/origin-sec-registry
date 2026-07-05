/**
 * Import basic profiles from local extraction
 * IMPORTANT: Only updates companies where server summary IS NULL
 * This preserves AI-quality profiles on the server (1,167 from Claude Sonnet)
 * and fills in the rest with basic regex extraction (3,500+ from local)
 */
import db from './db.js';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const profiles = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'profiles-sync.json'), 'utf8'));
console.log('Importing', profiles.length, 'profiles (only where server summary IS NULL)...');

const before = db.prepare('SELECT COUNT(*) as n FROM companies WHERE summary IS NOT NULL').get().n;

const stmt = db.prepare(`
  UPDATE companies SET
    summary = ?,
    headquarters_city = COALESCE(headquarters_city, ?),
    headquarters_state = COALESCE(headquarters_state, ?),
    founded_date = COALESCE(founded_date, ?),
    peak_employees = COALESCE(peak_employees, ?),
    tags = COALESCE(tags, ?),
    last_extraction = COALESCE(last_extraction, ?),
    updated_at = datetime('now')
  WHERE cik = ? AND summary IS NULL
`);

const update = db.transaction((items) => {
  let updated = 0;
  for (const p of items) {
    const result = stmt.run(
      p.summary, p.headquarters_city, p.headquarters_state,
      p.founded_date, p.peak_employees, p.tags, p.last_extraction, p.cik
    );
    if (result.changes > 0) updated++;
  }
  return updated;
});

const updated = update(profiles);
const after = db.prepare('SELECT COUNT(*) as n FROM companies WHERE summary IS NOT NULL').get().n;
console.log('Updated:', updated, '| Before:', before, '| After:', after, '| New profiles:', after - before);
