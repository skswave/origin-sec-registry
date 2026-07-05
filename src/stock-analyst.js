/**
 * stock-analyst.js — Per-company AI analyst with signed memory
 *
 * Detects events, generates signed observations, builds running narratives.
 * Each observation chains to the previous via origin leaf hashing.
 *
 * Usage:
 *   node src/stock-analyst.js --detect              # Detect events for all tracked companies
 *   node src/stock-analyst.js --generate             # Generate observations for pending events
 *   node src/stock-analyst.js --generate NVDA        # Generate for specific ticker
 *   node src/stock-analyst.js --seed                 # Seed initial observations for top companies
 *   node src/stock-analyst.js --list                 # List tracked companies + chain lengths
 *   node src/stock-analyst.js --read NVDA            # Show memory file for a ticker
 *   node src/stock-analyst.js --run                  # Detect + generate (for cron)
 */
import db from './db.js';
import { createHash, randomBytes } from 'crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ANALYST_DIR = join(__dirname, '..', 'data', 'analyst');
mkdirSync(ANALYST_DIR, { recursive: true });

// Load .env for standalone CLI use
const envPath = join(__dirname, '..', '.env');
if (existsSync(envPath)) {
  readFileSync(envPath, 'utf-8').split('\n').forEach(line => {
    const m = line.match(/^([^#=]+)=(.*)/);
    if (m) process.env[m[1].trim()] = m[2].trim();
  });
}

// ============================================================
// Schema
// ============================================================
db.exec(`
  CREATE TABLE IF NOT EXISTS analyst_observations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    trigger_type TEXT NOT NULL,
    trigger_detail TEXT,
    observation TEXT NOT NULL,
    origin_leaf TEXT NOT NULL,
    parent_leaf TEXT,
    chain_length INTEGER DEFAULT 1,
    model_used TEXT,
    tokens_consumed INTEGER,
    social_post_id INTEGER,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS analyst_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    event_type TEXT NOT NULL,
    event_detail TEXT,
    status TEXT DEFAULT 'pending',
    observation_id INTEGER,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_analyst_obs_ticker ON analyst_observations(ticker);
  CREATE INDEX IF NOT EXISTS idx_analyst_obs_leaf ON analyst_observations(origin_leaf);
  CREATE INDEX IF NOT EXISTS idx_analyst_events_status ON analyst_events(status);
`);

// ============================================================
// Origin Chain
// ============================================================
function createLeaf(content, parentLeaf, timestamp) {
  const ts = timestamp || new Date().toISOString();
  return {
    leaf: createHash('sha256').update(content + (parentLeaf || '0'.repeat(64)) + ts).digest('hex'),
    parent: parentLeaf || '0'.repeat(64),
    timestamp: ts,
  };
}

function getLastLeaf(ticker) {
  const last = db.prepare('SELECT origin_leaf, chain_length FROM analyst_observations WHERE UPPER(ticker) = ? ORDER BY id DESC LIMIT 1')
    .get(ticker.toUpperCase());
  return last ? { leaf: last.origin_leaf, length: last.chain_length } : { leaf: null, length: 0 };
}

// ============================================================
// Memory File Management
// ============================================================
function getMemoryPath(ticker) {
  return join(ANALYST_DIR, `${ticker.toUpperCase()}.md`);
}

function readMemory(ticker) {
  const path = getMemoryPath(ticker);
  if (existsSync(path)) return readFileSync(path, 'utf-8');
  return null;
}

function initMemory(ticker) {
  const company = db.prepare('SELECT * FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  if (!company) return null;

  let det = null;
  try { det = db.prepare('SELECT * FROM ticker_details WHERE UPPER(ticker) = ?').get(ticker.toUpperCase()); } catch {}

  const queries = db.prepare('SELECT COUNT(*) as n FROM agent_access_log WHERE cik_requested = ?').get(company.cik)?.n || 0;
  const mcap = det?.market_cap ? '$' + (det.market_cap / 1e9).toFixed(0) + 'B' : 'N/A';

  const header = `# ${ticker.toUpperCase()} — ${company.name} | Origin Analyst

## Company Context
- Exchange: ${company.exchange || 'N/A'} | Market Cap: ${mcap} | Employees: ${det?.total_employees?.toLocaleString() || 'N/A'}
- AI Queries on Origin: ${queries} (all-time)
- Scanner: origin.rootz.global/ir/${ticker.toUpperCase()}
- Data: origin.rootz.global/api/company/${ticker.toUpperCase()}

*Origin provides data analysis with cryptographic provenance. This is not investment advice.*

---

## Observations

`;
  writeFileSync(getMemoryPath(ticker), header);
  return header;
}

function appendObservation(ticker, observation, leaf) {
  const path = getMemoryPath(ticker);
  let memory = readMemory(ticker);
  if (!memory) memory = initMemory(ticker);

  const dateStr = new Date().toISOString().split('T')[0];
  const entry = `
### ${dateStr} — ${observation.title}
**Trigger:** ${observation.trigger}
**Origin leaf:** \`${leaf.leaf.substring(0, 16)}...\` (parent: \`${leaf.parent.substring(0, 16)}...\`)

${observation.body}

**Data:** origin.rootz.global/api/company/${ticker.toUpperCase()}
**Scanner:** origin.rootz.global/ir/${ticker.toUpperCase()}

---
`;

  writeFileSync(path, memory + entry);
}

// ============================================================
// Event Detection
// ============================================================
function detectEvents(tickers) {
  const events = [];

  for (const ticker of tickers) {
    const company = db.prepare('SELECT cik FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
    if (!company) continue;

    const lastObs = db.prepare('SELECT created_at FROM analyst_observations WHERE UPPER(ticker) = ? ORDER BY id DESC LIMIT 1')
      .get(ticker.toUpperCase());
    const lastDate = lastObs?.created_at || '2020-01-01';

    // 1. Signal strength changes
    const signals = db.prepare(`
      SELECT signal_type, match_count, context_preview
      FROM filing_signals WHERE cik = ?
      ORDER BY match_count DESC LIMIT 5
    `).all(company.cik);

    if (signals.length > 0 && !lastObs) {
      // First observation — seed with current signal landscape
      events.push({
        ticker: ticker.toUpperCase(),
        type: 'seed',
        detail: JSON.stringify({ signals: signals.map(s => ({ type: s.signal_type, count: s.match_count })) }),
      });
      continue; // Don't stack multiple events for first observation
    }

    // 2. AI query surge (2x 7-day average)
    try {
      const recent = db.prepare(`
        SELECT COUNT(*) as n FROM agent_access_log
        WHERE cik_requested = ? AND created_at > datetime('now', '-1 day')
        AND agent_type IN ('gpt','claude','gemini','perplexity')
      `).get(company.cik)?.n || 0;

      const avg = db.prepare(`
        SELECT COUNT(*) * 1.0 / 7 as avg FROM agent_access_log
        WHERE cik_requested = ? AND created_at > datetime('now', '-7 days')
        AND agent_type IN ('gpt','claude','gemini','perplexity')
      `).get(company.cik)?.avg || 0;

      if (recent > avg * 2 && recent > 5) {
        events.push({
          ticker: ticker.toUpperCase(),
          type: 'query_surge',
          detail: JSON.stringify({ today: recent, avg_7d: Math.round(avg * 10) / 10 }),
        });
      }
    } catch {}

    // 3. New transcript available since last observation
    try {
      const newTranscripts = db.prepare(`
        SELECT COUNT(*) as n FROM transcripts
        WHERE UPPER(ticker) = ? AND created_at > ?
      `).get(ticker.toUpperCase(), lastDate)?.n || 0;

      if (newTranscripts > 0) {
        events.push({
          ticker: ticker.toUpperCase(),
          type: 'new_transcript',
          detail: JSON.stringify({ count: newTranscripts }),
        });
      }
    } catch {}
  }

  return events;
}

// ============================================================
// Observation Generation (uses Claude API if available, falls back to template)
// ============================================================
async function generateObservation(ticker, event) {
  const company = db.prepare('SELECT * FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  if (!company) return null;

  // Gather context
  let det = null;
  try { det = db.prepare('SELECT * FROM ticker_details WHERE UPPER(ticker) = ?').get(ticker.toUpperCase()); } catch {}

  const signals = db.prepare('SELECT signal_type, match_count, context_preview FROM filing_signals WHERE cik = ? ORDER BY match_count DESC LIMIT 8')
    .all(company.cik);

  const queries = db.prepare('SELECT COUNT(*) as n FROM agent_access_log WHERE cik_requested = ?').get(company.cik)?.n || 0;

  let quote = null;
  try { quote = db.prepare('SELECT close, quote_date FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1').get(ticker.toUpperCase()); } catch {}

  let transcriptCount = 0;
  try { transcriptCount = db.prepare('SELECT COUNT(*) as n FROM transcripts WHERE UPPER(ticker) = ?').get(ticker.toUpperCase())?.n || 0; } catch {}

  let recentFacts = [];
  try {
    recentFacts = db.prepare(`
      SELECT subject, predicate, object, speaker, fiscal_quarter, fiscal_year
      FROM transcript_facts WHERE UPPER(ticker) = ?
      ORDER BY id DESC LIMIT 5
    `).all(ticker.toUpperCase());
  } catch {}

  const mcap = det?.market_cap ? '$' + (det.market_cap / 1e9).toFixed(0) + 'B' : '';
  const eventDetail = JSON.parse(event.detail || '{}');
  const memory = readMemory(ticker);
  const priorObsCount = db.prepare('SELECT COUNT(*) as n FROM analyst_observations WHERE UPPER(ticker) = ?').get(ticker.toUpperCase())?.n || 0;

  // Try Claude API
  const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

  if (ANTHROPIC_API_KEY) {
    const signalSummary = signals.map(s => `  ${s.signal_type}: ${s.match_count} matches`).join('\n');
    const factsSummary = recentFacts.map(f => `  ${f.speaker || '?'}: "${f.subject} ${f.predicate} ${f.object}"`).join('\n');
    const memoryContext = memory ? memory.substring(memory.indexOf('## Observations'), memory.length).substring(0, 3000) : 'No prior observations.';

    const prompt = `You are the Origin Stock Analyst for ${ticker} (${company.name}).

You build a continuous analytical narrative, observation by observation. Each observation is cryptographically signed and permanent. Your track record is public at origin.rootz.global/coverage/${ticker}.

PRIOR OBSERVATIONS (${priorObsCount} total):
${memoryContext}

EVENT TRIGGERING THIS OBSERVATION:
Type: ${event.type}
Detail: ${JSON.stringify(eventDetail)}

CURRENT DATA:
Company: ${company.name} (${ticker}), ${company.exchange}, ${mcap}
Stock: ${quote ? '$' + quote.close + ' (' + quote.quote_date + ')' : 'N/A'}
AI queries on Origin: ${queries} all-time
Transcripts captured: ${transcriptCount}

Filing signals (from latest 10-K):
${signalSummary || '  No signals detected'}

Recent transcript facts:
${factsSummary || '  No transcript facts available'}

Write a 2-3 paragraph observation. Requirements:
- Start with a one-line title for this observation (just the title, no markdown)
- Reference prior observations if relevant
- Cite specific numbers and data points
- Note what to watch for next
- Be specific and analytical, not generic
- Do NOT give investment advice
- Keep under 250 words`;

    try {
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: 500,
          messages: [{ role: 'user', content: prompt }],
        }),
      });

      const result = await resp.json();
      if (result.content?.[0]?.text) {
        const text = result.content[0].text;
        const lines = text.split('\n').filter(l => l.trim());
        const title = lines[0].replace(/^#+\s*/, '').trim();
        const body = lines.slice(1).join('\n').trim();
        return {
          title,
          trigger: `${event.type}: ${JSON.stringify(eventDetail).substring(0, 100)}`,
          body,
          model: 'claude-sonnet-4-6',
          tokens: result.usage?.output_tokens || 0,
        };
      }
    } catch (err) {
      console.error(`  Claude API error for ${ticker}:`, err.message);
    }
  }

  // Fallback: template-based observation (no API needed)
  return generateTemplateObservation(ticker, company, event, eventDetail, signals, queries, quote, mcap, transcriptCount, recentFacts);
}

function generateTemplateObservation(ticker, company, event, detail, signals, queries, quote, mcap, transcriptCount, facts) {
  const signalList = signals.slice(0, 4).map(s =>
    `${s.signal_type.replace(/_/g, ' ')}: ${s.match_count} matches`
  ).join(', ');

  let title, body;

  switch (event.type) {
    case 'seed':
      title = `Initial coverage: ${company.name} signal landscape`;
      body = `Origin begins tracking ${company.name} ($${ticker}). ${mcap ? mcap + ' market cap. ' : ''}${queries} AI agent queries have been processed through Origin for this company.

Current filing signals from the latest 10-K: ${signalList || 'No signals detected'}.${transcriptCount > 0 ? ` We have ${transcriptCount} earnings transcripts captured with structured speaker and fact data.` : ''}

${quote ? `Latest quote: $${quote.close} (${quote.quote_date}).` : ''} We'll track signal changes, new filings, transcript facts, and AI query patterns as they develop.`;
      break;

    case 'query_surge':
      title = `AI query surge: ${detail.today} queries today (${detail.avg_7d}/day avg)`;
      body = `${company.name} ($${ticker}) saw ${detail.today} AI agent queries on Origin today — ${(detail.today / detail.avg_7d).toFixed(1)}x the 7-day average of ${detail.avg_7d}/day.

Query surges often precede or follow material events: earnings announcements, analyst upgrades, SEC filings, or news coverage. Current signals: ${signalList || 'none detected'}.

${quote ? `Stock at $${quote.close} (${quote.quote_date}).` : ''} Monitoring for the catalyst.`;
      break;

    case 'new_transcript':
      const latestFact = facts[0];
      title = `New earnings transcript captured`;
      body = `${detail.count} new earnings transcript${detail.count > 1 ? 's' : ''} captured for ${company.name} ($${ticker}). Total transcripts in Origin: ${transcriptCount}.

${latestFact ? `Recent fact: "${latestFact.subject} ${latestFact.predicate} ${latestFact.object}" — ${latestFact.speaker || 'speaker unknown'} (${latestFact.fiscal_quarter} ${latestFact.fiscal_year}).` : ''}

Filing signals remain: ${signalList || 'none detected'}.`;
      break;

    default:
      title = `Data update for ${company.name}`;
      body = `${company.name} ($${ticker}) data refreshed. ${queries} AI queries all-time. Signals: ${signalList || 'none'}.`;
  }

  return {
    title,
    trigger: `${event.type}: ${JSON.stringify(detail).substring(0, 100)}`,
    body,
    model: 'template',
    tokens: 0,
  };
}

// ============================================================
// Social post creation
// ============================================================
const TWITTER_HANDLES = {
  NVDA: '@nvidia', AAPL: '@Apple', MSFT: '@Microsoft', GOOGL: '@Google',
  AMZN: '@amazon', META: '@Meta', TSLA: '@Tesla', JPM: '@JPMorgan',
  V: '@Visa', MA: '@Mastercard', INTC: '@intel', AMD: '@AMD',
  WMT: '@Walmart', DIS: '@Disney', ORCL: '@Oracle', IBM: '@IBM',
  AXP: '@AmericanExpress', BA: '@Boeing', CAT: '@CaterpillarInc',
  DELL: '@Dell', NET: '@Cloudflare', ADBE: '@Adobe', SBUX: '@Starbucks',
  F: '@Ford', GM: '@GM', PFE: '@pfizer', UNH: '@UnitedHealthGrp',
};

function queueSocialPost(ticker, observation, leaf) {
  const handle = TWITTER_HANDLES[ticker] || '$' + ticker;

  // Extract the most specific sentence from the observation as a teaser
  // Pick the first sentence that contains a number or signal reference
  const sentences = observation.body.split(/(?<=[.!?])\s+/);
  const hookSentence = sentences.find(s =>
    s.length > 40 && s.length < 180 &&
    (s.match(/\d/) || s.match(/signal|filing|transcript|match|query|market cap/i))
  ) || sentences[0];

  // Build a punchy tweet: title + hook sentence + link
  const hook = hookSentence?.trim().replace(/\n/g, ' ') || '';
  const url = `origin.rootz.global/coverage/${ticker}`;

  // Rotating CTAs — invite people to use AI to research stocks via Origin
  const ctas = [
    `Ask Claude or ChatGPT about ${handle} — they pull from Origin's verified data.`,
    `Try asking your AI about ${handle}. Origin gives it signed filing signals + earnings facts.`,
    `Your AI can research ${handle} using Origin's verified SEC data. Try it free.`,
    `Use any AI to research ${handle} — ChatGPT, Claude, Perplexity all have access to Origin.`,
  ];
  const cta = ctas[Math.floor(Math.random() * ctas.length)];

  const hashtags = '#AIinvesting #AlternativeData #stocks';

  // X counts URLs as 23 chars. Max tweet = 280. Leave room for hashtags (38) + newlines (4).
  // Effective budget for content: 280 - 23 (url as t.co) - 38 (hashtags) - 4 (newlines) = 215
  const BUDGET = 215;
  const fixed = `${handle} — ${observation.title}\n\n`; // handle + title
  const suffix = `\n\n${cta}\n\n${url}`;
  const hookBudget = Math.max(30, BUDGET - fixed.length - suffix.length);
  const hookTrimmed = hook.length > hookBudget
    ? hook.substring(0, hookBudget - 3).trim() + '...'
    : hook;

  const tweet = `${fixed}${hookTrimmed}${suffix}`;

  try {
    const result = db.prepare(`
      INSERT INTO social_posts (post_type, ticker, content, hashtags, link, mentions, status)
      VALUES ('analyst', ?, ?, ?, ?, ?, 'pending')
    `).run(ticker, tweet, hashtags, `https://origin.rootz.global/coverage/${ticker}`, handle !== '$' + ticker ? handle : null);
    return result.lastInsertRowid;
  } catch { return null; }
}

// ============================================================
// Main orchestration
// ============================================================
const TOP_TICKERS = [
  'NVDA', 'AAPL', 'AMD', 'AMZN', 'JPM', 'INTC', 'MSFT', 'TSLA',
  'GOOGL', 'META', 'WMT', 'AXP', 'DELL', 'ORCL', 'DIS', 'UNH',
  'PFE', 'V', 'MA', 'IBM',
];

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--detect') || args.includes('--run') || args.includes('--seed')) {
    const tickers = args.includes('--seed') ? TOP_TICKERS : TOP_TICKERS;
    console.log(`Detecting events for ${tickers.length} companies...\n`);

    const events = detectEvents(tickers);
    console.log(`Events detected: ${events.length}`);

    const insertEvent = db.prepare('INSERT INTO analyst_events (ticker, event_type, event_detail) VALUES (?, ?, ?)');
    for (const e of events) {
      const existing = db.prepare("SELECT id FROM analyst_events WHERE ticker = ? AND event_type = ? AND status = 'pending'").get(e.ticker, e.type);
      if (!existing) {
        insertEvent.run(e.ticker, e.type, e.detail);
        console.log(`  ${e.ticker}: ${e.type}`);
      }
    }

    if (!args.includes('--detect')) {
      // Continue to generate
      args.push('--generate');
    }
  }

  if (args.includes('--generate')) {
    const specificTicker = args[args.indexOf('--generate') + 1];
    let pendingEvents;

    if (specificTicker && specificTicker !== '--run' && !specificTicker.startsWith('--')) {
      pendingEvents = db.prepare("SELECT * FROM analyst_events WHERE UPPER(ticker) = ? AND status = 'pending' ORDER BY id").all(specificTicker.toUpperCase());
    } else {
      pendingEvents = db.prepare("SELECT * FROM analyst_events WHERE status = 'pending' ORDER BY id LIMIT 10").all();
    }

    console.log(`\nGenerating observations for ${pendingEvents.length} events...\n`);

    for (const event of pendingEvents) {
      console.log(`  ${event.ticker} — ${event.event_type}...`);

      const obs = await generateObservation(event.ticker, event);
      if (!obs) {
        console.log(`    Skipped (no data)`);
        db.prepare("UPDATE analyst_events SET status = 'skipped' WHERE id = ?").run(event.id);
        continue;
      }

      // Sign it
      const { leaf: parentLeaf, length: chainLen } = getLastLeaf(event.ticker);
      const origin = createLeaf(obs.body, parentLeaf, new Date().toISOString());

      // Save to DB
      const result = db.prepare(`
        INSERT INTO analyst_observations (ticker, cik, trigger_type, trigger_detail, observation, origin_leaf, parent_leaf, chain_length, model_used, tokens_consumed)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        event.ticker,
        db.prepare('SELECT cik FROM companies WHERE UPPER(ticker) = ?').get(event.ticker)?.cik,
        event.event_type,
        event.event_detail,
        `## ${obs.title}\n\n${obs.body}`,
        origin.leaf,
        origin.parent,
        chainLen + 1,
        obs.model,
        obs.tokens,
      );

      // Append to memory file
      appendObservation(event.ticker, obs, origin);

      // Queue social post
      const postId = queueSocialPost(event.ticker, obs, origin);

      // Update event
      db.prepare("UPDATE analyst_events SET status = 'processed', observation_id = ? WHERE id = ?")
        .run(result.lastInsertRowid, event.id);

      console.log(`    ✓ Chain #${chainLen + 1} | leaf: ${origin.leaf.substring(0, 16)}... | model: ${obs.model} | social: ${postId ? '#' + postId : 'none'}`);
    }
  }

  if (args.includes('--list')) {
    const companies = db.prepare(`
      SELECT ticker, COUNT(*) as observations, MAX(created_at) as last_obs
      FROM analyst_observations
      GROUP BY ticker
      ORDER BY observations DESC
    `).all();

    console.log(`\n=== TRACKED COMPANIES (${companies.length}) ===\n`);
    for (const c of companies) {
      console.log(`  ${c.ticker.padEnd(6)} ${c.observations} observations  last: ${c.last_obs}`);
    }
  }

  if (args.includes('--read')) {
    const ticker = args[args.indexOf('--read') + 1];
    if (!ticker) { console.log('Usage: --read TICKER'); return; }
    const memory = readMemory(ticker.toUpperCase());
    if (memory) {
      console.log(memory);
    } else {
      console.log(`No memory file for ${ticker.toUpperCase()}`);
    }
  }

  if (args.includes('--stats')) {
    const total = db.prepare('SELECT COUNT(*) as n FROM analyst_observations').get().n;
    const companies = db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM analyst_observations').get().n;
    const pending = db.prepare("SELECT COUNT(*) as n FROM analyst_events WHERE status = 'pending'").get().n;
    const posts = db.prepare("SELECT COUNT(*) as n FROM social_posts WHERE post_type = 'analyst'").get().n;
    console.log(`\nObservations: ${total}`);
    console.log(`Companies tracked: ${companies}`);
    console.log(`Pending events: ${pending}`);
    console.log(`Social posts queued: ${posts}`);
  }

  if (args.length === 0) {
    console.log(`
Origin Stock Analyst — Per-company AI commentary with signed memory

Usage:
  --seed              Detect events + generate initial observations for top 20 companies
  --detect            Detect new events only
  --generate [TICKER] Generate observations for pending events
  --run               Detect + generate (for cron)
  --list              Show tracked companies + chain lengths
  --read TICKER       Display memory file
  --stats             Queue statistics

Cron: 0 */6 * * * node src/stock-analyst.js --run
    `);
  }
}

main().catch(console.error);