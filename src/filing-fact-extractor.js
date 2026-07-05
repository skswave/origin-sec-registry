/**
 * Filing Fact Extractor — Extract searchable facts from AI-extracted profiles + raw 10-K text
 *
 * This runs on the SERVER where the extracted profiles and raw filings live.
 * It processes the 993+ JSON profiles in data/extracted/ and the raw text in data/raw/
 * to generate topic_mention and metric facts in the transcript_facts table.
 *
 * This gives us facts for ALL profiled companies — not just the ones with transcripts.
 * $0 cost — no API calls, just regex extraction on existing data.
 *
 * Usage:
 *   node src/filing-fact-extractor.js              # process all unprocessed
 *   node src/filing-fact-extractor.js AAPL NVDA    # specific tickers
 *   node src/filing-fact-extractor.js --reparse    # re-extract all
 */
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Handle both local and server paths
let db;
try {
  const dbMod = await import('./db.js');
  db = dbMod.default;
} catch {
  const Database = (await import('better-sqlite3')).default;
  db = new Database(join(__dirname, '..', 'data', 'registry.db'));
}

const EXTRACTED_DIR = join(__dirname, '..', 'data', 'extracted');
const RAW_DIR = join(__dirname, '..', 'data', 'raw');

// Topic patterns (same as transcript-parser)
const TOPIC_PATTERNS = [
  { regex: /\b(?:artificial intelligence|AI\b|machine learning|ML\b|deep learning|neural network|large language model|LLM|generative AI|gen\s*AI)/gi, topic: 'ai', label: 'Artificial Intelligence' },
  { regex: /\b(?:data center|data centre|datacenter|hyperscale|cloud infrastructure)/gi, topic: 'data_center', label: 'Data Center' },
  { regex: /\b(?:cloud computing|cloud services|cloud platform|IaaS|PaaS|SaaS|multi-cloud|hybrid cloud)/gi, topic: 'cloud', label: 'Cloud Computing' },
  { regex: /\b(?:quantum computing|quantum|post-quantum|PQC)/gi, topic: 'quantum', label: 'Quantum Computing' },
  { regex: /\b(?:cybersecurity|cyber security|zero trust|encryption|ransomware|threat detection)/gi, topic: 'cybersecurity', label: 'Cybersecurity' },
  { regex: /\b(?:trusted computing|TPM|trusted platform|attestation|secure boot|TCG|TCPA)/gi, topic: 'trusted_computing', label: 'Trusted Computing' },
  { regex: /\b(?:blockchain|cryptocurrency|crypto|web3|DeFi|smart contract|digital asset)/gi, topic: 'blockchain', label: 'Blockchain & Crypto' },
  { regex: /\b(?:data wallet|digital wallet|identity wallet)/gi, topic: 'data_wallet', label: 'Data Wallet' },
  { regex: /\b(?:GPU|graphics processing|accelerator|tensor core)/gi, topic: 'gpu', label: 'GPU & Accelerators' },
  { regex: /\b(?:semiconductor|chip|fabrication|foundry|TSMC|process node)/gi, topic: 'semiconductor', label: 'Semiconductor' },
  { regex: /\b(?:autonomous|self-driving|ADAS|autonomous vehicle|robotaxi)/gi, topic: 'autonomous', label: 'Autonomous Vehicles' },
  { regex: /\b(?:robot(?:ic)?s?|humanoid|physical AI)/gi, topic: 'robotics', label: 'Robotics' },
  { regex: /\b(?:CapEx|capital expenditure|capital spending)/gi, topic: 'capex', label: 'Capital Expenditure' },
  { regex: /\b(?:supply chain|inventory|backlog)/gi, topic: 'supply_chain', label: 'Supply Chain' },
  { regex: /\b(?:regulation|regulatory|compliance|antitrust)/gi, topic: 'regulation', label: 'Regulation' },
  { regex: /\b(?:enterprise|digital transformation)/gi, topic: 'enterprise', label: 'Enterprise' },
  { regex: /\b(?:gaming|esports)/gi, topic: 'gaming', label: 'Gaming' },
  { regex: /\b(?:automotive|vehicle|EV\b|electric vehicle)/gi, topic: 'automotive', label: 'Automotive' },
  { regex: /\b(?:healthcare|drug discovery|genomics|medical|pharma|biologic|therapeutic)/gi, topic: 'healthcare', label: 'Healthcare & Bio' },
  { regex: /\b(?:inference|training|pre-training|FLOPS|throughput)/gi, topic: 'ai_compute', label: 'AI Compute' },
  { regex: /\b(?:CUDA|software stack|developer|ecosystem|platform)/gi, topic: 'platform', label: 'Platform & Ecosystem' },
  { regex: /\b(?:networking|Ethernet|switch|interconnect)/gi, topic: 'networking', label: 'Networking' },
  { regex: /\b(?:sovereign|sovereignty|national security|government|defense)/gi, topic: 'sovereign', label: 'Sovereign & Government' },
];

function extractTopicFacts(text, ticker) {
  const facts = [];
  const seen = new Set();

  for (const { regex, topic, label } of TOPIC_PATTERNS) {
    regex.lastIndex = 0;
    const matches = text.match(regex);
    if (matches && matches.length > 0) {
      const key = `topic:${ticker}:${topic}`;
      if (!seen.has(key)) {
        seen.add(key);
        regex.lastIndex = 0;
        const idx = text.search(regex);
        facts.push({
          fact_type: 'topic_mention',
          subject: ticker,
          predicate: 'discussed_in_filing',
          object: label,
          topic,
          value_numeric: matches.length,
          value_unit: 'mentions',
          confidence: Math.min(0.7 + (matches.length * 0.02), 0.95),
          context_preview: text.substring(Math.max(0, idx - 80), idx + 200).trim().substring(0, 200),
          speaker: null,
          speaker_type: 'filing',
        });
      }
    }
  }

  // Revenue metrics from filing text
  const metricPatterns = [
    { regex: /revenue\s+(?:of\s+)?\$([0-9,.]+)\s*(billion|million)/gi, subject: 'revenue' },
    { regex: /(?:net\s+)?(?:income|earnings)\s+(?:of\s+)?\$([0-9,.]+)\s*(billion|million)/gi, subject: 'net income' },
    { regex: /(?:eps|earnings per share)\s+(?:of\s+|was\s+)?\$([0-9.]+)/gi, subject: 'EPS' },
  ];

  for (const { regex: re, subject } of metricPatterns) {
    re.lastIndex = 0;
    let match;
    while ((match = re.exec(text)) !== null) {
      const value = parseFloat(match[1].replace(/,/g, ''));
      const unit = match[2] || null;
      const key = `metric:${subject}:${value}`;
      if (!seen.has(key)) {
        seen.add(key);
        facts.push({
          fact_type: 'metric',
          subject: `${ticker} ${subject}`,
          predicate: 'reported_in_filing',
          object: `$${match[1]} ${unit || ''}`.trim(),
          topic: subject.replace(/\s+/g, '_').toLowerCase(),
          value_numeric: value,
          value_unit: unit,
          confidence: 0.85,
          context_preview: text.substring(Math.max(0, match.index - 80), match.index + match[0].length + 80).trim().substring(0, 200),
          speaker: null,
          speaker_type: 'filing',
        });
      }
    }
  }

  return facts;
}

async function main() {
  const args = process.argv.slice(2);
  const reparse = args.includes('--reparse');
  const filterTickers = args.filter(a => !a.startsWith('--')).map(a => a.toUpperCase());

  console.log('Filing Fact Extractor — Extract facts from 10-K profiles + raw text');
  console.log('$0 cost — no API calls, regex extraction on existing data');
  console.log('='.repeat(60));

  if (!existsSync(EXTRACTED_DIR)) {
    console.log('No extracted profiles directory');
    return;
  }

  let files = readdirSync(EXTRACTED_DIR).filter(f => f.endsWith('.json'));
  if (filterTickers.length > 0) {
    files = files.filter(f => filterTickers.some(t => f.startsWith(t + '_')));
  }

  console.log(`Found ${files.length} extracted profiles`);

  // Skip already processed (check if ticker has filing-source facts)
  if (!reparse) {
    const processed = new Set();
    try {
      db.prepare("SELECT DISTINCT ticker FROM transcript_facts WHERE speaker_type = 'filing'").all()
        .forEach(r => processed.add(r.ticker));
    } catch {}
    const before = files.length;
    files = files.filter(f => !processed.has(f.split('_')[0]));
    console.log(`Already processed: ${before - files.length}, New: ${files.length}`);
  }

  if (files.length === 0) {
    console.log('All profiles already processed.');
    return;
  }

  const factStmt = db.prepare(`
    INSERT OR IGNORE INTO transcript_facts (
      transcript_id, ticker, cik, fact_type, subject, predicate, object,
      topic, value_numeric, value_unit, confidence, context_preview,
      speaker, speaker_type, source_pdf_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let totalFacts = 0;
  let companiesProcessed = 0;

  for (const file of files) {
    try {
      const ticker = file.split('_')[0];
      const profile = JSON.parse(readFileSync(join(EXTRACTED_DIR, file), 'utf8'));
      const cik = profile.cik || null;

      // Build text from profile summary + products + raw filing
      let text = '';
      if (profile.data?.summary) text += profile.data.summary + ' ';
      if (profile.data?.products) {
        profile.data.products.forEach(p => {
          text += (p.name || '') + ' ' + (p.description || '') + ' ';
        });
      }

      // Try to read raw filing text too
      const rawFile = file.replace('.json', '.txt').replace(ticker + '_', cik?.replace(/^0+/, '') + '_');
      const rawPath = join(RAW_DIR, rawFile);
      if (existsSync(rawPath)) {
        const rawText = readFileSync(rawPath, 'utf8');
        // Only use first 50K chars to avoid noise from XBRL
        if (!rawText.startsWith('10-K') && rawText.length > 100) {
          text += rawText.substring(0, 50000);
        }
      }

      if (text.length < 100) continue;

      const contentHash = createHash('sha384').update(text).digest('hex');
      const facts = extractTopicFacts(text, ticker);

      for (const f of facts) {
        try {
          factStmt.run(
            null, ticker, cik,
            f.fact_type, f.subject, f.predicate, f.object,
            f.topic, f.value_numeric, f.value_unit, f.confidence, f.context_preview,
            f.speaker, f.speaker_type, contentHash
          );
        } catch {}
      }

      totalFacts += facts.length;
      companiesProcessed++;

      if (companiesProcessed % 50 === 0) {
        console.log(`  Processed ${companiesProcessed}... (${ticker}: ${facts.length} facts, total: ${totalFacts})`);
      }
    } catch (e) {
      // Skip errors silently
    }
  }

  console.log();
  console.log('='.repeat(60));
  console.log(`Companies processed: ${companiesProcessed}`);
  console.log(`Facts extracted: ${totalFacts}`);
  console.log(`Total facts in DB: ${db.prepare('SELECT COUNT(*) as n FROM transcript_facts').get().n}`);
  console.log(`Companies with facts: ${db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM transcript_facts').get().n}`);
}

main().catch(e => { console.error('Fatal:', e); process.exit(1); });
