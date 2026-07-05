import db from '../src/db.js';
import { writeFileSync } from 'fs';

const transcripts = db.prepare("SELECT * FROM transcripts WHERE UPPER(ticker) = 'KR'").all();
const facts = db.prepare("SELECT * FROM transcript_facts WHERE UPPER(ticker) = 'KR'").all();

let sql = "-- Kroger transcript sync\nPRAGMA foreign_keys = OFF;\n";
sql += "DELETE FROM transcript_facts WHERE UPPER(ticker) = 'KR';\n";
sql += "DELETE FROM transcripts WHERE UPPER(ticker) = 'KR';\n";

for (const t of transcripts) {
  const esc = v => v == null ? 'NULL' : "'" + String(v).replace(/'/g, "''") + "'";
  const pdfPath = t.pdf_path || ('data/ir/transcripts/' + (t.pdf_filename || 'unknown.pdf'));
  sql += `INSERT INTO transcripts (cik, ticker, title, fiscal_quarter, fiscal_year, call_date, pdf_filename, pdf_path, pdf_hash, pdf_size, word_count, source_url, source_domain, extraction_status, created_at, updated_at) VALUES (${esc(t.cik)}, ${esc(t.ticker)}, ${esc(t.title)}, ${esc(t.fiscal_quarter)}, ${esc(t.fiscal_year)}, ${esc(t.call_date)}, ${esc(t.pdf_filename)}, ${esc(pdfPath)}, ${esc(t.pdf_hash)}, ${t.pdf_size || 'NULL'}, ${t.word_count || 'NULL'}, ${esc(t.source_url)}, ${esc(t.source_domain)}, 'extracted', ${esc(t.created_at)}, ${esc(t.updated_at)});\n`;
}

for (const f of facts) {
  const esc = v => v == null ? 'NULL' : "'" + String(v).replace(/'/g, "''").substring(0, 500) + "'";
  sql += `INSERT INTO transcript_facts (ticker, cik, fact_type, subject, predicate, object, topic, value_numeric, value_unit, confidence, context_preview, speaker, speaker_type, fiscal_quarter, fiscal_year, source_pdf_hash, created_at) VALUES (${esc(f.ticker)}, ${esc(f.cik)}, ${esc(f.fact_type)}, ${esc(f.subject)}, ${esc(f.predicate)}, ${esc(f.object)}, ${esc(f.topic)}, ${f.value_numeric || 'NULL'}, ${esc(f.value_unit)}, ${f.confidence || 'NULL'}, ${esc(f.context_preview)}, ${esc(f.speaker)}, ${esc(f.speaker_type)}, ${esc(f.fiscal_quarter)}, ${esc(f.fiscal_year)}, ${esc(f.source_pdf_hash)}, ${esc(f.created_at)});\n`;
}

sql += "PRAGMA foreign_keys = ON;\n";
writeFileSync('data/kr-sync.sql', sql);
console.log('Exported:', transcripts.length, 'transcripts,', facts.length, 'facts');
