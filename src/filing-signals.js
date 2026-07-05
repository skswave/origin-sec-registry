/**
 * Filing Signal Scanner — Searches 10-K markdown filings for real investor signals.
 * Reads the actual text. No AI hallucination. Every result traces to an accession number.
 *
 * Usage:
 *   node src/filing-signals.js --scan                    — Scan all filings, build signal index
 *   node src/filing-signals.js --search capex            — Search for signal pattern
 *   node src/filing-signals.js --sleepers                — Find sleeper companies from signals
 *   node src/filing-signals.js --company NVDA            — All signals for one company
 *
 * Signals detected:
 *   capex_increase    — capital expenditure language + growth indicators
 *   restructuring     — organizational changes, segment redefinition
 *   ai_adoption       — artificial intelligence integration beyond buzzwords
 *   backlog_growth    — demand signals, order backlog, RPO growth
 *   platform_shift    — business model transformation language
 *   risk_concentration — customer/supplier/geographic concentration warnings
 *   margin_pressure   — cost pressure, margin decline language
 *   growth_inflection — revenue acceleration, inflection language
 */
import db from './db.js';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data', 'filings');

// Ensure signals table exists
db.exec(`
  CREATE TABLE IF NOT EXISTS filing_signals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    accession TEXT NOT NULL,
    form_type TEXT,
    filed_date TEXT,
    signal_type TEXT NOT NULL,
    signal_strength INTEGER,        -- 0-100
    match_count INTEGER,
    context_preview TEXT,           -- first match with surrounding text
    section TEXT,                   -- which section (mdna, risk_factors, business, etc.)
    origin_leaf TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ticker, accession, signal_type)
  );
  CREATE INDEX IF NOT EXISTS idx_signals_ticker ON filing_signals(ticker);
  CREATE INDEX IF NOT EXISTS idx_signals_type ON filing_signals(signal_type);
  CREATE INDEX IF NOT EXISTS idx_signals_strength ON filing_signals(signal_strength DESC);
`);

// ============================================================
// Signal Definitions — what we look for in the actual text
// ============================================================
const SIGNALS = [
  {
    type: 'capex_increase',
    label: 'Capital Expenditure Growth',
    patterns: [
      /capital expenditures?\s+(?:increased|grew|rose|expanded|significantly)/gi,
      /increase[ds]?\s+(?:in\s+)?capital\s+(?:expenditures?|spending)/gi,
      /(?:capex|capital\s+expenditures?)\s+(?:of\s+)?\$[\d,.]+\s*(?:billion|million)/gi,
      /invest(?:ed|ing|ment)\s+(?:significantly|substantially|heavily)\s+in\s+(?:infrastructure|capacity|facilities)/gi,
    ],
    boostPatterns: [/data\s+center/gi, /AI\s+infrastructure/gi, /capacity\s+expansion/gi],
  },
  {
    type: 'restructuring',
    label: 'Organizational Restructuring',
    patterns: [
      /restructuring\s+(?:charges?|costs?|plan|program|initiative)/gi,
      /(?:reorganiz|restructur)\w+\s+(?:our|the)\s+(?:business|operations|organization|segments?)/gi,
      /(?:new|revised|updated)\s+(?:reportable\s+)?segment/gi,
      /segment\s+(?:renam|redefin|reorganiz|realign)/gi,
    ],
    boostPatterns: [/workforce\s+reduction/gi, /facility\s+closur/gi, /strategic\s+(?:review|transformation)/gi],
  },
  {
    type: 'ai_adoption',
    label: 'AI Integration (Beyond Buzzwords)',
    patterns: [
      /(?:deploy|implement|integrat)\w+\s+(?:artificial\s+intelligence|AI|machine\s+learning)\s+(?:into|across|throughout)/gi,
      /AI[- ](?:powered|enabled|driven|native)\s+(?:platform|product|solution|service|tool)/gi,
      /(?:generative\s+AI|large\s+language\s+model|LLM|foundation\s+model)/gi,
      /AI\s+(?:revenue|monetiz|contribut)/gi,
    ],
    boostPatterns: [/production\s+deployment/gi, /customer\s+adoption/gi, /AI\s+(?:backlog|pipeline|demand)/gi],
  },
  {
    type: 'backlog_growth',
    label: 'Demand / Backlog Signals',
    patterns: [
      /(?:backlog|RPO|remaining\s+performance\s+obligations?)\s+(?:increased|grew|rose|of\s+\$)/gi,
      /(?:record|strong|robust|growing)\s+(?:backlog|order\s+book|pipeline|demand)/gi,
      /demand\s+(?:exceed|outpac|outstrip)\w*\s+(?:supply|capacity|production)/gi,
      /(?:order|booking)s?\s+(?:increased|grew|rose)\s+(?:\d|significantly|substantially)/gi,
    ],
    boostPatterns: [/supply\s+constrain/gi, /capacity\s+limit/gi, /wait\s+list/gi],
  },
  {
    type: 'platform_shift',
    label: 'Business Model / Platform Transformation',
    patterns: [
      /transform(?:ing|ation|ed)\s+(?:our|the)\s+(?:business|company|model|operations)/gi,
      /(?:shift|transition|pivot)\w*\s+(?:from|to|toward)\s+(?:a\s+)?(?:platform|subscription|SaaS|recurring|cloud)/gi,
      /(?:platform|subscription|recurring\s+revenue)\s+(?:model|approach|strategy)\s+(?:now|represents?|account)/gi,
      /(?:new|emerging|adjacent)\s+(?:market|business\s+line|revenue\s+stream|growth\s+vector)/gi,
    ],
    boostPatterns: [/recurring\s+revenue/gi, /annual\s+recurring/gi, /ARR/g],
  },
  {
    type: 'risk_concentration',
    label: 'Concentration Risk',
    patterns: [
      /(?:single|one|two|three)\s+customer[s]?\s+(?:accounted|represented|comprised)\s+(?:for\s+)?(?:approximately\s+)?\d+%/gi,
      /(?:significant|substantial)\s+(?:portion|percentage|concentration)\s+of\s+(?:our\s+)?(?:revenue|sales|business)/gi,
      /(?:loss|termination)\s+of\s+(?:any|one|a)\s+(?:significant|major|key)\s+customer/gi,
      /geographic(?:al)?\s+concentration/gi,
    ],
    boostPatterns: [/(?:China|Taiwan|single\s+source)/gi],
  },
  {
    type: 'margin_pressure',
    label: 'Margin Pressure',
    patterns: [
      /(?:gross|operating|net)\s+margin[s]?\s+(?:decreased|declined|compressed|pressured|lower)/gi,
      /(?:cost|expense)s?\s+(?:increased|rose|grew)\s+(?:faster|more\s+rapidly)\s+than\s+revenue/gi,
      /(?:pricing|competitive)\s+pressure/gi,
      /(?:inflationary|cost)\s+(?:headwind|pressure|challenge|impact)/gi,
    ],
    boostPatterns: [/margin\s+compression/gi, /cost\s+of\s+(?:revenue|goods)\s+increased/gi],
  },
  {
    type: 'growth_inflection',
    label: 'Growth Inflection',
    patterns: [
      /revenue\s+(?:increased|grew|rose)\s+(?:\d+%|\$[\d,.]+\s*(?:billion|million))/gi,
      /(?:record|all[- ]time\s+high|strongest|best)\s+(?:revenue|quarter|year|results)/gi,
      /(?:accelerat|inflect)\w+\s+(?:revenue|growth|demand|adoption)/gi,
      /(?:sequential|year[- ]over[- ]year)\s+(?:revenue\s+)?(?:growth|increase)\s+of\s+\d+%/gi,
    ],
    boostPatterns: [/exceeded?\s+(?:guidance|expectations)/gi, /raised?\s+(?:our\s+)?(?:guidance|outlook)/gi],
  },
  {
    type: 'risk_factor',
    label: 'Risk Factors & Material Threats',
    patterns: [
      /(?:material|significant|substantial)\s+(?:adverse|negative)\s+(?:effect|impact|consequence)/gi,
      /(?:risk|uncertainty|threat)\s+(?:that|which)\s+(?:could|may|might)\s+(?:materially|significantly|adversely)/gi,
      /(?:loss|termination|disruption)\s+of\s+(?:key|major|significant|critical)\s+(?:customer|supplier|partner|contract|license)/gi,
      /(?:litigation|lawsuit|regulatory\s+action|investigation|enforcement)\s+(?:pending|ongoing|threatened|commenced)/gi,
      /(?:cyber|data\s+breach|security\s+incident|ransomware|unauthorized\s+access)/gi,
      /(?:geopolitical|tariff|sanction|trade\s+restriction|export\s+control)\s+(?:risk|impact|exposure|uncertainty)/gi,
      /(?:climate|environmental|ESG)\s+(?:risk|regulation|compliance|liability)/gi,
      /(?:key\s+person|management|executive)\s+(?:departure|loss|transition|succession)/gi,
    ],
    boostPatterns: [
      /Item\s+1A[\.\s]+Risk\s+Factors/gi,
      /(?:could|would)\s+(?:have\s+)?a\s+material\s+adverse/gi,
      /(?:we\s+)?(?:cannot|may\s+not\s+be\s+able\s+to)\s+(?:assure|guarantee|predict)/gi,
    ],
  },
  {
    type: 'strategic_event',
    label: 'Strategic Events (Investments, Acquisitions, Partnerships, Exec Changes)',
    patterns: [
      /(?:acquired|acquisition|acquiring|purchased|purchase\s+of)\s+(?:\w+\s+){0,3}(?:for|at|in\s+a)\s+(?:approximately\s+)?\$/gi,
      /(?:invested|investment|stake)\s+(?:of\s+)?\$[\d,.]+\s*(?:billion|million)/gi,
      /(?:entered\s+into|signed|announced|completed)\s+(?:a\s+)?(?:definitive|strategic|partnership|joint\s+venture|licensing)\s+(?:agreement|partnership|arrangement)/gi,
      /(?:appointed|named|elected|promoted)\s+(?:\w+\s+){1,4}(?:as\s+)?(?:chief|CEO|CFO|COO|CTO|president|chairman|director|officer)/gi,
      /(?:departed|resigned|retired|stepped\s+down|terminated)\s+(?:as\s+)?(?:chief|CEO|CFO|COO|CTO|president|chairman|director)/gi,
      /(?:merger|spin[- ]off|divestiture|carve[- ]out|separation)\s+(?:of|with|from|into)/gi,
      /(?:government|treasury|CHIPS\s+Act|federal)\s+(?:grant|investment|subsidy|funding|award)\s+(?:of\s+)?\$/gi,
    ],
    boostPatterns: [
      /(?:closed|completed|finalized)\s+(?:the\s+)?(?:acquisition|transaction|deal|investment)/gi,
      /(?:board\s+of\s+directors|shareholder)\s+(?:approved|authorized)/gi,
      /(?:transformative|landmark|historic|significant)\s+(?:transaction|deal|partnership|milestone)/gi,
    ],
  },
];

// ============================================================
// Extract context around a match (±200 chars)
// ============================================================
function extractContext(text, match, radius = 200) {
  const idx = text.indexOf(match);
  if (idx < 0) return match;
  const start = Math.max(0, idx - radius);
  const end = Math.min(text.length, idx + match.length + radius);
  return text.substring(start, end).replace(/\n+/g, ' ').trim();
}

// ============================================================
// Scan one filing for all signals
// ============================================================
function scanFiling(ticker, accession, formType, filedDate, cik) {
  const mdPath = join(DATA_DIR, ticker, `${accession}.md`);
  if (!existsSync(mdPath)) return [];

  const md = readFileSync(mdPath, 'utf-8');
  const results = [];

  for (const signal of SIGNALS) {
    let totalMatches = 0;
    let firstContext = '';
    let boostCount = 0;

    for (const pattern of signal.patterns) {
      pattern.lastIndex = 0;
      const matches = md.match(pattern);
      if (matches) {
        totalMatches += matches.length;
        if (!firstContext && matches[0]) {
          firstContext = extractContext(md, matches[0]);
        }
      }
    }

    if (totalMatches === 0) continue;

    // Boost score if supporting patterns also match
    for (const bp of signal.boostPatterns || []) {
      bp.lastIndex = 0;
      const bm = md.match(bp);
      if (bm) boostCount += bm.length;
    }

    // Strength: base from match count, boosted by supporting evidence
    let strength = Math.min(100, Math.round(totalMatches * 8 + boostCount * 5));

    results.push({
      ticker, cik, accession, formType, filedDate,
      signalType: signal.type,
      strength,
      matchCount: totalMatches,
      contextPreview: firstContext.substring(0, 500),
      section: 'full_filing', // TODO: detect which section the match is in
    });
  }

  return results;
}

// ============================================================
// Scan all filings
// ============================================================
function scanAll() {
  const filings = db.prepare(`
    SELECT f.accession, f.form_type, f.filed_date, f.cik, c.ticker
    FROM filings f JOIN companies c ON f.cik = c.cik
    WHERE f.markdown_words IS NOT NULL AND c.ticker IS NOT NULL
    ORDER BY c.ticker
  `).all();

  console.log(`\nScanning ${filings.length} filings for signals...\n`);

  const insertStmt = db.prepare(`
    INSERT OR REPLACE INTO filing_signals
    (ticker, cik, accession, form_type, filed_date, signal_type, signal_strength,
     match_count, context_preview, section)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let processed = 0, signalsFound = 0;
  const startTime = Date.now();

  const tx = db.transaction(() => {
    for (const f of filings) {
      const signals = scanFiling(f.ticker, f.accession, f.form_type, f.filed_date, f.cik);
      for (const s of signals) {
        insertStmt.run(s.ticker, s.cik, s.accession, s.formType, s.filedDate,
          s.signalType, s.strength, s.matchCount, s.contextPreview, s.section);
        signalsFound++;
      }
      processed++;
      if (processed % 500 === 0) {
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
        console.log(`  ${processed}/${filings.length} scanned, ${signalsFound} signals found (${elapsed}s)`);
      }
    }
  });
  tx();

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\nDone: ${processed} filings scanned, ${signalsFound} signals found in ${elapsed}s`);

  // Summary by signal type
  const summary = db.prepare('SELECT signal_type, COUNT(*) as n, AVG(signal_strength) as avg_strength FROM filing_signals GROUP BY signal_type ORDER BY n DESC').all();
  console.log('\nSignal Summary:');
  console.log('Type'.padEnd(25) + 'Count'.padStart(7) + 'Avg Strength'.padStart(14));
  console.log('-'.repeat(46));
  for (const s of summary) {
    console.log(s.signal_type.padEnd(25) + s.n.toString().padStart(7) + Math.round(s.avg_strength).toString().padStart(14));
  }
}

// ============================================================
// Search for a specific signal
// ============================================================
function searchSignal(signalType) {
  const results = db.prepare(`
    SELECT s.ticker, c.name, c.exchange, s.signal_strength, s.match_count,
           s.context_preview, s.filed_date, s.accession
    FROM filing_signals s
    JOIN companies c ON s.ticker = c.ticker
    WHERE s.signal_type = ?
    ORDER BY s.signal_strength DESC
    LIMIT 30
  `).all(signalType);

  console.log(`\n=== Top ${signalType} signals ===\n`);
  console.log('Ticker'.padEnd(8) + 'Str'.padStart(4) + ' Hits'.padStart(5) + '  ' + 'Exchange'.padEnd(10) + 'Company'.padEnd(40) + 'Filed');
  console.log('-'.repeat(85));
  for (const r of results) {
    console.log(r.ticker.padEnd(8) + r.signal_strength.toString().padStart(4) + r.match_count.toString().padStart(5) + '  ' + (r.exchange || '').padEnd(10) + (r.name || '').substring(0, 38).padEnd(40) + (r.filed_date || ''));
  }

  // Show context for top 5
  console.log('\n--- Context (top 5) ---');
  for (const r of results.slice(0, 5)) {
    console.log(`\n${r.ticker} (strength: ${r.signal_strength}):`);
    console.log(`  ${r.context_preview?.substring(0, 300)}...`);
  }
}

// ============================================================
// Find sleepers — companies with strong signals but low visibility
// ============================================================
function findSleepers() {
  // Sleeper = strong signals + Nasdaq/small exchange + not in the usual AI/tech names
  const megaCaps = ['AAPL', 'MSFT', 'GOOGL', 'GOOG', 'AMZN', 'NVDA', 'META', 'TSLA', 'BRK', 'JPM', 'V', 'UNH', 'MA', 'JNJ', 'WMT', 'PG', 'XOM', 'HD', 'CVX', 'LLY'];

  const sleepers = db.prepare(`
    SELECT s.ticker, c.name, c.exchange, c.sic_description,
           COUNT(DISTINCT s.signal_type) as signal_diversity,
           MAX(s.signal_strength) as max_strength,
           SUM(s.match_count) as total_matches,
           GROUP_CONCAT(DISTINCT s.signal_type) as signal_types
    FROM filing_signals s
    JOIN companies c ON s.ticker = c.ticker
    WHERE s.signal_strength >= 30
      AND s.ticker NOT IN (${megaCaps.map(() => '?').join(',')})
    GROUP BY s.ticker
    HAVING signal_diversity >= 3
    ORDER BY signal_diversity DESC, max_strength DESC
    LIMIT 30
  `).all(...megaCaps);

  console.log(`\n=== Sleeper Companies — Multiple Strong Signals ===\n`);
  console.log('Ticker'.padEnd(8) + 'Div'.padStart(4) + 'Max'.padStart(5) + 'Hits'.padStart(6) + '  ' + 'Exchange'.padEnd(10) + 'Company'.padEnd(35) + 'Signals');
  console.log('-'.repeat(110));
  for (const r of sleepers) {
    console.log(r.ticker.padEnd(8) + r.signal_diversity.toString().padStart(4) + r.max_strength.toString().padStart(5) + r.total_matches.toString().padStart(6) + '  ' + (r.exchange || '').padEnd(10) + (r.name || '').substring(0, 33).padEnd(35) + (r.signal_types || ''));
  }
}

// ============================================================
// Signals for one company
// ============================================================
function companySignals(ticker) {
  const signals = db.prepare(`
    SELECT signal_type, signal_strength, match_count, context_preview, filed_date, accession
    FROM filing_signals WHERE UPPER(ticker) = ?
    ORDER BY signal_strength DESC
  `).all(ticker.toUpperCase());

  const company = db.prepare('SELECT name, exchange FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());

  console.log(`\n=== ${company?.name || ticker} (${ticker}) — Filing Signals ===\n`);
  if (signals.length === 0) { console.log('No signals found. Run --scan first.'); return; }

  for (const s of signals) {
    console.log(`${s.signal_type.padEnd(25)} strength: ${s.signal_strength}  matches: ${s.match_count}  filed: ${s.filed_date}`);
    console.log(`  ${s.context_preview?.substring(0, 250)}...`);
    console.log('');
  }
}

// ============================================================
// Main
// ============================================================
const args = process.argv.slice(2);

if (args[0] === '--scan') {
  scanAll();
} else if (args[0] === '--search') {
  searchSignal(args[1] || 'capex_increase');
} else if (args[0] === '--sleepers') {
  findSleepers();
} else if (args[0] === '--company') {
  companySignals(args[1] || 'NVDA');
} else {
  console.log('Usage:');
  console.log('  --scan              Scan all filings for signals');
  console.log('  --search <signal>   Search for: capex_increase, restructuring, ai_adoption,');
  console.log('                      backlog_growth, platform_shift, risk_concentration,');
  console.log('                      margin_pressure, growth_inflection');
  console.log('  --sleepers          Find sleeper companies with multiple strong signals');
  console.log('  --company <TICKER>  All signals for one company');
}
