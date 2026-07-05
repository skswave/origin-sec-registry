/**
 * Sync Transcript Data to Server
 *
 * Exports local transcript tables as JSON, uploads, and imports on server.
 * Avoids SQL text splitting issues with semicolons in content.
 *
 * Usage:
 *   node src/sync-to-server.js --export    # Export JSON to data/transcript-sync.json
 *   node src/sync-to-server.js --import    # Import JSON (run on server)
 *   node src/sync-to-server.js --stats     # Show local stats
 */
import db from './db.js';
import { writeFileSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT = join(__dirname, '..', 'data', 'transcript-sync.json');

const args = process.argv.slice(2);
const mode = args[0] || '--stats';

if (mode === '--stats') {
  const stats = {
    transcripts: db.prepare('SELECT COUNT(*) as cnt FROM transcripts').get().cnt,
    speakers: db.prepare('SELECT COUNT(*) as cnt FROM transcript_speakers').get().cnt,
    qa: db.prepare('SELECT COUNT(*) as cnt FROM transcript_qa').get().cnt,
    facts: db.prepare('SELECT COUNT(*) as cnt FROM transcript_facts').get().cnt,
    irSites: db.prepare('SELECT COUNT(*) as cnt FROM ir_site_registry').get().cnt,
  };
  console.log('Stats:', JSON.stringify(stats, null, 2));
  process.exit(0);
}

if (mode === '--export') {
  console.log('Exporting transcript data...');

  const data = {
    exported_at: new Date().toISOString(),
    transcripts: db.prepare('SELECT * FROM transcripts ORDER BY id').all(),
    speakers: db.prepare('SELECT * FROM transcript_speakers ORDER BY id').all(),
    qa: db.prepare('SELECT * FROM transcript_qa ORDER BY id').all(),
    facts: db.prepare('SELECT * FROM transcript_facts ORDER BY id').all(),
    ir_sites: db.prepare('SELECT * FROM ir_site_registry ORDER BY ticker').all(),
  };

  console.log(`  Transcripts: ${data.transcripts.length}`);
  console.log(`  Speakers: ${data.speakers.length}`);
  console.log(`  Q&A: ${data.qa.length}`);
  console.log(`  Facts: ${data.facts.length}`);
  console.log(`  IR Sites: ${data.ir_sites.length}`);

  writeFileSync(OUTPUT, JSON.stringify(data));
  const sizeMB = (readFileSync(OUTPUT).length / 1024 / 1024).toFixed(1);
  console.log(`\nExported to: data/transcript-sync.json (${sizeMB} MB)`);
  process.exit(0);
}

if (mode === '--import') {
  console.log('Importing transcript data...');
  const raw = readFileSync(OUTPUT, 'utf8');
  const data = JSON.parse(raw);

  console.log(`  Source exported at: ${data.exported_at}`);
  console.log(`  Transcripts: ${data.transcripts.length}`);
  console.log(`  Speakers: ${data.speakers.length}`);
  console.log(`  Q&A: ${data.qa.length}`);
  console.log(`  Facts: ${data.facts.length}`);
  console.log(`  IR Sites: ${data.ir_sites.length}`);

  const start = Date.now();

  // Delete children before parents (FK constraints)
  db.exec('BEGIN');
  db.exec('DELETE FROM transcript_facts');
  db.exec('DELETE FROM transcript_qa');
  db.exec('DELETE FROM transcript_speakers');
  db.exec('DELETE FROM transcripts');
  db.exec('DELETE FROM ir_site_registry');
  db.exec('COMMIT');
  console.log('  Cleared existing data');

  // Import transcripts
  const tStmt = db.prepare(`INSERT INTO transcripts (
    id, cik, ticker, title, fiscal_quarter, fiscal_year, call_date,
    pdf_filename, pdf_path, pdf_hash, pdf_size,
    json_path, json_hash, md_path, md_hash,
    speaker_count, speakers, qa_question_count, key_metrics, word_count,
    identity_snapshot_path, identity_snapshot_hash,
    origin_leaf, origin_parent, origin_timestamp,
    source_url, source_domain, extraction_status, extracted_at, created_at, updated_at
  ) VALUES (
    @id, @cik, @ticker, @title, @fiscal_quarter, @fiscal_year, @call_date,
    @pdf_filename, @pdf_path, @pdf_hash, @pdf_size,
    @json_path, @json_hash, @md_path, @md_hash,
    @speaker_count, @speakers, @qa_question_count, @key_metrics, @word_count,
    @identity_snapshot_path, @identity_snapshot_hash,
    @origin_leaf, @origin_parent, @origin_timestamp,
    @source_url, @source_domain, @extraction_status, @extracted_at, @created_at, @updated_at
  )`);

  const insertMany = db.transaction((rows, stmt) => {
    for (const row of rows) stmt.run(row);
  });

  insertMany(data.transcripts, tStmt);
  console.log(`  Imported ${data.transcripts.length} transcripts`);

  // Import speakers
  const sStmt = db.prepare(`INSERT INTO transcript_speakers (
    id, transcript_id, ticker, cik, name, normalized_name, title, firm,
    speaker_type, fiscal_quarter, fiscal_year, call_date,
    mention_count, source_pdf_hash, created_at
  ) VALUES (
    @id, @transcript_id, @ticker, @cik, @name, @normalized_name, @title, @firm,
    @speaker_type, @fiscal_quarter, @fiscal_year, @call_date,
    @mention_count, @source_pdf_hash, @created_at
  )`);
  insertMany(data.speakers, sStmt);
  console.log(`  Imported ${data.speakers.length} speakers`);

  // Import Q&A
  const qStmt = db.prepare(`INSERT INTO transcript_qa (
    id, transcript_id, ticker, cik,
    question_speaker, question_firm, question_text,
    answer_speaker, answer_title, answer_text,
    qa_index, topics,
    fiscal_quarter, fiscal_year, call_date, source_pdf_hash, created_at
  ) VALUES (
    @id, @transcript_id, @ticker, @cik,
    @question_speaker, @question_firm, @question_text,
    @answer_speaker, @answer_title, @answer_text,
    @qa_index, @topics,
    @fiscal_quarter, @fiscal_year, @call_date, @source_pdf_hash, @created_at
  )`);
  insertMany(data.qa, qStmt);
  console.log(`  Imported ${data.qa.length} Q&A pairs`);

  // Import facts (batch in chunks to avoid memory issues)
  const fStmt = db.prepare(`INSERT INTO transcript_facts (
    id, transcript_id, ticker, cik,
    fact_type, subject, predicate, object,
    topic, value_numeric, value_unit,
    confidence, context_preview, speaker, speaker_type,
    fiscal_quarter, fiscal_year, call_date, source_pdf_hash, created_at
  ) VALUES (
    @id, @transcript_id, @ticker, @cik,
    @fact_type, @subject, @predicate, @object,
    @topic, @value_numeric, @value_unit,
    @confidence, @context_preview, @speaker, @speaker_type,
    @fiscal_quarter, @fiscal_year, @call_date, @source_pdf_hash, @created_at
  )`);
  const BATCH = 5000;
  for (let i = 0; i < data.facts.length; i += BATCH) {
    const batch = data.facts.slice(i, i + BATCH);
    insertMany(batch, fStmt);
    if (i + BATCH < data.facts.length) {
      console.log(`  Facts: ${i + batch.length} of ${data.facts.length}...`);
    }
  }
  console.log(`  Imported ${data.facts.length} facts`);

  // Import IR sites
  const irStmt = db.prepare(`INSERT INTO ir_site_registry (
    ticker, cik, company_name, ir_domain, ir_landing_url, ir_quarterly_url,
    ir_press_url, ir_events_url, discovery_method, discovery_date,
    has_transcript_pdfs, has_press_releases, has_earnings_slides, has_sec_filings, has_webcasts,
    transcript_count, pr_count, difficulty, difficulty_reason, ir_platform,
    ssl_org, ssl_cn, ssl_issuer, last_scraped, last_scrape_status, last_transcript_found,
    total_scrapes, notes, created_at, updated_at
  ) VALUES (
    @ticker, @cik, @company_name, @ir_domain, @ir_landing_url, @ir_quarterly_url,
    @ir_press_url, @ir_events_url, @discovery_method, @discovery_date,
    @has_transcript_pdfs, @has_press_releases, @has_earnings_slides, @has_sec_filings, @has_webcasts,
    @transcript_count, @pr_count, @difficulty, @difficulty_reason, @ir_platform,
    @ssl_org, @ssl_cn, @ssl_issuer, @last_scraped, @last_scrape_status, @last_transcript_found,
    @total_scrapes, @notes, @created_at, @updated_at
  )`);
  insertMany(data.ir_sites, irStmt);
  console.log(`  Imported ${data.ir_sites.length} IR sites`);

  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  console.log(`\nSync complete in ${elapsed}s`);
  process.exit(0);
}

console.log('Usage: node src/sync-to-server.js --export|--import|--stats');
