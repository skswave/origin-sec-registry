import db from './db.js';
import { writeFileSync } from 'fs';

const rows = db.prepare("SELECT accession, markdown_words, markdown_hash FROM filings WHERE markdown_words IS NOT NULL").all();
const lines = rows.map(r => {
  const words = r.markdown_words;
  const hash = r.markdown_hash || '';
  const acc = r.accession;
  return `UPDATE filings SET markdown_words = ${words}, markdown_hash = '${hash}' WHERE accession = '${acc}';`;
});
writeFileSync('data/filing-metadata-export.sql', lines.join('\n'));
console.log(`Exported ${rows.length} rows to data/filing-metadata-export.sql`);
