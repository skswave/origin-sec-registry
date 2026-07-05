/**
 * Press Release Parser — Extract facts from HTML press releases
 *
 * These are earnings announcements downloaded from company IR sites.
 * They contain revenue, EPS, guidance, and key metrics — same data as transcripts.
 *
 * We already have 410 PR files from 124 companies sitting in data/ir/press-releases/.
 * This parser strips HTML, extracts text, and runs the same fact extraction pipeline.
 *
 * Usage:
 *   node src/pr-parser.js              # parse all unprocessed PRs
 *   node src/pr-parser.js AAPL         # parse specific ticker
 *   node src/pr-parser.js --reparse    # re-extract all
 */
import 'dotenv/config';
import { createHash } from 'crypto';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import db from './db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PR_DIR = join(__dirname, '..', 'data', 'ir', 'press-releases');
const SNAPSHOTS_DIR = join(__dirname, '..', 'data', 'ir', 'snapshots');

function hashContent(content) {
  return createHash('sha384').update(content).digest('hex');
}

function originLeaf(contentHash, parentHash, timestamp) {
  return createHash('sha256')
    .update(contentHash)
    .update(parentHash || 'root')
    .update(timestamp)
    .digest('hex');
}

// Strip HTML tags and extract readable text
function htmlToText(html) {
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, '')
    .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, '')
    .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#\d+;/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Extract title from HTML
function extractTitle(html, filename) {
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (titleMatch) return titleMatch[1].trim();
  const h1Match = html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
  if (h1Match) return h1Match[1].trim();
  return filename;
}

// Extract date from HTML or filename
function extractDate(html, filename) {
  // Try meta tags
  const dateMatch = html.match(/datePublished["\s:]+(\d{4}-\d{2}-\d{2})/i)
    || html.match(/publish.*?(\d{4}-\d{2}-\d{2})/i)
    || html.match(/(\d{4}-\d{2}-\d{2})T/);
  if (dateMatch) return dateMatch[1];

  // Try from URL in filename
  const urlDate = filename.match(/(\d{4})\/(\d{2})\//);
  if (urlDate) return `${urlDate[1]}-${urlDate[2]}-01`;

  return null;
}

// Same topic/fact extraction as transcript-parser
const TOPIC_PATTERNS = [
  { regex: /\b(?:artificial intelligence|AI\b|machine learning|ML\b|deep learning|generative AI|gen\s*AI)/gi, topic: 'ai', label: 'Artificial Intelligence' },
  { regex: /\b(?:data center|data centre|datacenter|hyperscale|cloud infrastructure)/gi, topic: 'data_center', label: 'Data Center' },
  { regex: /\b(?:cloud computing|cloud services|cloud platform|IaaS|PaaS|SaaS)/gi, topic: 'cloud', label: 'Cloud Computing' },
  { regex: /\b(?:cybersecurity|cyber security|security|zero trust|encryption)/gi, topic: 'cybersecurity', label: 'Cybersecurity' },
  { regex: /\b(?:blockchain|cryptocurrency|crypto|web3|DeFi|digital asset)/gi, topic: 'blockchain', label: 'Blockchain & Crypto' },
  { regex: /\b(?:semiconductor|chip|fabrication|foundry|process node)/gi, topic: 'semiconductor', label: 'Semiconductor' },
  { regex: /\b(?:autonomous|self-driving|ADAS|robotaxi)/gi, topic: 'autonomous', label: 'Autonomous Vehicles' },
  { regex: /\b(?:robot(?:ic)?s?|humanoid|physical AI)/gi, topic: 'robotics', label: 'Robotics' },
  { regex: /\b(?:CapEx|capital expenditure|capital spending)/gi, topic: 'capex', label: 'Capital Expenditure' },
  { regex: /\b(?:supply chain|inventory|backlog)/gi, topic: 'supply_chain', label: 'Supply Chain' },
  { regex: /\b(?:regulation|regulatory|compliance|antitrust)/gi, topic: 'regulation', label: 'Regulation' },
  { regex: /\b(?:enterprise|digital transformation)/gi, topic: 'enterprise', label: 'Enterprise' },
  { regex: /\b(?:gaming|esports)/gi, topic: 'gaming', label: 'Gaming' },
  { regex: /\b(?:healthcare|drug discovery|genomics|medical|pharma)/gi, topic: 'healthcare', label: 'Healthcare & Bio' },
  { regex: /\b(?:quantum computing|quantum|post-quantum)/gi, topic: 'quantum', label: 'Quantum Computing' },
];

function extractFacts(text, ticker) {
  const facts = [];
  const seen = new Set();

  // Topic mentions
  for (const { regex, topic, label } of TOPIC_PATTERNS) {
    const matches = text.match(regex);
    if (matches && matches.length > 0) {
      const key = `topic:${ticker}:${topic}`;
      if (!seen.has(key)) {
        seen.add(key);
        const idx = text.search(regex);
        facts.push({
          fact_type: 'topic_mention', subject: ticker, predicate: 'discussed', object: label,
          topic, value_numeric: matches.length, value_unit: 'mentions',
          confidence: Math.min(0.7 + (matches.length * 0.03), 0.95),
          context_preview: text.substring(Math.max(0, idx - 100), idx + 200).trim().substring(0, 200),
        });
      }
    }
  }

  // Revenue metrics
  const metricPatterns = [
    { regex: /revenue\s+(?:of\s+)?\$([0-9,.]+)\s*(billion|million)/gi, subject: 'revenue', type: 'metric' },
    { regex: /(?:net\s+)?(?:income|earnings|profit)\s+(?:of\s+)?\$([0-9,.]+)\s*(billion|million)/gi, subject: 'net income', type: 'metric' },
    { regex: /(?:eps|earnings per share)\s+(?:of\s+|was\s+)?\$([0-9.]+)/gi, subject: 'EPS', type: 'metric' },
    { regex: /(?:gross\s+)?margin[s]?\s+(?:of\s+|was\s+)?([0-9.]+)\s*%/gi, subject: 'margin', type: 'metric' },
    { regex: /(?:operating\s+)?(?:cash\s+flow|free\s+cash\s+flow)\s+(?:of\s+)?\$([0-9,.]+)\s*(billion|million)/gi, subject: 'cash flow', type: 'metric' },
    { regex: /guidance\s+(?:of\s+)?\$([0-9,.]+)\s*(billion|million)/gi, subject: 'guidance', type: 'guidance' },
  ];

  for (const { regex, subject, type } of metricPatterns) {
    let match;
    while ((match = regex.exec(text)) !== null) {
      const value = parseFloat(match[1].replace(/,/g, ''));
      const unit = match[2] || null;
      const key = `${type}:${subject}:${value}`;
      if (!seen.has(key)) {
        seen.add(key);
        facts.push({
          fact_type: type, subject: `${ticker} ${subject}`, predicate: 'reported', object: `$${match[1]} ${unit || ''}`.trim(),
          topic: subject.replace(/\s+/g, '_').toLowerCase(), value_numeric: value, value_unit: unit,
          confidence: 0.9,
          context_preview: text.substring(Math.max(0, match.index - 80), match.index + match[0].length + 80).trim().substring(0, 200),
        });
      }
    }
  }

  return facts;
}

function findIdentitySnapshot(ticker) {
  if (!existsSync(SNAPSHOTS_DIR)) return null;
  const files = readdirSync(SNAPSHOTS_DIR).filter(f => f.startsWith(`${ticker}_`) && f.endsWith('.json')).sort().reverse();
  if (files.length === 0) return null;
  const path = join(SNAPSHOTS_DIR, files[0]);
  return { path: `data/ir/snapshots/${files[0]}`, hash: hashContent(readFileSync(path, 'utf8')) };
}

async function main() {
  const args = process.argv.slice(2);
  const reparse = args.includes('--reparse');
  const filterTicker = args.find(a => !a.startsWith('--'))?.toUpperCase();

  console.log('Origin Press Release Parser');
  console.log('='.repeat(60));

  if (!existsSync(PR_DIR)) { console.log('No press releases directory'); return; }

  let files = readdirSync(PR_DIR).filter(f => !f.startsWith('.'));
  if (filterTicker) files = files.filter(f => f.toUpperCase().startsWith(filterTicker + '_'));

  console.log(`Found ${files.length} press release files`);

  // Skip already processed
  if (!reparse) {
    const existing = new Set();
    try {
      db.prepare('SELECT filename FROM press_releases WHERE extraction_status = ?').all('extracted')
        .forEach(r => existing.add(r.filename));
    } catch {}
    files = files.filter(f => !existing.has(f));
    console.log(`New to process: ${files.length}`);
  }

  if (files.length === 0) { console.log('All press releases already processed.'); return; }

  let processed = 0, failed = 0;
  for (const file of files) {
    try {
      const ticker = file.split('_')[0].toUpperCase();
      const filePath = join(PR_DIR, file);
      const raw = readFileSync(filePath, 'utf8');
      const contentHash = hashContent(raw);

      const isHtml = raw.trim().startsWith('<') || raw.includes('<!DOCTYPE');
      const text = isHtml ? htmlToText(raw) : raw;
      const title = isHtml ? extractTitle(raw, file) : file;
      const publishDate = extractDate(raw, file);
      const wordCount = text.split(/\s+/).filter(w => w.length > 0).length;

      if (wordCount < 50) continue; // skip tiny/empty files

      const company = db.prepare('SELECT cik FROM companies WHERE UPPER(ticker) = ?').get(ticker);
      const snapshot = findIdentitySnapshot(ticker);
      const timestamp = new Date().toISOString();
      const leaf = originLeaf(contentHash, snapshot?.hash || null, timestamp);

      // Extract facts
      const facts = extractFacts(text, ticker);

      // Store PR
      db.prepare('DELETE FROM press_releases WHERE filename = ?').run(file);
      db.prepare(`
        INSERT INTO press_releases (
          cik, ticker, title, content_text, publish_date,
          source_url, source_domain, filename, file_path, content_type,
          content_hash, content_size,
          identity_snapshot_path, identity_snapshot_hash,
          origin_leaf, origin_parent, origin_timestamp,
          extraction_status, extracted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'extracted', ?)
      `).run(
        company?.cik, ticker, title, text.substring(0, 50000), publishDate,
        `file://${file}`, null, file, `data/ir/press-releases/${file}`, isHtml ? 'text/html' : 'text/plain',
        contentHash, raw.length,
        snapshot?.path, snapshot?.hash,
        leaf, snapshot?.hash, timestamp,
        new Date().toISOString()
      );

      // Store facts in transcript_facts (reusing same table for cross-search)
      const prId = db.prepare('SELECT id FROM press_releases WHERE filename = ?').get(file)?.id;
      for (const f of facts) {
        try {
          db.prepare(`
            INSERT INTO transcript_facts (
              transcript_id, ticker, cik, fact_type, subject, predicate, object,
              topic, value_numeric, value_unit, confidence, context_preview,
              source_pdf_hash
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            null, ticker, company?.cik,
            f.fact_type, f.subject, f.predicate, f.object,
            f.topic, f.value_numeric, f.value_unit, f.confidence, f.context_preview,
            contentHash
          );
        } catch {}
      }

      processed++;
      if (processed % 20 === 0) console.log(`  Processed ${processed}... (${ticker}: ${facts.length} facts)`);
    } catch (e) {
      failed++;
    }
  }

  console.log();
  console.log(`Processed: ${processed}, Failed: ${failed}`);
  console.log(`Press releases: ${db.prepare('SELECT COUNT(*) as n FROM press_releases').get().n}`);
  console.log(`Total facts: ${db.prepare('SELECT COUNT(*) as n FROM transcript_facts').get().n}`);
  console.log(`Companies with facts: ${db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM transcript_facts').get().n}`);
}

main().catch(e => { console.error('Fatal:', e); process.exit(1); });
