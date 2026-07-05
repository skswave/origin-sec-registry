/**
 * Export Transcript Data for Server Sync
 *
 * Exports: transcripts, transcript_speakers, transcript_qa, transcript_facts, ir_site_registry
 * Output: data/transcript-export.sql (DELETE + INSERT statements)
 *
 * Usage:
 *   node src/export-transcripts.js                   # export all
 *   node src/export-transcripts.js --stats            # show stats only
 *
 * Deploy:
 *   scp -i ~/.ssh/rootz_deploy data/transcript-export.sql ubuntu@141.148.25.214:/var/www/origin.rootz.global/data/
 *   ssh -i ~/.ssh/rootz_deploy ubuntu@141.148.25.214 "cd /var/www/origin.rootz.global && pm2 stop origin-registry && sqlite3 data/registry.db < data/transcript-export.sql && pm2 start origin-registry"
 */
import db from './db.js';
import { writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT = join(__dirname, '..', 'data', 'transcript-export.sql');

function esc(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return String(val);
  return "'" + String(val).replace(/'/g, "''") + "'";
}

function exportTable(tableName, rows, columns) {
  if (rows.length === 0) return `-- ${tableName}: 0 rows\n`;
  const colList = columns.join(',');
  const lines = rows.map(row => {
    const vals = columns.map(c => esc(row[c])).join(',');
    return `INSERT OR REPLACE INTO ${tableName} (${colList}) VALUES (${vals});`;
  });
  return `-- ${tableName}: ${rows.length} rows\n` + lines.join('\n') + '\n';
}

const args = process.argv.slice(2);
const statsOnly = args.includes('--stats');

// Gather stats
const stats = {
  transcripts: db.prepare('SELECT COUNT(*) as cnt FROM transcripts').get().cnt,
  speakers: db.prepare('SELECT COUNT(*) as cnt FROM transcript_speakers').get().cnt,
  qa: db.prepare('SELECT COUNT(*) as cnt FROM transcript_qa').get().cnt,
  facts: db.prepare('SELECT COUNT(*) as cnt FROM transcript_facts').get().cnt,
  irSites: db.prepare('SELECT COUNT(*) as cnt FROM ir_site_registry').get().cnt,
  zeroSpeakers: db.prepare('SELECT COUNT(*) as cnt FROM transcripts WHERE speaker_count = 0 OR speaker_count IS NULL').get().cnt,
  tickers: db.prepare('SELECT COUNT(DISTINCT ticker) as cnt FROM transcripts').get().cnt,
};

console.log('Transcript Export Stats:');
console.log(`  Transcripts: ${stats.transcripts} (${stats.tickers} tickers, ${stats.zeroSpeakers} zero-speaker)`);
console.log(`  Speakers: ${stats.speakers}`);
console.log(`  Q&A pairs: ${stats.qa}`);
console.log(`  Facts: ${stats.facts}`);
console.log(`  IR sites: ${stats.irSites}`);

if (statsOnly) process.exit(0);

console.log('\nExporting...');

// Build SQL
let sql = '';
sql += '-- Origin Transcript Export\n';
sql += `-- Generated: ${new Date().toISOString()}\n`;
sql += `-- Stats: ${stats.transcripts} transcripts, ${stats.speakers} speakers, ${stats.facts} facts\n`;
sql += '--\n';
sql += '-- IMPORTANT: Local is authoritative for transcript data.\n';
sql += '-- Server is authoritative for AI profiles and access logs.\n';
sql += '-- This export REPLACES transcript tables only.\n\n';

// Delete children first (FK constraints)
sql += '-- Clear existing data (children before parents)\n';
sql += 'DELETE FROM transcript_facts;\n';
sql += 'DELETE FROM transcript_qa;\n';
sql += 'DELETE FROM transcript_speakers;\n';
sql += 'DELETE FROM transcripts;\n\n';

// Export transcripts
const transcripts = db.prepare('SELECT * FROM transcripts ORDER BY id').all();
const tCols = ['id','cik','ticker','title','fiscal_quarter','fiscal_year','call_date',
  'pdf_filename','pdf_path','pdf_hash','pdf_size','json_path','json_hash','md_path','md_hash',
  'speaker_count','speakers','qa_question_count','key_metrics','word_count',
  'identity_snapshot_path','identity_snapshot_hash','origin_leaf','origin_parent','origin_timestamp',
  'source_url','source_domain','extraction_status','extracted_at','created_at','updated_at'];
sql += exportTable('transcripts', transcripts, tCols) + '\n';

// Export speakers
const speakers = db.prepare('SELECT * FROM transcript_speakers ORDER BY id').all();
const sCols = ['id','transcript_id','ticker','cik','name','normalized_name','title','firm',
  'speaker_type','fiscal_quarter','fiscal_year','call_date','mention_count','source_pdf_hash','created_at'];
sql += exportTable('transcript_speakers', speakers, sCols) + '\n';

// Export Q&A
const qa = db.prepare('SELECT * FROM transcript_qa ORDER BY id').all();
const qCols = ['id','transcript_id','ticker','cik','question_speaker','question_firm','question_text',
  'answer_speaker','answer_title','answer_text','qa_index','topics',
  'fiscal_quarter','fiscal_year','call_date','source_pdf_hash','created_at'];
sql += exportTable('transcript_qa', qa, qCols) + '\n';

// Export facts
const facts = db.prepare('SELECT * FROM transcript_facts ORDER BY id').all();
const fCols = ['id','transcript_id','ticker','cik','fact_type','subject','predicate','object',
  'topic','value_numeric','value_unit','confidence','context_preview','speaker','speaker_type',
  'fiscal_quarter','fiscal_year','call_date','source_pdf_hash','created_at'];
sql += exportTable('transcript_facts', facts, fCols) + '\n';

// Export IR site registry
const irSites = db.prepare('SELECT * FROM ir_site_registry ORDER BY ticker').all();
const irCols = ['ticker','cik','company_name','ir_domain','ir_landing_url','ir_quarterly_url',
  'ir_press_url','ir_events_url','discovery_method','discovery_date',
  'has_transcript_pdfs','has_press_releases','has_earnings_slides','has_sec_filings','has_webcasts',
  'transcript_count','pr_count','difficulty','difficulty_reason','ir_platform',
  'ssl_org','ssl_cn','ssl_issuer','last_scraped','last_scrape_status','last_transcript_found',
  'total_scrapes','notes','created_at','updated_at'];
sql += '-- IR site registry (REPLACE to preserve any server-only additions)\n';
sql += 'DELETE FROM ir_site_registry;\n';
sql += exportTable('ir_site_registry', irSites, irCols) + '\n';

writeFileSync(OUTPUT, sql);

const sizeMB = (Buffer.byteLength(sql) / 1024 / 1024).toFixed(1);
console.log(`\nExported to: data/transcript-export.sql (${sizeMB} MB)`);
console.log('\nDeploy:');
console.log('  scp -i ~/.ssh/rootz_deploy data/transcript-export.sql ubuntu@141.148.25.214:/var/www/origin.rootz.global/data/');
console.log('  ssh -i ~/.ssh/rootz_deploy ubuntu@141.148.25.214 "cd /var/www/origin.rootz.global && pm2 stop origin-registry && sqlite3 data/registry.db < data/transcript-export.sql && pm2 start origin-registry"');
