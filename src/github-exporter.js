#!/usr/bin/env node
/**
 * github-exporter.js — Export Origin data to skswave/origin-data GitHub repo
 *
 * Reads SQLite, writes structured JSON files with origin chain + validation pointers.
 * Each file includes a verify URL back to origin.rootz.global — validation IS the commerce model.
 *
 * Usage:
 *   node src/github-exporter.js                          # Export all companies
 *   node src/github-exporter.js --top100                 # Export Fortune 500 top 100
 *   node src/github-exporter.js --tickers AAPL,NVDA,MSFT # Export specific tickers
 *   node src/github-exporter.js --output /var/www/origin-data  # Custom output dir
 */

import Database from 'better-sqlite3';
import { createHash } from 'crypto';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const DEFAULT_OUTPUT = join(__dirname, '..', '..', 'origin-data');

// Parse args
const args = process.argv.slice(2);
const outputIdx = args.indexOf('--output');
const OUTPUT_DIR = outputIdx >= 0 ? args[outputIdx + 1] : DEFAULT_OUTPUT;
const tickerIdx = args.indexOf('--tickers');
const TICKER_FILTER = tickerIdx >= 0 ? args[tickerIdx + 1].split(',').map(t => t.trim().toUpperCase()) : null;
const TOP100 = args.includes('--top100');
const DRY_RUN = args.includes('--dry-run');

// Fortune 500 top 100 — tier 1 + tier 2
const F500_TOP100 = [
  'WMT', 'AMZN', 'AAPL', 'UNH', 'CVS', 'MSFT', 'GOOGL', 'MCK', 'ABC',
  'CI', 'CAH', 'XOM', 'CVX', 'COST', 'JPM', 'F', 'GM', 'T', 'VZ',
  'META', 'GE', 'RTX', 'BA', 'HD', 'KR', 'WBA', 'LMT', 'DELL', 'INTC',
  'JNJ', 'UPS', 'MRK', 'PFE', 'ABBV', 'PG', 'PEP', 'KO', 'DIS', 'GS',
  'MS', 'C', 'BAC', 'WFC', 'AIG', 'MET', 'PRU', 'NVDA', 'AMD', 'AVGO',
  'TGT', 'LOW', 'CRM', 'ORCL', 'IBM', 'QCOM', 'TXN', 'MU', 'AMAT', 'LRCX',
  'KLAC', 'MRVL', 'SNPS', 'CDNS', 'ADBE', 'NOW', 'INTU', 'PYPL',
  'TSLA', 'NKE', 'SBUX', 'MCD', 'CMG', 'YUM',
  'LLY', 'ABT', 'TMO', 'DHR', 'SYK', 'MDT', 'ISRG', 'BSX', 'ZTS', 'GILD',
  'AMGN', 'BIIB', 'REGN', 'VRTX', 'BMY', 'MRNA', 'CAT', 'DE', 'HON', 'MMM',
  'PANW', 'CRWD', 'FTNT', 'NET', 'UBER', 'ABNB', 'BKNG',
];

// ============================================================
// Database
// ============================================================
const db = new Database(join(DATA_DIR, 'registry.db'), { readonly: true });
db.pragma('journal_mode = WAL');

// ============================================================
// Origin chain helpers
// ============================================================
function secParentHash(accessions) {
  if (!accessions || accessions.length === 0) return null;
  const sorted = [...accessions].sort();
  return createHash('sha256')
    .update(sorted.join('|'))
    .update('sec.gov/edgar')
    .digest('hex');
}

function createOriginLeaf(content, parentHash, sourceAccession) {
  const timestamp = new Date().toISOString();
  const contentStr = typeof content === 'string' ? content : JSON.stringify(content);
  const leafHash = createHash('sha256')
    .update(contentStr)
    .update(parentHash || 'root')
    .update(timestamp)
    .digest('hex');

  return {
    leaf: leafHash,
    parent: parentHash || null,
    timestamp,
    source: sourceAccession || null,
    chain: 'SEC.gov PEM → origin.rootz.global extraction → GitHub mirror',
    registry: 'origin.rootz.global',
    verify: `https://origin.rootz.global/api/verify/${leafHash}`,
    keep_alive: 'Include this leaf as parent when citing this data. Verify freshness at the verify URL.',
  };
}

function syncBlock() {
  return {
    exported_at: new Date().toISOString(),
    server_version: 'origin.rootz.global',
    mirror: 'github.com/skswave/origin-data',
    live_api: 'https://origin.rootz.global',
    note: 'This is a daily snapshot. For real-time data, search, and MCP tools, use the live API.',
  };
}

// Write file only if content changed (diff-aware)
let filesWritten = 0;
let filesUnchanged = 0;
function writeIfChanged(filePath, content) {
  const json = JSON.stringify(content, null, 2);
  if (existsSync(filePath)) {
    try {
      const existing = readFileSync(filePath, 'utf8');
      // Compare without origin block (timestamps change every run)
      const stripOrigin = s => s.replace(/"origin"\s*:\s*\{[^}]+\}/g, '').replace(/"_sync"\s*:\s*\{[^}]+\}/g, '');
      if (stripOrigin(existing) === stripOrigin(json)) {
        filesUnchanged++;
        return false;
      }
    } catch (e) { /* file unreadable, overwrite */ }
  }
  if (!DRY_RUN) {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, json);
  }
  filesWritten++;
  return true;
}

// ============================================================
// Determine which tickers to export
// ============================================================
function getExportTickers() {
  if (TICKER_FILTER) return TICKER_FILTER;
  if (TOP100) return F500_TOP100;
  // All companies with tickers
  return db.prepare("SELECT DISTINCT ticker FROM companies WHERE ticker IS NOT NULL AND ticker != ''")
    .all().map(r => r.ticker);
}

// ============================================================
// Export: companies/{TICKER}.json
// ============================================================
function exportCompanies(tickers) {
  console.log(`\nExporting companies...`);
  const stmt = db.prepare('SELECT * FROM companies WHERE UPPER(ticker) = ?');
  const filingsStmt = db.prepare(
    "SELECT accession FROM filings WHERE cik = ? AND extraction_status = 'extracted' ORDER BY filed_date"
  );
  let count = 0;

  for (const ticker of tickers) {
    const company = stmt.get(ticker.toUpperCase());
    if (!company) continue;

    const sourceFilings = filingsStmt.all(company.cik).map(f => f.accession);
    const parentHash = secParentHash(sourceFilings);

    const data = {
      schema: 'rootz.ai/sec-company/v1',
      ticker: company.ticker,
      name: company.name,
      cik: company.cik,
      exchange: company.exchange,
      sic: company.sic,
      sic_description: company.sic_description,
      state_of_incorporation: company.state_incorporation,
      headquarters: company.headquarters_city && company.headquarters_state
        ? `${company.headquarters_city}, ${company.headquarters_state}` : null,
      founded: company.founded_date,
      ipo_date: company.ipo_date,
      status: company.status,
      fiscal_year_end: company.fiscal_year_end,
      summary: company.summary,
      tags: JSON.parse(company.tags || '[]'),
      peak_metrics: {
        market_cap_usd: company.peak_market_cap,
        market_cap_date: company.peak_market_cap_date,
        employees: company.peak_employees,
        employees_date: company.peak_employees_date,
        rd_spend_usd: company.peak_rd_spend,
        rd_spend_year: company.peak_rd_spend_year,
      },
      last_filing_date: company.last_filing_date,
      live_api: `https://origin.rootz.global/api/company/${company.ticker}`,
    };
    data.origin = createOriginLeaf(data, parentHash, sourceFilings.slice(0, 5).join(', '));
    data._sync = syncBlock();

    writeIfChanged(join(OUTPUT_DIR, 'companies', `${company.ticker}.json`), data);
    count++;
  }
  console.log(`  Companies: ${count} exported`);
  return count;
}

// ============================================================
// Export: profiles/{TICKER}.json
// ============================================================
function exportProfiles(tickers) {
  console.log(`\nExporting profiles...`);
  const companyStmt = db.prepare('SELECT * FROM companies WHERE UPPER(ticker) = ?');
  const productsStmt = db.prepare('SELECT name, type, description FROM products WHERE cik = ?');
  const partnershipsStmt = db.prepare('SELECT partner_name, partnership_type, description, start_date FROM partnerships WHERE cik = ?');
  const affiliationsStmt = db.prepare('SELECT organization, role, start_date, source_description FROM affiliations WHERE cik = ?');
  const peopleStmt = db.prepare(`
    SELECT p.name, pr.role, pr.role_type, pr.period_start, pr.period_end
    FROM people p JOIN people_roles pr ON p.id = pr.person_id
    WHERE pr.cik = ? ORDER BY pr.role_type, pr.period_start
  `);
  let count = 0;

  for (const ticker of tickers) {
    const company = companyStmt.get(ticker.toUpperCase());
    if (!company || !company.summary) continue; // Skip companies without profiles

    const products = productsStmt.all(company.cik);
    const partnerships = partnershipsStmt.all(company.cik);
    const affiliations = affiliationsStmt.all(company.cik);
    const people = peopleStmt.all(company.cik);

    // Only export if there's meaningful profile data
    if (!products.length && !partnerships.length && !people.length && !company.summary) continue;

    const profileData = {
      schema: 'rootz.ai/sec-profile/v1',
      ticker: company.ticker,
      name: company.name,
      cik: company.cik,
      summary: company.summary,
      products: products.length ? products : undefined,
      partnerships: partnerships.length ? partnerships : undefined,
      affiliations: affiliations.length ? affiliations : undefined,
      people: people.length ? people : undefined,
      live_api: `https://origin.rootz.global/api/company/${company.ticker}/profile`,
    };

    const parentHash = createHash('sha256').update(company.cik).update('profile').digest('hex');
    profileData.origin = createOriginLeaf(profileData, parentHash, `profile:${company.cik}`);
    profileData._sync = syncBlock();

    writeIfChanged(join(OUTPUT_DIR, 'profiles', `${company.ticker}.json`), profileData);
    count++;
  }
  console.log(`  Profiles: ${count} exported`);
  return count;
}

// ============================================================
// Export: transcripts/{TICKER}/{QUARTER}.json
// ============================================================
function exportTranscripts(tickers) {
  console.log(`\nExporting transcripts...`);
  const tickerSet = new Set(tickers.map(t => t.toUpperCase()));
  const transcripts = db.prepare(`
    SELECT t.*, c.name as company_name FROM transcripts t
    LEFT JOIN companies c ON t.cik = c.cik
    WHERE t.extraction_status = 'extracted'
    ORDER BY t.ticker, t.call_date DESC
  `).all();

  const factsStmt = db.prepare(`
    SELECT fact_type, subject, predicate, object, value_numeric as value, value_unit as unit, confidence, topic
    FROM transcript_facts WHERE transcript_id = ? ORDER BY confidence DESC LIMIT 50
  `);
  const speakersStmt = db.prepare(`
    SELECT name, title, firm, speaker_type, mention_count
    FROM transcript_speakers WHERE transcript_id = ? ORDER BY mention_count DESC
  `);

  let count = 0;
  for (const t of transcripts) {
    if (!tickerSet.has(t.ticker.toUpperCase())) continue;

    const facts = factsStmt.all(t.id);
    const speakers = speakersStmt.all(t.id);
    const quarter = `${t.fiscal_quarter || 'Q0'}_${t.fiscal_year || 'FY0000'}`;

    const transcriptData = {
      schema: 'rootz.ai/sec-transcript/v1',
      ticker: t.ticker,
      company: t.company_name,
      title: t.title,
      fiscal_quarter: t.fiscal_quarter,
      fiscal_year: t.fiscal_year,
      call_date: t.call_date,
      word_count: t.word_count,
      speakers: speakers,
      facts: facts,
      qa_count: t.qa_question_count,
      live_api: `https://origin.rootz.global/api/company/${t.ticker}/transcripts`,
    };

    const parentHash = t.pdf_hash || createHash('sha256').update(t.ticker + quarter).digest('hex');
    transcriptData.origin = createOriginLeaf(transcriptData, parentHash, `transcript:${t.pdf_filename}`);
    transcriptData._sync = syncBlock();

    writeIfChanged(join(OUTPUT_DIR, 'transcripts', t.ticker, `${quarter}.json`), transcriptData);
    count++;
  }
  console.log(`  Transcripts: ${count} exported`);
  return count;
}

// ============================================================
// Export: facts/by-topic/{topic}.json
// ============================================================
function exportFactsByTopic(tickers) {
  console.log(`\nExporting facts by topic...`);
  const tickerSet = new Set(tickers.map(t => t.toUpperCase()));

  const topics = db.prepare(`
    SELECT DISTINCT topic FROM transcript_facts WHERE topic IS NOT NULL AND topic != ''
    ORDER BY topic
  `).all().map(r => r.topic);

  let count = 0;
  for (const topic of topics) {
    const rows = db.prepare(`
      SELECT tf.ticker, c.name as company_name, COUNT(*) as mentions,
        GROUP_CONCAT(DISTINCT tf.fiscal_quarter || '_' || tf.fiscal_year) as quarters
      FROM transcript_facts tf
      LEFT JOIN companies c ON tf.cik = c.cik
      WHERE tf.topic = ?
      GROUP BY tf.ticker
      ORDER BY mentions DESC
    `).all(topic);

    // Filter to our ticker set
    const filtered = rows.filter(r => tickerSet.has(r.ticker.toUpperCase()));
    if (!filtered.length) continue;

    const topicData = {
      schema: 'rootz.ai/topic-facts/v1',
      topic,
      label: topic.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
      companies: filtered.length,
      total_mentions: filtered.reduce((sum, r) => sum + r.mentions, 0),
      results: filtered.map(r => ({
        ticker: r.ticker,
        company: r.company_name,
        mentions: r.mentions,
        quarters: r.quarters ? r.quarters.split(',') : [],
      })),
      live_api: `https://origin.rootz.global/api/search/transcripts?topic=${encodeURIComponent(topic)}`,
    };

    const parentHash = createHash('sha256').update(`topic:${topic}`).digest('hex');
    topicData.origin = createOriginLeaf(topicData, parentHash, `topic:${topic}`);
    topicData._sync = syncBlock();

    writeIfChanged(join(OUTPUT_DIR, 'facts', 'by-topic', `${topic}.json`), topicData);
    count++;
  }
  console.log(`  Topics: ${count} exported`);
  return count;
}

// ============================================================
// Export: facts/by-company/{TICKER}.json
// ============================================================
function exportFactsByCompany(tickers) {
  console.log(`\nExporting facts by company...`);
  const factsStmt = db.prepare(`
    SELECT fact_type, subject, predicate, object, value_numeric as value, value_unit as unit, confidence, topic,
      fiscal_quarter, fiscal_year
    FROM transcript_facts WHERE UPPER(ticker) = ?
    ORDER BY confidence DESC
    LIMIT 200
  `);

  let count = 0;
  for (const ticker of tickers) {
    const facts = factsStmt.all(ticker.toUpperCase());
    if (!facts.length) continue;

    const companyFacts = {
      schema: 'rootz.ai/company-facts/v1',
      ticker: ticker.toUpperCase(),
      total_facts: facts.length,
      by_type: {},
      facts: facts,
      live_api: `https://origin.rootz.global/api/company/${ticker}/transcripts`,
    };

    // Group by type for summary
    for (const f of facts) {
      companyFacts.by_type[f.fact_type] = (companyFacts.by_type[f.fact_type] || 0) + 1;
    }

    const parentHash = createHash('sha256').update(`facts:${ticker}`).digest('hex');
    companyFacts.origin = createOriginLeaf(companyFacts, parentHash, `facts:${ticker}`);
    companyFacts._sync = syncBlock();

    writeIfChanged(join(OUTPUT_DIR, 'facts', 'by-company', `${ticker.toUpperCase()}.json`), companyFacts);
    count++;
  }
  console.log(`  Company facts: ${count} exported`);
  return count;
}

// ============================================================
// Export: topics/index.json
// ============================================================
function exportTopicIndex() {
  console.log(`\nExporting topic index...`);
  const topics = db.prepare(`
    SELECT topic, COUNT(DISTINCT ticker) as companies, COUNT(*) as total_facts
    FROM transcript_facts
    WHERE topic IS NOT NULL AND topic != ''
    GROUP BY topic
    ORDER BY total_facts DESC
  `).all();

  const index = {
    schema: 'rootz.ai/topic-index/v1',
    total_topics: topics.length,
    topics: topics.map(t => ({
      topic: t.topic,
      label: t.topic.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
      companies: t.companies,
      facts: t.total_facts,
      file: `../facts/by-topic/${t.topic}.json`,
    })),
    live_api: 'https://origin.rootz.global/api/topics',
  };

  const parentHash = createHash('sha256').update('topic-index').digest('hex');
  index.origin = createOriginLeaf(index, parentHash, 'topic-index');
  index._sync = syncBlock();

  writeIfChanged(join(OUTPUT_DIR, 'topics', 'index.json'), index);
  return topics.length;
}

// ============================================================
// Export: speakers/index.json
// ============================================================
function exportSpeakerIndex(tickers) {
  console.log(`\nExporting speaker index...`);
  const tickerPlaceholders = tickers.map(() => '?').join(',');
  const speakers = db.prepare(`
    SELECT normalized_name, name, firm, speaker_type,
      COUNT(DISTINCT ticker) as companies,
      COUNT(*) as appearances,
      GROUP_CONCAT(DISTINCT ticker) as tickers
    FROM transcript_speakers
    WHERE UPPER(ticker) IN (${tickerPlaceholders})
    GROUP BY normalized_name
    HAVING companies > 1
    ORDER BY companies DESC, appearances DESC
    LIMIT 500
  `).all(tickers.map(t => t.toUpperCase()));

  const index = {
    schema: 'rootz.ai/speaker-index/v1',
    total_speakers: speakers.length,
    note: 'Speakers who appear across multiple companies (analysts, advisors)',
    speakers: speakers.map(s => ({
      name: s.name,
      firm: s.firm,
      type: s.speaker_type,
      companies: s.companies,
      appearances: s.appearances,
      tickers: s.tickers ? s.tickers.split(',') : [],
    })),
    live_api: 'https://origin.rootz.global/api/speakers',
  };

  const parentHash = createHash('sha256').update('speaker-index').digest('hex');
  index.origin = createOriginLeaf(index, parentHash, 'speaker-index');
  index._sync = syncBlock();

  writeIfChanged(join(OUTPUT_DIR, 'speakers', 'index.json'), index);
  return speakers.length;
}

// ============================================================
// Export: meta/stats.json + meta/last-sync.json
// ============================================================
function exportMeta(stats) {
  console.log(`\nExporting meta...`);
  const dbStats = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM companies WHERE ticker IS NOT NULL) as total_companies,
      (SELECT COUNT(*) FROM companies WHERE summary IS NOT NULL AND summary != '') as total_profiles,
      (SELECT COUNT(*) FROM transcripts WHERE extraction_status = 'extracted') as total_transcripts,
      (SELECT COUNT(*) FROM transcript_facts) as total_facts,
      (SELECT COUNT(DISTINCT topic) FROM transcript_facts WHERE topic IS NOT NULL) as total_topics,
      (SELECT COUNT(DISTINCT normalized_name) FROM transcript_speakers) as total_speakers,
      (SELECT COUNT(*) FROM filings) as total_filings
  `).get();

  const metaStats = {
    schema: 'rootz.ai/meta-stats/v1',
    database_totals: dbStats,
    export_counts: stats,
    exported_at: new Date().toISOString(),
    live_api: 'https://origin.rootz.global',
    note: 'This mirror contains a subset. Full data available via the live API and MCP tools.',
  };
  writeIfChanged(join(OUTPUT_DIR, 'meta', 'stats.json'), metaStats);

  const lastSync = {
    timestamp: new Date().toISOString(),
    tickers_exported: stats.companies,
    profiles_exported: stats.profiles,
    transcripts_exported: stats.transcripts,
    next_sync: 'Daily at 06:00 UTC',
    server: 'origin.rootz.global',
  };
  writeIfChanged(join(OUTPUT_DIR, 'meta', 'last-sync.json'), lastSync);
}

// ============================================================
// Main
// ============================================================
function main() {
  const startTime = Date.now();
  const tickers = getExportTickers();
  console.log(`\n=== Origin GitHub Exporter ===`);
  console.log(`Output: ${OUTPUT_DIR}`);
  console.log(`Tickers: ${tickers.length}${TOP100 ? ' (Fortune 500 top 100)' : ''}`);
  console.log(`Dry run: ${DRY_RUN}`);

  mkdirSync(OUTPUT_DIR, { recursive: true });

  const stats = {
    companies: exportCompanies(tickers),
    profiles: exportProfiles(tickers),
    transcripts: exportTranscripts(tickers),
    topics: exportFactsByTopic(tickers),
    company_facts: exportFactsByCompany(tickers),
    topic_index: exportTopicIndex(),
    speakers: exportSpeakerIndex(tickers),
  };

  exportMeta(stats);

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n=== Export Complete ===`);
  console.log(`  Files written: ${filesWritten}`);
  console.log(`  Files unchanged: ${filesUnchanged}`);
  console.log(`  Time: ${elapsed}s`);
  console.log(`  Stats:`, JSON.stringify(stats, null, 2));

  db.close();
}

main();
