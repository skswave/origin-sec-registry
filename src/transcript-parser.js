/**
 * Transcript Parser — PDF to Origin Leaves
 *
 * "The PDF is the evidence. The extractions are leaves. Keep the chain alive."
 *
 * Pipeline:
 *   1. Hash the original PDF (SHA-384) — this is the anchor, never modify it
 *   2. Extract raw text via pdf-parse
 *   3. Parse into structured JSON (speakers, Q&A sections, key metrics)
 *   4. Generate readable Markdown
 *   5. Hash both extractions — they are origin leaves, parent = PDF hash
 *   6. PDF hash links back to the SSL/DNS identity snapshot
 *   7. Store everything in database with full origin chain
 *
 * Origin chain:
 *   DNS+SSL snapshot (domain identity)
 *     → PDF hash (content integrity — the evidence)
 *       → JSON hash (structured extraction leaf)
 *       → MD hash (readable extraction leaf)
 *
 * Usage:
 *   node src/transcript-parser.js NVDA           # parse all NVDA transcripts
 *   node src/transcript-parser.js                # parse all unprocessed transcripts
 *   node src/transcript-parser.js --reparse NVDA # re-extract existing
 */
import 'dotenv/config';
import { createHash } from 'crypto';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import db from './db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const IR_DIR = join(__dirname, '..', 'data', 'ir');
const TRANSCRIPTS_DIR = join(IR_DIR, 'transcripts');
const SNAPSHOTS_DIR = join(IR_DIR, 'snapshots');

// ============================================================
// Hash utilities — SHA-384 for content, SHA-256 for origin leaves
// ============================================================

function hashFile(filePath) {
  const data = readFileSync(filePath);
  return createHash('sha384').update(data).digest('hex');
}

function hashContent(content) {
  const data = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
  return createHash('sha384').update(data).digest('hex');
}

function originLeaf(contentHash, parentHash, timestamp) {
  return createHash('sha256')
    .update(contentHash)
    .update(parentHash || 'root')
    .update(timestamp)
    .digest('hex');
}

// ============================================================
// Find the identity snapshot for a ticker (most recent)
// ============================================================
function findIdentitySnapshot(ticker) {
  if (!existsSync(SNAPSHOTS_DIR)) return null;

  const files = readdirSync(SNAPSHOTS_DIR)
    .filter(f => f.startsWith(`${ticker}_`) && f.endsWith('.json'))
    .sort()
    .reverse(); // most recent first

  if (files.length === 0) return null;

  const snapshotPath = join(SNAPSHOTS_DIR, files[0]);
  const snapshotData = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  const snapshotHash = hashFile(snapshotPath);

  return {
    path: `data/ir/snapshots/${files[0]}`,
    hash: snapshotHash,
    data: snapshotData,
  };
}

// ============================================================
// Parse ticker and quarter from filename
// Convention: {TICKER}_Q{N}_{YEAR}_transcript.pdf
// ============================================================
function parseFilename(filename) {
  // Decode URL-encoded characters first
  const decoded = decodeURIComponent(filename.replace(/\+/g, ' '));

  // Try standard format: NVDA_Q4_2026_transcript.pdf
  const match = decoded.match(/^([A-Z]+)_Q(\d)_(\d{4})_transcript\.pdf$/i);
  if (match) {
    return {
      ticker: match[1].toUpperCase(),
      quarter: `Q${match[2]}`,
      year: match[3],
      fiscalYear: `FY${match[3]}`,
    };
  }

  // Try q4cdn format: NVDA_NVDA-Q4-2026-Earnings-Call-25-February-2026-5_00-PM-ET.pdf
  const q4cdnMatch = decoded.match(/^([A-Z]+)_[A-Z]+-Q(\d)-(\d{4})-Earnings-Call/i);
  if (q4cdnMatch) {
    return {
      ticker: q4cdnMatch[1].toUpperCase(),
      quarter: `Q${q4cdnMatch[2]}`,
      year: q4cdnMatch[3],
      fiscalYear: `FY${q4cdnMatch[3]}`,
    };
  }

  // Try generic pattern with Q and year: {TICKER}_...Q{N}...{YEAR}...
  const genericMatch = decoded.match(/^([A-Z]+)_.*Q(\d).*(\d{4})/i);
  if (genericMatch) {
    return {
      ticker: genericMatch[1].toUpperCase(),
      quarter: `Q${genericMatch[2]}`,
      year: genericMatch[3],
      fiscalYear: `FY${genericMatch[3]}`,
    };
  }

  // Fallback: just extract ticker from prefix
  const tickerMatch = decoded.match(/^([A-Z]+)_/i);
  if (tickerMatch) {
    return {
      ticker: tickerMatch[1].toUpperCase(),
      quarter: null,
      year: null,
      fiscalYear: null,
    };
  }

  return null;
}

// ============================================================
// Extract speakers from transcript text
//
// Supports multiple transcript providers:
//   FactSet:   "CORPORATE PARTICIPANTS" / "OTHER PARTICIPANTS" headers
//   Refinitiv: "C O R P O R A T E  P A R T I C I P A N T S" (spaced-out letters)
//   Alpha St:  "CORPORATE SPEAKERS:" / "Name^" turn markers
//   Generic:   "Name — Title" or "Name – Title" em-dash format
// ============================================================
function extractSpeakers(text) {
  const speakers = new Map();

  // Pre-normalize: collapse Refinitiv spaced-out headers
  // "C O R P O R A T E  P A R T I C I P A N T S" → "CORPORATE PARTICIPANTS"
  const normalized = text
    .replace(/C\s+O\s+R\s+P\s+O\s+R\s+A\s+T\s+E\s+P\s+A\s+R\s+T\s+I\s+C\s+I\s+P\s+A\s+N\s+T\s+S/gi, 'CORPORATE PARTICIPANTS')
    .replace(/C\s+O\s+N\s+F\s+E\s+R\s+E\s+N\s+C\s+E\s+C\s+A\s+L\s+L\s+P\s+A\s+R\s+T\s+I\s+C\s+I\s+P\s+A\s+N\s+T\s+S/gi, 'CONFERENCE CALL PARTICIPANTS')
    .replace(/O\s+T\s+H\s+E\s+R\s+P\s+A\s+R\s+T\s+I\s+C\s+I\s+P\s+A\s+N\s+T\s+S/gi, 'OTHER PARTICIPANTS')
    .replace(/P\s+R\s+E\s+S\s+E\s+N\s+T\s+A\s+T\s+I\s+O\s+N/gi, 'PRESENTATION');

  // Pattern 1: Section-based parsing (FactSet, Refinitiv, Alpha Street)
  // Match headers: CORPORATE PARTICIPANTS, CORPORATE SPEAKERS, CONFERENCE CALL PARTICIPANTS, OTHER PARTICIPANTS
  const sectionRegex = /(?:CORPORATE\s+(?:PARTICIPANTS|SPEAKERS)|CONFERENCE\s+CALL\s+PARTICIPANTS|OTHER\s+PARTICIPANTS)\s*:?\s*([\s\S]*?)(?=CORPORATE\s+(?:PARTICIPANTS|SPEAKERS)|CONFERENCE\s+CALL\s+PARTICIPANTS|OTHER\s+PARTICIPANTS|PRESENTATION|MANAGEMENT\s+DISCUSSION|\.{10,}|Operator|$)/gi;
  const participantSections = [...normalized.matchAll(sectionRegex)];

  for (const sectionMatch of participantSections) {
    const header = sectionMatch[0];
    const body = sectionMatch[1];
    const isAnalyst = /OTHER\s+PARTICIPANTS|CONFERENCE\s+CALL\s+PARTICIPANTS/i.test(header);

    // Clean the section
    const cleaned = body.replace(/\.{5,}/g, '').replace(/©[\s\S]*?reserved\./gi, '');

    // Refinitiv format: "Name\nCompany - Title" on separate lines
    // Example: "Anil S. Chakravarthy\nAdobe Inc. - President of Digital Experience Business"
    const refinitivPattern = /([A-Z][a-zA-Z.\s'-]{3,40}?)\s+([A-Z][a-zA-Z.\s&,]+?)\s*[-–—]\s*([\w\s,&]+(?:Officer|President|CEO|CFO|CTO|COO|VP|Director|Analyst|Head|Managing|Senior|Research|MD|EVP|SVP|Chairman|Founder)[^\n]*)/gi;
    let rMatch;
    while ((rMatch = refinitivPattern.exec(cleaned)) !== null) {
      const name = rMatch[1].trim();
      const company = rMatch[2].trim();
      const title = rMatch[3].trim();
      if (name.length >= 4 && name.length <= 50 && !name.includes('http') && !name.includes('©')) {
        speakers.set(name, {
          name,
          title: `${title}, ${company}`,
          type: isAnalyst ? 'analyst' : classifySpeaker(title),
          mentions: 0,
        });
      }
    }

    // Alpha Street format: "Name\nCompany ; Title" (semicolons)
    const alphaPattern = /([A-Z][a-zA-Z.\s'-]{3,40}?)\s+([A-Z][a-zA-Z.\s&,]+?)\s*;\s*([\w\s,&]+(?:Analyst|Officer|President|CEO|CFO|Director|VP|Head|Managing|Senior|Chairman|Founder|EVP|SVP)[^\n]*)/gi;
    let aMatch;
    while ((aMatch = alphaPattern.exec(cleaned)) !== null) {
      const name = aMatch[1].trim();
      const company = aMatch[2].trim();
      const title = aMatch[3].trim();
      if (name.length >= 4 && name.length <= 50 && !name.includes('http') && !name.includes('©') && !speakers.has(name)) {
        speakers.set(name, {
          name,
          title: `${title}, ${company}`,
          type: isAnalyst ? 'analyst' : classifySpeaker(title),
          mentions: 0,
        });
      }
    }

    // FactSet format: "Name  Title, Company."
    // Each entry ends with "Corp." or "Inc." or "LLC" etc.
    const entries = cleaned.split(/(?<=Corp\.|Inc\.|LLC|LLP|LP|Co\.)\s+/);
    for (const entry of entries) {
      const entryMatch = entry.trim().match(/^([A-Z][a-zA-Z.\s'-]{3,40}?)\s{2,}((?:Analyst|Vice President|Chief|President|Co\s*-?\s*Founder|Executive|Director|Senior|Head|Managing|General|Officer)[^]*?)$/i);
      if (entryMatch) {
        const name = entryMatch[1].trim();
        const title = entryMatch[2].trim();
        if (name.length >= 4 && !name.includes('http') && !name.includes('©') && !speakers.has(name)) {
          speakers.set(name, {
            name,
            title,
            type: isAnalyst ? 'analyst' : classifySpeaker(title),
            mentions: 0,
          });
        }
      }
    }
  }

  // Pattern 2: "Name — Title" or "Name – Title" (em dash or hyphen)
  const titlePattern = /([A-Z][a-zA-Z\s.'-]+?)\s*[—–]\s*([A-Z][^.]{5,})/g;
  let match;
  while ((match = titlePattern.exec(text)) !== null) {
    const name = match[1].trim();
    const title = match[2].trim();
    if (name.length > 50 || name.length < 4 || name.includes('http') || name.includes('©')) continue;
    const words = name.split(/\s+/);
    if (words.length > 5 || words.some(w => w.length > 1 && w === w.toLowerCase())) continue;
    if (!speakers.has(name)) {
      speakers.set(name, { name, title, type: classifySpeaker(title), mentions: 0 });
    }
  }

  // Pattern 3: "Name^" turn markers (Alpha Street, Seeking Alpha)
  // "Andrew Kirk^ Thank you." — speaker name followed by caret
  const caretPattern = /([A-Z][a-zA-Z.\s'-]{3,40}?)\s*\^/g;
  let cMatch;
  while ((cMatch = caretPattern.exec(text)) !== null) {
    const name = cMatch[1].trim();
    if (name.length > 50 || name.length < 4 || name.includes('http') || name.includes('©')) continue;
    const words = name.split(/\s+/);
    if (words.length > 5 || words.length < 2) continue;
    if (!speakers.has(name)) {
      speakers.set(name, { name, title: null, type: 'unknown', mentions: 0 });
    }
  }

  // Pattern 4: Count mentions of known speaker names throughout the text
  for (const [name, speaker] of speakers) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const mentionRegex = new RegExp(escaped, 'gi');
    const mentions = (text.match(mentionRegex) || []).length;
    speaker.mentions = mentions;
  }

  return Array.from(speakers.values()).sort((a, b) => b.mentions - a.mentions);
}

function classifySpeaker(title) {
  if (!title) return 'unknown';
  const lower = title.toLowerCase();
  if (lower.includes('operator') || lower.includes('moderator')) return 'operator';
  if (lower.includes('analyst') || lower.includes('research')) return 'analyst';
  if (lower.includes('ceo') || lower.includes('chief executive') || lower.includes('president') || lower.includes('founder')) return 'executive';
  if (lower.includes('cfo') || lower.includes('chief financial')) return 'executive';
  if (lower.includes('cto') || lower.includes('chief technology')) return 'executive';
  if (lower.includes('coo') || lower.includes('chief operating')) return 'executive';
  if (lower.includes('vice president') || lower.includes('vp') || lower.includes('evp') || lower.includes('svp')) return 'executive';
  if (lower.includes('director') || lower.includes('head of')) return 'executive';
  if (lower.includes('investor relation')) return 'ir';
  return 'other';
}

// ============================================================
// Extract Q&A sections
// ============================================================
function extractQASections(text) {
  const sections = [];
  let currentSection = null;

  // FactSet format detection:
  // "QUESTION AND ANSWER SECTION"
  // "Name  Title, Firm   Q" (question) or "Name  Title, Firm   A" (answer)
  // Also handles generic formats

  // Split on page boundaries (FactSet repeats header on each page)
  const cleanText = text.replace(/NVIDIA Corp\.\s+\(\s*NVDA\s*\)\s+Q\d\s+\d{4}\s+Earnings Call\s+Corrected Transcript\s+\d+\s*-\s*\w+\s*-\s*\d{4}\s+1\s*-\s*877\s*-\s*FACTSET\s+www\.callstreet\.com\s+\d+\s+Copyright\s+©\s+\d+-\d+\s+FactSet\s+CallStreet,\s+LLC/gi, '\n');

  const lines = cleanText.split('\n');
  let inQA = false;
  let inPrepared = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const lower = line.toLowerCase();

    // Detect Q&A section start
    if (lower.includes('question and answer section') || lower.includes('question-and-answer') ||
        lower.includes('questions and answers') || lower.includes('q&a session')) {
      inQA = true;
      inPrepared = false;
      continue;
    }

    // Detect prepared remarks / management discussion
    if (lower.includes('management discussion') || lower.includes('prepared remarks') ||
        lower.includes('opening remarks')) {
      inPrepared = true;
      if (currentSection) sections.push(currentSection);
      currentSection = { type: 'prepared_remarks', speaker: null, text: '' };
      continue;
    }

    // Skip dot separators
    if (/^\.{10,}/.test(line)) continue;

    // FactSet Q marker: "Name  Title, Firm   Q"
    const factsetQ = line.match(/^([A-Z][a-zA-Z.\s'-]{3,40}?)\s{2,}(Analyst[^Q]*?)\s+Q\s*$/i);
    if (factsetQ && inQA) {
      if (currentSection) sections.push(currentSection);
      currentSection = {
        type: 'question',
        speaker: factsetQ[1].trim(),
        firm: factsetQ[2].trim(),
        text: '',
      };
      continue;
    }

    // FactSet A marker: "Name  Title, Firm   A"
    const factsetA = line.match(/^([A-Z][a-zA-Z.\s'-]{3,40}?)\s{2,}([^A]*(?:CEO|CFO|CTO|President|Chief|Officer|Founder|Vice President|Director|EVP|SVP)[^A]*?)\s+A\s*$/i);
    if (factsetA && inQA) {
      if (currentSection) sections.push(currentSection);
      currentSection = {
        type: 'answer',
        speaker: factsetA[1].trim(),
        title: factsetA[2].trim(),
        text: '',
      };
      continue;
    }

    // Generic format: "Name — Title" with analyst keywords
    if (inQA) {
      const questionMatch = line.match(/^([A-Z][a-zA-Z\s.'-]+?)\s*[—–-]\s*(.+(?:analyst|research|capital|securities|partners|morgan|goldman|barclays|citi|ubs|jpmorgan|bofa|wells|bernstein|evercore|jefferies|melius|new street|cantor).*)$/i);
      if (questionMatch) {
        if (currentSection) sections.push(currentSection);
        currentSection = {
          type: 'question',
          speaker: questionMatch[1].trim(),
          firm: questionMatch[2].trim(),
          text: '',
        };
        continue;
      }

      const answerMatch = line.match(/^([A-Z][a-zA-Z\s.'-]+?)\s*[—–-]\s*(.+(?:CEO|CFO|CTO|COO|President|Chief|Vice President|EVP|SVP|Founder|Officer|Director).*)$/i);
      if (answerMatch) {
        if (currentSection) sections.push(currentSection);
        currentSection = {
          type: 'answer',
          speaker: answerMatch[1].trim(),
          title: answerMatch[2].trim(),
          text: '',
        };
        continue;
      }
    }

    // Accumulate text
    if (currentSection && line.length > 0) {
      currentSection.text += (currentSection.text ? ' ' : '') + line;
    }
  }

  if (currentSection) sections.push(currentSection);

  return sections;
}

// ============================================================
// Extract key financial metrics mentioned
// ============================================================
function extractMetrics(text) {
  const metrics = [];
  const seen = new Set();

  // Revenue / earnings patterns
  const patterns = [
    { regex: /revenue\s+(?:of\s+)?\$([0-9,.]+)\s*(billion|million|B|M)/gi, type: 'revenue' },
    { regex: /(?:net\s+)?(?:income|earnings|profit)\s+(?:of\s+)?\$([0-9,.]+)\s*(billion|million|B|M)/gi, type: 'earnings' },
    { regex: /(?:gross\s+)?margin[s]?\s+(?:of\s+)?([0-9.]+)\s*%/gi, type: 'margin' },
    { regex: /(?:eps|earnings per share)\s+(?:of\s+)?\$([0-9.]+)/gi, type: 'eps' },
    { regex: /(?:operating\s+)?(?:cash\s+flow|free\s+cash\s+flow)\s+(?:of\s+)?\$([0-9,.]+)\s*(billion|million|B|M)/gi, type: 'cash_flow' },
    { regex: /guidance\s+(?:of\s+)?\$([0-9,.]+)\s*(billion|million|B|M)/gi, type: 'guidance' },
    { regex: /(?:year-over-year|yoy|y\/y)\s+(?:growth\s+(?:of\s+)?)?([0-9.]+)\s*%/gi, type: 'growth_yoy' },
    { regex: /data\s*center\s+(?:revenue\s+)?(?:of\s+)?\$([0-9,.]+)\s*(billion|million|B|M)/gi, type: 'segment_datacenter' },
    { regex: /(?:gaming|automotive|professional\s+visualization)\s+(?:revenue\s+)?(?:of\s+)?\$([0-9,.]+)\s*(billion|million|B|M)/gi, type: 'segment' },
  ];

  for (const { regex, type } of patterns) {
    let match;
    while ((match = regex.exec(text)) !== null) {
      const key = `${type}:${match[1]}`;
      if (!seen.has(key)) {
        seen.add(key);
        metrics.push({
          type,
          value: match[1],
          unit: match[2] || null,
          context: text.substring(Math.max(0, match.index - 50), match.index + match[0].length + 50).trim(),
        });
      }
    }
  }

  return metrics;
}

// ============================================================
// Extract facts, topics, and first-mentions from transcript text
// Modeled after rootz-archive fact-extractor.ts:
//   fact_type + subject + predicate + object + confidence
//
// Key queries this enables:
//   "Which companies mentioned trusted computing?"
//   "When did each company first mention AI?"
//   "What revenue guidance did NVDA give?"
//   "Show me all data center growth claims across companies"
// ============================================================

// Topic dictionary — normalized tags for cross-company search
const TOPIC_PATTERNS = [
  // AI & Computing
  { regex: /\b(?:artificial intelligence|AI\b|machine learning|ML\b|deep learning|neural network|large language model|LLM|generative AI|gen\s*AI)/gi, topic: 'ai', label: 'Artificial Intelligence' },
  { regex: /\b(?:data center|data centre|datacenter|hyperscale|cloud infrastructure)/gi, topic: 'data_center', label: 'Data Center' },
  { regex: /\b(?:cloud computing|cloud services|cloud platform|IaaS|PaaS|SaaS|multi-cloud|hybrid cloud)/gi, topic: 'cloud', label: 'Cloud Computing' },
  { regex: /\b(?:quantum computing|quantum|post-quantum|PQC)/gi, topic: 'quantum', label: 'Quantum Computing' },
  { regex: /\b(?:cybersecurity|cyber security|security|zero trust|encryption|ransomware|threat detection)/gi, topic: 'cybersecurity', label: 'Cybersecurity' },
  { regex: /\b(?:trusted computing|TPM|trusted platform|attestation|secure boot|measured boot|TCG|TCPA)/gi, topic: 'trusted_computing', label: 'Trusted Computing' },
  { regex: /\b(?:blockchain|cryptocurrency|crypto|web3|web 3|DeFi|smart contract|token|digital asset)/gi, topic: 'blockchain', label: 'Blockchain & Crypto' },
  { regex: /\b(?:data wallet|digital wallet|identity wallet|credential wallet)/gi, topic: 'data_wallet', label: 'Data Wallet' },

  // Semiconductor & Hardware
  { regex: /\b(?:GPU|graphics processing|accelerator|tensor core)/gi, topic: 'gpu', label: 'GPU & Accelerators' },
  { regex: /\b(?:semiconductor|chip|fab|fabrication|foundry|TSMC|process node|nanometer|nm\b)/gi, topic: 'semiconductor', label: 'Semiconductor' },
  { regex: /\b(?:networking|NVLink|InfiniBand|Ethernet|switch(?:ing)?|interconnect|Spectrum)/gi, topic: 'networking', label: 'Networking' },

  // Autonomous & Robotics
  { regex: /\b(?:autonomous|self-driving|ADAS|autonomous vehicle|robotaxi|lidar)/gi, topic: 'autonomous', label: 'Autonomous Vehicles' },
  { regex: /\b(?:robot(?:ic)?s?|humanoid|manipulation|embodied AI|physical AI)/gi, topic: 'robotics', label: 'Robotics' },

  // Industry & Business
  { regex: /\b(?:CapEx|capital expenditure|capital spending|infrastructure spending)/gi, topic: 'capex', label: 'Capital Expenditure' },
  { regex: /\b(?:supply chain|inventory|lead time|backlog|purchase commit)/gi, topic: 'supply_chain', label: 'Supply Chain' },
  { regex: /\b(?:regulation|regulatory|compliance|antitrust|export control|tariff)/gi, topic: 'regulation', label: 'Regulation' },
  { regex: /\b(?:sovereign|sovereignty|national security|government|defense|ITAR)/gi, topic: 'sovereign', label: 'Sovereign & Government' },
  { regex: /\b(?:enterprise|enterprise AI|digital transformation)/gi, topic: 'enterprise', label: 'Enterprise' },
  { regex: /\b(?:gaming|GeForce|game|esports)/gi, topic: 'gaming', label: 'Gaming' },
  { regex: /\b(?:automotive|vehicle|car|truck|EV\b|electric vehicle)/gi, topic: 'automotive', label: 'Automotive' },
  { regex: /\b(?:healthcare|drug discovery|biology|genomics|medical|pharma)/gi, topic: 'healthcare', label: 'Healthcare & Bio' },
  { regex: /\b(?:inference|training|pre-training|fine-tuning|FLOPS|throughput)/gi, topic: 'ai_compute', label: 'AI Compute' },
  { regex: /\b(?:CUDA|software stack|developer|ecosystem|platform)/gi, topic: 'platform', label: 'Platform & Ecosystem' },
];

function extractFacts(text, meta, speakers) {
  const facts = [];
  const seen = new Set();
  const ticker = meta.ticker;

  // 1. Topic mentions — "Which companies mentioned X?"
  for (const { regex, topic, label } of TOPIC_PATTERNS) {
    const matches = text.match(regex);
    if (matches && matches.length > 0) {
      const key = `topic:${ticker}:${topic}`;
      if (!seen.has(key)) {
        seen.add(key);
        // Find first occurrence for context
        const idx = text.search(regex);
        const context = text.substring(Math.max(0, idx - 100), idx + 200).trim();
        facts.push({
          fact_type: 'topic_mention',
          subject: ticker,
          predicate: 'discussed',
          object: label,
          topic,
          value_numeric: matches.length,
          value_unit: 'mentions',
          confidence: Math.min(0.7 + (matches.length * 0.03), 0.95),
          context_preview: context.substring(0, 200),
          speaker: null,
          speaker_type: null,
        });
      }
    }
  }

  // 2. Revenue/metric facts — structured from extractMetrics output
  const metricPatterns = [
    { regex: /(?:total\s+)?revenue\s+(?:of\s+)?\$([0-9,.]+)\s*(billion|million)/gi, subject: 'total revenue', type: 'metric' },
    { regex: /data\s*center\s+(?:revenue\s+)?(?:of\s+)?\$([0-9,.]+)\s*(billion|million)/gi, subject: 'data center revenue', type: 'metric' },
    { regex: /gaming\s+(?:revenue\s+)?(?:of\s+)?\$([0-9,.]+)\s*(billion|million)/gi, subject: 'gaming revenue', type: 'metric' },
    { regex: /automotive\s+(?:revenue\s+)?(?:of\s+)?\$([0-9,.]+)\s*(billion|million)/gi, subject: 'automotive revenue', type: 'metric' },
    { regex: /(?:gross\s+)?margin[s]?\s+(?:of\s+|was\s+|at\s+)?([0-9.]+)\s*%/gi, subject: 'gross margin', type: 'metric' },
    { regex: /(?:operating\s+)?(?:cash\s+flow|free\s+cash\s+flow)\s+(?:of\s+)?\$([0-9,.]+)\s*(billion|million)/gi, subject: 'free cash flow', type: 'metric' },
    { regex: /(?:eps|earnings per share)\s+(?:of\s+|was\s+)?\$([0-9.]+)/gi, subject: 'EPS', type: 'metric' },
  ];

  for (const { regex, subject, type } of metricPatterns) {
    let match;
    while ((match = regex.exec(text)) !== null) {
      const value = parseFloat(match[1].replace(/,/g, ''));
      const unit = match[2] || (subject.includes('margin') ? 'percent' : null);
      const key = `${type}:${subject}:${value}`;
      if (!seen.has(key)) {
        seen.add(key);
        facts.push({
          fact_type: type,
          subject: `${ticker} ${subject}`,
          predicate: 'reported',
          object: `$${match[1]} ${unit || ''}`.trim(),
          topic: subject.replace(/\s+/g, '_').toLowerCase(),
          value_numeric: value,
          value_unit: unit,
          confidence: 0.9,
          context_preview: text.substring(Math.max(0, match.index - 80), match.index + match[0].length + 80).trim().substring(0, 200),
          speaker: null,
          speaker_type: 'executive',
        });
      }
    }
  }

  // 3. Guidance / forward-looking statements
  const guidancePatterns = [
    { regex: /(?:guidance|expect|outlook|forecast)[^.]*?\$([0-9,.]+)\s*(billion|million)/gi, type: 'guidance' },
    { regex: /(?:we expect|we anticipate|we believe|we project)[^.]{5,150}/gi, type: 'outlook' },
    { regex: /(?:next quarter|next year|fiscal year|FY\s*20\d{2})[^.]*?\$([0-9,.]+)\s*(billion|million)/gi, type: 'guidance' },
  ];

  for (const { regex, type } of guidancePatterns) {
    let match;
    while ((match = regex.exec(text)) !== null) {
      const fullMatch = match[0];
      const key = `${type}:${fullMatch.substring(0, 50)}`;
      if (!seen.has(key)) {
        seen.add(key);
        facts.push({
          fact_type: type,
          subject: ticker,
          predicate: type === 'guidance' ? 'guided' : 'stated',
          object: fullMatch.substring(0, 200),
          topic: 'guidance',
          value_numeric: match[1] ? parseFloat(match[1].replace(/,/g, '')) : null,
          value_unit: match[2] || null,
          confidence: 0.85,
          context_preview: text.substring(Math.max(0, match.index - 50), match.index + fullMatch.length + 50).trim().substring(0, 200),
          speaker: null,
          speaker_type: 'executive',
        });
      }
    }
  }

  // 4. Product/technology mentions (specific named products)
  const productPatterns = [
    { regex: /\b(Blackwell|Hopper|Grace|Vera\s*Rubin|Rubin|Ada\s*Lovelace|Ampere|Turing|Volta)\b/g, type: 'product_mention', topic: 'gpu_architecture' },
    { regex: /\b(DGX|HGX|MGX|NVL\d+|GB\d+|B\d{3}|H\d{3}|A\d{3})\b/g, type: 'product_mention', topic: 'gpu_product' },
    { regex: /\b(CUDA|cuDNN|TensorRT|Triton|NeMo|Omniverse|Drive\s+(?:AGX|Orin|Thor|Hyperion))\b/g, type: 'product_mention', topic: 'platform' },
    { regex: /\b(Spectrum[\s-]X|ConnectX|BlueField|DPU)\b/g, type: 'product_mention', topic: 'networking' },
  ];

  for (const { regex, type, topic } of productPatterns) {
    let match;
    const productSeen = new Set();
    while ((match = regex.exec(text)) !== null) {
      const product = match[1];
      if (!productSeen.has(product.toLowerCase())) {
        productSeen.add(product.toLowerCase());
        // Count total mentions
        const countRegex = new RegExp(`\\b${product.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
        const mentions = (text.match(countRegex) || []).length;
        facts.push({
          fact_type: type,
          subject: ticker,
          predicate: 'mentioned',
          object: product,
          topic,
          value_numeric: mentions,
          value_unit: 'mentions',
          confidence: 0.9,
          context_preview: text.substring(Math.max(0, match.index - 80), match.index + match[0].length + 80).trim().substring(0, 200),
          speaker: null,
          speaker_type: null,
        });
      }
    }
  }

  // 5. Competitive mentions / comparisons
  const companyMentions = [
    { regex: /\b(AMD|Intel|Qualcomm|Broadcom|Marvell|Microsoft|Google|Amazon|Meta|Apple|Tesla|OpenAI|Anthropic|DeepSeek|xAI)\b/g, type: 'company_mention' },
  ];

  for (const { regex, type } of companyMentions) {
    let match;
    const companySeen = new Set();
    while ((match = regex.exec(text)) !== null) {
      const name = match[1];
      if (name.toUpperCase() === ticker) continue; // skip self-mentions
      if (!companySeen.has(name.toLowerCase())) {
        companySeen.add(name.toLowerCase());
        const countRegex = new RegExp(`\\b${name}\\b`, 'gi');
        const mentions = (text.match(countRegex) || []).length;
        if (mentions >= 2) { // only track if mentioned more than once
          facts.push({
            fact_type: type,
            subject: ticker,
            predicate: 'mentioned',
            object: name,
            topic: 'competitive_landscape',
            value_numeric: mentions,
            value_unit: 'mentions',
            confidence: 0.75,
            context_preview: text.substring(Math.max(0, match.index - 80), match.index + match[0].length + 80).trim().substring(0, 200),
            speaker: null,
            speaker_type: null,
          });
        }
      }
    }
  }

  return facts;
}

// Helper: extract firm name from title string
function extractFirm(title) {
  if (!title) return null;
  // "Analyst, BofA Securities, Inc." → "BofA Securities"
  // "Analyst, Morgan Stanley & Co. LLC" → "Morgan Stanley"
  const firmMatch = title.match(/(?:Analyst|Research)[,\s]+([^,]+?)(?:\s*(?:Inc|LLC|LLP|LP|Corp|Co)\b.*)?$/i);
  if (firmMatch) return firmMatch[1].trim();
  // Try after last comma
  const parts = title.split(',').map(s => s.trim());
  if (parts.length >= 2) return parts[1].replace(/\s*(?:Inc|LLC|LLP|LP|Corp|Co)\.?\s*$/i, '').trim();
  return null;
}

// ============================================================
// Generate structured JSON extraction
// ============================================================
function createJSONExtraction(rawText, meta, pdfHash, identitySnapshot) {
  const speakers = extractSpeakers(rawText);
  const qaSections = extractQASections(rawText);
  const metrics = extractMetrics(rawText);
  const facts = extractFacts(rawText, meta, speakers);
  const wordCount = rawText.split(/\s+/).filter(w => w.length > 0).length;

  const questions = qaSections.filter(s => s.type === 'question');
  const answers = qaSections.filter(s => s.type === 'answer');

  // Collect unique topics from facts
  const topics = [...new Set(facts.filter(f => f.topic).map(f => f.topic))].sort();

  return {
    schema: 'rootz.ai/transcript/v1',
    meta: {
      ticker: meta.ticker,
      title: `${meta.ticker} ${meta.quarter || ''} ${meta.fiscalYear || ''} Earnings Call Transcript`.trim(),
      fiscal_quarter: meta.quarter,
      fiscal_year: meta.fiscalYear,
      call_date: meta.callDate || null,
      word_count: wordCount,
      page_count: meta.pageCount || null,
    },
    speakers: speakers.map(s => ({
      name: s.name,
      title: s.title,
      type: s.type,
      firm: extractFirm(s.title),
      mentions: s.mentions,
    })),
    sections: {
      prepared_remarks: qaSections.filter(s => s.type === 'prepared_remarks').length,
      questions: questions.length,
      answers: answers.length,
    },
    qa_pairs: questions.map((q, i) => ({
      analyst: q.speaker,
      firm: q.firm,
      question_preview: q.text.substring(0, 200) + (q.text.length > 200 ? '...' : ''),
      answer_by: answers[i]?.speaker || null,
    })),
    key_metrics: metrics,
    facts,
    topics,
    origin: {
      pdf_hash: pdfHash,
      identity_snapshot: identitySnapshot ? {
        domain: identitySnapshot.data?.domain || null,
        captured_at: identitySnapshot.data?.captured_at || null,
        ssl_org: identitySnapshot.data?.ssl_certificate?.subject?.O || null,
        snapshot_hash: identitySnapshot.hash,
      } : null,
      chain: 'Company IR site (SSL/DNS identity) > PDF transcript (anchor artifact) > this JSON extraction (leaf)',
      keep_alive: 'This JSON hash-links to the PDF hash. The PDF hash-links to the identity snapshot. Include origin.leaf as parent when citing.',
    },
  };
}

// ============================================================
// Generate readable Markdown extraction
// ============================================================
function createMDExtraction(rawText, meta, pdfHash, jsonHash, speakers) {
  const lines = [];

  lines.push(`# ${meta.ticker} ${meta.quarter || ''} ${meta.fiscalYear || ''} Earnings Call Transcript`);
  lines.push('');
  lines.push(`> **Origin:** This Markdown was extracted from \`${meta.pdfFilename}\``);
  lines.push(`> **PDF Hash (SHA-384):** \`${pdfHash}\``);
  lines.push(`> **JSON Extraction Hash:** \`${jsonHash}\``);
  lines.push(`> **Extracted:** ${new Date().toISOString()}`);
  lines.push('');

  if (speakers && speakers.length > 0) {
    lines.push('## Participants');
    lines.push('');

    const executives = speakers.filter(s => s.type === 'executive' || s.type === 'ir');
    const analysts = speakers.filter(s => s.type === 'analyst');
    const others = speakers.filter(s => s.type !== 'executive' && s.type !== 'ir' && s.type !== 'analyst');

    if (executives.length > 0) {
      lines.push('### Company');
      for (const s of executives) {
        lines.push(`- **${s.name}** — ${s.title || 'Executive'}`);
      }
      lines.push('');
    }

    if (analysts.length > 0) {
      lines.push('### Analysts');
      for (const s of analysts) {
        lines.push(`- **${s.name}** — ${s.title || 'Analyst'}`);
      }
      lines.push('');
    }

    if (others.length > 0) {
      lines.push('### Other');
      for (const s of others) {
        lines.push(`- **${s.name}** — ${s.title || ''}`);
      }
      lines.push('');
    }
  }

  lines.push('## Full Transcript');
  lines.push('');
  lines.push(rawText);
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## Origin Chain');
  lines.push('');
  lines.push('```');
  lines.push(`Company IR site (SSL/DNS identity snapshot)`);
  lines.push(`  → PDF transcript: ${meta.pdfFilename}`);
  lines.push(`    Hash: ${pdfHash}`);
  lines.push(`  → This Markdown extraction (leaf)`);
  lines.push(`    Parent: ${pdfHash}`);
  lines.push(`  → JSON extraction (sibling leaf)`);
  lines.push(`    Hash: ${jsonHash}`);
  lines.push('```');
  lines.push('');
  lines.push('> "The PDF is the evidence. The extractions are leaves. Keep the chain alive."');

  return lines.join('\n');
}

// ============================================================
// Process a single transcript PDF
// ============================================================
async function processTranscript(pdfPath, ticker) {
  const filename = basename(pdfPath);
  const meta = parseFilename(filename) || { ticker };
  meta.ticker = ticker || meta.ticker;
  meta.pdfFilename = filename;

  console.log(`\n--- Processing: ${filename} ---`);

  // Step 1: Hash the original PDF (the anchor — never modify the PDF)
  const pdfHash = hashFile(pdfPath);
  console.log(`  PDF hash (SHA-384): ${pdfHash.substring(0, 32)}...`);

  // Step 2: Find the identity snapshot for this ticker
  const identitySnapshot = findIdentitySnapshot(meta.ticker);
  if (identitySnapshot) {
    console.log(`  Identity snapshot: ${identitySnapshot.path}`);
    console.log(`    Domain: ${identitySnapshot.data?.domain || 'unknown'}`);
    console.log(`    SSL: ${identitySnapshot.data?.ssl_certificate?.subject?.O || 'unknown'}`);
  } else {
    console.log(`  WARNING: No identity snapshot found for ${meta.ticker}. Run ir-scraper first.`);
  }

  // Step 3: Parse PDF to raw text using pdfjs-dist
  const pdfBuffer = readFileSync(pdfPath);
  const uint8 = new Uint8Array(pdfBuffer);
  const doc = await pdfjsLib.getDocument({ data: uint8 }).promise;
  let rawText = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map(item => item.str).join(' ');
    rawText += pageText + '\n\n';
  }
  meta.pageCount = doc.numPages;

  console.log(`  Pages: ${doc.numPages}, Words: ${rawText.split(/\s+/).length}`);

  // Step 4: Create structured JSON extraction
  const jsonExtraction = createJSONExtraction(rawText, meta, pdfHash, identitySnapshot);
  const jsonStr = JSON.stringify(jsonExtraction, null, 2);
  const jsonFilename = filename.replace('.pdf', '.json');
  const jsonPath = join(TRANSCRIPTS_DIR, jsonFilename);
  writeFileSync(jsonPath, jsonStr);
  const jsonHash = hashContent(jsonStr);
  console.log(`  JSON extraction: ${jsonFilename}`);
  console.log(`    Speakers: ${jsonExtraction.speakers.length}`);
  console.log(`    Q&A pairs: ${jsonExtraction.qa_pairs.length}`);
  console.log(`    Key metrics: ${jsonExtraction.key_metrics.length}`);

  // Step 5: Create readable Markdown extraction
  const mdContent = createMDExtraction(rawText, meta, pdfHash, jsonHash, jsonExtraction.speakers);
  const mdFilename = filename.replace('.pdf', '.md');
  const mdPath = join(TRANSCRIPTS_DIR, mdFilename);
  writeFileSync(mdPath, mdContent);
  const mdHash = hashContent(mdContent);
  console.log(`  MD extraction: ${mdFilename}`);

  // Step 6: Build origin chain
  const originTimestamp = new Date().toISOString();
  const originParent = identitySnapshot ? identitySnapshot.hash : null;
  const leaf = originLeaf(pdfHash, originParent, originTimestamp);
  console.log(`  Origin leaf: ${leaf.substring(0, 32)}...`);
  console.log(`  Origin parent: ${originParent ? originParent.substring(0, 32) + '...' : 'none (no identity snapshot)'}`);

  // Step 7: Look up CIK from database
  const company = db.prepare('SELECT cik FROM companies WHERE UPPER(ticker) = ?').get(meta.ticker);
  const cik = company?.cik || null;

  // Step 8: Store in database (delete existing entry first for upsert)
  // Delete children before parent to respect FK constraints
  const existingIds = db.prepare('SELECT id FROM transcripts WHERE pdf_filename = ?').all(filename);
  for (const row of existingIds) {
    db.prepare('DELETE FROM transcript_facts WHERE transcript_id = ?').run(row.id);
    db.prepare('DELETE FROM transcript_qa WHERE transcript_id = ?').run(row.id);
    db.prepare('DELETE FROM transcript_speakers WHERE transcript_id = ?').run(row.id);
  }
  db.prepare('DELETE FROM transcripts WHERE pdf_filename = ?').run(filename);
  const stmt = db.prepare(`
    INSERT INTO transcripts (
      cik, ticker, title, fiscal_quarter, fiscal_year, call_date,
      pdf_filename, pdf_path, pdf_hash, pdf_size,
      json_path, json_hash, md_path, md_hash,
      speaker_count, speakers, qa_question_count, key_metrics, word_count,
      identity_snapshot_path, identity_snapshot_hash,
      origin_leaf, origin_parent, origin_timestamp,
      source_domain,
      extraction_status, extracted_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?,
      ?, ?, ?,
      ?,
      'extracted', datetime('now'), datetime('now')
    )
  `);

  const speakers = jsonExtraction.speakers;
  const wordCount = rawText.split(/\s+/).filter(w => w.length > 0).length;

  stmt.run(
    cik, meta.ticker,
    jsonExtraction.meta.title,
    meta.quarter, meta.fiscalYear, meta.callDate || null,
    filename,
    `data/ir/transcripts/${filename}`,
    pdfHash,
    pdfBuffer.length,
    `data/ir/transcripts/${jsonFilename}`,
    jsonHash,
    `data/ir/transcripts/${mdFilename}`,
    mdHash,
    speakers.length,
    JSON.stringify(speakers.map(s => s.name)),
    jsonExtraction.sections.questions,
    JSON.stringify(jsonExtraction.key_metrics),
    wordCount,
    identitySnapshot?.path || null,
    identitySnapshot?.hash || null,
    leaf, originParent, originTimestamp,
    identitySnapshot?.data?.domain || null,
    // extraction_status and timestamps handled by SQL defaults
  );

  // Get the transcript ID we just inserted
  const transcriptRow = db.prepare('SELECT id FROM transcripts WHERE pdf_filename = ?').get(filename);
  const transcriptId = transcriptRow?.id;

  console.log(`  Stored transcript in database (CIK: ${cik || 'unknown'}, ID: ${transcriptId})`);

  // Step 9: Populate transcript_speakers table
  db.prepare('DELETE FROM transcript_speakers WHERE transcript_id = ?').run(transcriptId);
  const speakerStmt = db.prepare(`
    INSERT INTO transcript_speakers (
      transcript_id, ticker, cik, name, normalized_name, title, firm,
      speaker_type, fiscal_quarter, fiscal_year, call_date,
      mention_count, source_pdf_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const s of speakers) {
    const normalizedName = s.name.toLowerCase().replace(/\s+/g, ' ').trim();
    const firm = extractFirm(s.title);
    speakerStmt.run(
      transcriptId, meta.ticker, cik,
      s.name, normalizedName, s.title, firm,
      s.type, meta.quarter, meta.fiscalYear, meta.callDate || null,
      s.mentions, pdfHash
    );
  }
  console.log(`  Speakers indexed: ${speakers.length} (cross-company searchable)`);

  // Step 10: Populate transcript_qa table
  db.prepare('DELETE FROM transcript_qa WHERE transcript_id = ?').run(transcriptId);
  const qaStmt = db.prepare(`
    INSERT INTO transcript_qa (
      transcript_id, ticker, cik,
      question_speaker, question_firm, question_text,
      answer_speaker, answer_title, answer_text,
      qa_index, topics,
      fiscal_quarter, fiscal_year, call_date, source_pdf_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const questions = jsonExtraction.qa_pairs;
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    qaStmt.run(
      transcriptId, meta.ticker, cik,
      q.analyst, q.firm, q.question_preview,
      q.answer_by, null, null,
      i + 1, null,
      meta.quarter, meta.fiscalYear, meta.callDate || null, pdfHash
    );
  }
  console.log(`  Q&A pairs indexed: ${questions.length}`);

  // Step 11: Populate transcript_facts table
  db.prepare('DELETE FROM transcript_facts WHERE transcript_id = ?').run(transcriptId);
  const factStmt = db.prepare(`
    INSERT INTO transcript_facts (
      transcript_id, ticker, cik,
      fact_type, subject, predicate, object,
      topic, value_numeric, value_unit,
      confidence, context_preview, speaker, speaker_type,
      fiscal_quarter, fiscal_year, call_date, source_pdf_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const facts = jsonExtraction.facts || [];
  for (const f of facts) {
    factStmt.run(
      transcriptId, meta.ticker, cik,
      f.fact_type, f.subject, f.predicate, f.object,
      f.topic, f.value_numeric, f.value_unit,
      f.confidence, f.context_preview, f.speaker, f.speaker_type,
      meta.quarter, meta.fiscalYear, meta.callDate || null, pdfHash
    );
  }
  console.log(`  Facts extracted: ${facts.length} (topics: ${jsonExtraction.topics?.length || 0})`);

  return {
    ticker: meta.ticker,
    filename,
    pdfHash,
    jsonHash,
    mdHash,
    originLeaf: leaf,
    speakers: speakers.length,
    facts: facts.length,
    topics: jsonExtraction.topics || [],
    qaQuestions: jsonExtraction.sections.questions,
    metrics: jsonExtraction.key_metrics.length,
    wordCount,
  };
}

// ============================================================
// Find all PDF transcripts for a ticker (or all tickers)
// ============================================================
function findTranscriptPDFs(ticker) {
  if (!existsSync(TRANSCRIPTS_DIR)) return [];

  const files = readdirSync(TRANSCRIPTS_DIR)
    .filter(f => f.toLowerCase().endsWith('.pdf'))
    // Include files that look like earnings content
    // Decode URL-encoded chars first (+, %27, %26, etc.)
    .filter(f => {
      const lower = decodeURIComponent(f.replace(/\+/g, ' ')).toLowerCase();
      return lower.includes('transcript') || lower.includes('earnings')
        || lower.includes('quarterly') || lower.includes('quarter')
        || lower.includes('q4') || lower.includes('q3')
        || lower.includes('q2') || lower.includes('q1')
        || lower.includes('10-k') || lower.includes('10k')
        || lower.includes('10-q') || lower.includes('10q')
        || lower.includes('annual report') || lower.includes('financial result')
        || lower.includes('press release') || lower.includes('investor')
        || lower.match(/\d{4}q\d/i)     // 2025q1 pattern
        || lower.match(/fy\d{2,4}/i)    // FY2026 pattern
        // UUID filenames from ir-downloader (already classified as transcripts during discovery)
        || lower.match(/^[a-z]+_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/i);
    });

  if (ticker) {
    return files.filter(f => f.toUpperCase().startsWith(`${ticker.toUpperCase()}_`));
  }

  return files;
}

// ============================================================
// Main
// ============================================================
async function main() {
  const args = process.argv.slice(2);
  const reparse = args.includes('--reparse');
  const tickers = args.filter(a => !a.startsWith('--'));

  console.log('Origin Transcript Parser — "The PDF is the evidence."');
  console.log('='.repeat(60));

  let pdfs;
  if (tickers.length > 0) {
    pdfs = [];
    for (const ticker of tickers) {
      pdfs.push(...findTranscriptPDFs(ticker));
    }
  } else {
    pdfs = findTranscriptPDFs();
  }

  if (pdfs.length === 0) {
    console.log('\nNo transcript PDFs found in data/ir/transcripts/');
    console.log('Place PDFs with naming convention: {TICKER}_Q{N}_{YEAR}_transcript.pdf');
    console.log('Example: NVDA_Q4_2026_transcript.pdf');
    return;
  }

  console.log(`\nFound ${pdfs.length} transcript PDF(s):`);
  pdfs.forEach(f => console.log(`  - ${f}`));

  if (!reparse) {
    // Skip already-processed PDFs
    const existing = new Set();
    try {
      const rows = db.prepare('SELECT pdf_filename FROM transcripts WHERE extraction_status = ?').all('extracted');
      rows.forEach(r => existing.add(r.pdf_filename));
    } catch (e) {
      // Table might not exist yet on first run — that's fine
    }
    pdfs = pdfs.filter(f => !existing.has(f));
    if (pdfs.length === 0) {
      console.log('\nAll transcripts already processed. Use --reparse to re-extract.');
      return;
    }
  }

  console.log(`\nProcessing ${pdfs.length} transcript(s)...`);

  const results = [];
  for (const pdfFile of pdfs) {
    try {
      const result = await processTranscript(join(TRANSCRIPTS_DIR, pdfFile));
      results.push(result);
    } catch (e) {
      console.error(`  ERROR processing ${pdfFile}: ${e.message}`);
      results.push({ filename: pdfFile, error: e.message });
    }
  }

  // Summary
  console.log('\n' + '='.repeat(60));
  console.log('TRANSCRIPT PARSING COMPLETE');
  console.log('='.repeat(60));

  const successes = results.filter(r => !r.error);
  const failures = results.filter(r => r.error);

  console.log(`  Processed: ${successes.length} of ${results.length}`);
  if (failures.length > 0) {
    console.log(`  Failed: ${failures.length}`);
    failures.forEach(f => console.log(`    - ${f.filename}: ${f.error}`));
  }

  for (const r of successes) {
    console.log(`\n  ${r.ticker}:`);
    console.log(`    PDF hash: ${r.pdfHash.substring(0, 32)}...`);
    console.log(`    Speakers: ${r.speakers}, Q&A: ${r.qaQuestions}, Facts: ${r.facts || 0}`);
    console.log(`    Topics: ${(r.topics || []).join(', ')}`);
    console.log(`    Words: ${r.wordCount}`);
    console.log(`    Origin leaf: ${r.originLeaf.substring(0, 32)}...`);
  }

  console.log('\n  Chain: SSL/DNS snapshot → PDF hash → JSON leaf + MD leaf');
  console.log('  "Keep the chain alive."');
}

main().catch(e => {
  console.error('Fatal:', e);
  process.exit(1);
});
