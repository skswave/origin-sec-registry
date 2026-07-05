/**
 * origin-autoposter.js — Auto-generate and post Origin insights to X/Twitter
 *
 * Generates data-driven posts from:
 * - Filing signals (capex, restructuring, AI adoption, etc.)
 * - AI query trends (which companies are most-researched)
 * - Transcript facts (earnings surprises, guidance, metrics)
 * - Signal comparisons (peers, sectors)
 *
 * Usage:
 *   node src/origin-autoposter.js --generate        # Generate posts to queue
 *   node src/origin-autoposter.js --review           # Show pending posts
 *   node src/origin-autoposter.js --post             # Post next approved post
 *   node src/origin-autoposter.js --post-all         # Post all approved posts (with delays)
 *   node src/origin-autoposter.js --approve [id]     # Approve a queued post
 *   node src/origin-autoposter.js --reject [id]      # Reject a queued post
 *
 * Cron: Run --generate daily, --post hourly (posts 1 at a time, max 4/day)
 */
import db from './db.js';
import { createHash } from 'crypto';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

// Load .env if present (for standalone CLI use)
const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = join(__dirname, '..', '.env');
if (existsSync(envPath)) {
  readFileSync(envPath, 'utf-8').split('\n').forEach(line => {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim();
  });
}

// ============================================================
// Schema — Post queue
// ============================================================
db.exec(`
  CREATE TABLE IF NOT EXISTS social_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT DEFAULT 'x',
    post_type TEXT NOT NULL,
    ticker TEXT,
    content TEXT NOT NULL,
    hashtags TEXT,
    link TEXT,
    mentions TEXT,
    status TEXT DEFAULT 'pending',
    scheduled_at TEXT,
    posted_at TEXT,
    post_id TEXT,
    error TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    approved_by TEXT,
    approved_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_social_posts_status ON social_posts(status);
  CREATE INDEX IF NOT EXISTS idx_social_posts_ticker ON social_posts(ticker);
`);

// ============================================================
// Known X/Twitter handles for major companies
// ============================================================
const TWITTER_HANDLES = {
  NVDA: '@nvidia', AAPL: '@Apple', MSFT: '@Microsoft', GOOGL: '@Google',
  AMZN: '@amazon', META: '@Meta', TSLA: '@Tesla', JPM: '@JPMorgan',
  V: '@Visa', MA: '@Mastercard', INTC: '@intel', AMD: '@AMD',
  WMT: '@Walmart', DIS: '@Disney', ORCL: '@Oracle', IBM: '@IBM',
  AXP: '@AmericanExpress', PFE: '@pfaboratories', UNH: '@UnitedHealthGrp',
  BA: '@Boeing', CAT: '@CaterpillarInc', DELL: '@Dell', NET: '@Cloudflare',
  ADBE: '@Adobe', CRM: '@salesforce', PYPL: '@PayPal', SBUX: '@Starbucks',
  MCD: '@McDonalds', UPS: '@UPS', F: '@Ford', GM: '@GM',
  COST: '@Costco', TGT: '@Target', CVS: '@CVSHealth', PG: '@ProcterGamble',
  KO: '@CocaCola', PEP: '@pepsi', NKE: '@Nike', HD: '@HomeDepot',
  GS: '@GoldmanSachs', MS: '@MorganStanley', C: '@Citi', BAC: '@BankofAmerica',
  ABNB: '@Airbnb', UBER: '@Uber', LYFT: '@lyaborft', SNOW: '@SnowflakeDB',
  PANW: '@PaloAltoNtwks', ZS: '@zscaler', CRWD: '@CrowdStrike',
};

// ============================================================
// Post Generators
// ============================================================

function generateSignalPosts() {
  const posts = [];

  // Strong signals — prioritize interesting signal types, skip generic risk_factor
  const strongSignals = db.prepare(`
    SELECT fs.ticker, fs.signal_type, fs.context_preview,
      fs.match_count, c.name, c.cik, td.market_cap
    FROM filing_signals fs
    JOIN companies c ON c.cik = fs.cik
    LEFT JOIN ticker_details td ON UPPER(td.ticker) = UPPER(fs.ticker)
    WHERE fs.signal_type IN ('ai_adoption','capex_increase','restructuring','platform_shift','margin_pressure','strategic_event','revenue_growth','cost_reduction')
    AND fs.match_count >= 5
    AND td.market_cap > 5000000000
    ORDER BY RANDOM()
    LIMIT 5
  `).all();

  for (const sig of strongSignals) {
    const handle = TWITTER_HANDLES[sig.ticker] || '$' + sig.ticker;
    const mcap = sig.market_cap ? '$' + (sig.market_cap / 1e9).toFixed(0) + 'B' : '';
    const signalLabel = sig.signal_type.replace(/_/g, ' ');

    // Get a clean context sentence — skip lines with pipes, percentages tables, or starting mid-word
    const rawContext = sig.context_preview || '';
    const sentences = rawContext.split(/[.!?]/).map(s => s.trim()).filter(s =>
      s.length > 40 && s.length < 160 &&
      !s.includes('|') &&
      !s.match(/^\d/) &&
      s.match(/^[A-Z]/) &&
      !s.match(/^\s*%/)
    );
    const cleanQuote = sentences[0] || null;

    // Pull all signals for context — deduplicated by type
    let allSignals = [];
    try {
      allSignals = db.prepare(`
        SELECT signal_type, MAX(match_count) as match_count FROM filing_signals
        WHERE cik = ?
        GROUP BY signal_type
        ORDER BY match_count DESC LIMIT 4
      `).all(sig.cik);
    } catch {}
    const signalSummary = allSignals.map(s => `${s.signal_type.replace(/_/g,' ')} (${s.match_count}×)`).join(' · ');

    // Check if this company has analyst coverage
    let hasCoverage = false;
    try {
      hasCoverage = db.prepare("SELECT 1 FROM analyst_observations WHERE UPPER(ticker) = ? LIMIT 1").get(sig.ticker.toUpperCase()) != null;
    } catch {}
    const analysisUrl = hasCoverage
      ? `origin.rootz.global/coverage/${sig.ticker}`
      : `origin.rootz.global/ir/${sig.ticker}`;
    const analysisLabel = hasCoverage ? 'Full analysis' : 'AI readiness scan';

    const content = `${sig.match_count} mentions of ${signalLabel} in ${handle}'s latest 10-K.${mcap ? ' (' + mcap + ')' : ''}

${cleanQuote ? '"' + cleanQuote + '"' : 'Signals: ' + (signalSummary || signalLabel)}

Every claim links to the exact sentence in the filing. Not advice \u2014 data.

${analysisUrl}`;

    posts.push({
      type: 'signal',
      ticker: sig.ticker,
      content,
      hashtags: '#AlternativeData #SEC #stocks #AIinvesting',
      link: `https://origin.rootz.global/${hasCoverage ? 'coverage' : 'ir'}/${sig.ticker}`,
      mentions: handle !== '$' + sig.ticker ? handle : null,
    });
  }

  return posts;
}

function generateTrendPosts() {
  const posts = [];

  // Most-queried companies this week
  const topQueried = db.prepare(`
    SELECT c.ticker, c.name, COUNT(*) as queries
    FROM agent_access_log a
    JOIN companies c ON c.cik = a.cik_requested
    WHERE a.cik_requested IS NOT NULL
      AND a.agent_type IN ('gpt','claude','gemini','perplexity')
      AND a.created_at > datetime('now', '-7 days')
    GROUP BY a.cik_requested
    ORDER BY queries DESC
    LIMIT 5
  `).all();

  if (topQueried.length >= 3) {
    const list = topQueried.slice(0, 5).map((r, i) =>
      `${i + 1}. $${r.ticker} — ${r.queries} queries`
    ).join('\n');

    posts.push({
      type: 'trend',
      ticker: null,
      content: `Which stocks are AI agents researching most this week?

${list}

These aren't recommendations. They're raw query counts from GPT, Claude, Gemini, and Perplexity hitting Origin's verified data.

origin.rootz.global`,
      hashtags: '#AIinvesting #AlternativeData #fintech',
      link: 'https://origin.rootz.global',
    });
  }

  return posts;
}

function generateFactPosts() {
  const posts = [];

  // Interesting transcript facts
  const facts = db.prepare(`
    SELECT tf.ticker, tf.fact_type, tf.topic, tf.subject, tf.predicate, tf.object,
      tf.context_preview, tf.value_numeric, tf.value_unit,
      tf.speaker, tf.fiscal_quarter, tf.fiscal_year,
      c.name
    FROM transcript_facts tf
    JOIN companies c ON UPPER(c.ticker) = UPPER(tf.ticker)
    LEFT JOIN ticker_details td ON UPPER(td.ticker) = UPPER(tf.ticker)
    WHERE tf.fact_type IN ('metric', 'guidance', 'product')
      AND tf.context_preview IS NOT NULL AND LENGTH(tf.context_preview) > 20
      AND td.market_cap > 50000000000
    ORDER BY RANDOM()
    LIMIT 5
  `).all();

  for (const fact of facts) {
    const handle = TWITTER_HANDLES[fact.ticker] || '$' + fact.ticker;
    const quarter = fact.fiscal_quarter && fact.fiscal_year
      ? `${fact.fiscal_quarter} ${fact.fiscal_year}`
      : '';
    const factText = fact.context_preview || `${fact.subject} ${fact.predicate} ${fact.object}`;

    posts.push({
      type: 'fact',
      ticker: fact.ticker,
      content: `${handle}${quarter ? ' ' + quarter : ''}: "${factText.substring(0, 160).replace(/\n/g, ' ').trim()}"

${fact.speaker ? '\u2014 ' + fact.speaker + '\n\n' : ''}From the earnings transcript. Signed and verifiable. Not advice.

origin.rootz.global/coverage/${fact.ticker}`,
      hashtags: '#earnings #AIinvesting #AlternativeData',
      link: `https://origin.rootz.global/ir/${fact.ticker}`,
      mentions: handle !== '$' + fact.ticker ? handle : null,
    });
  }

  return posts;
}

function generateComparisonPosts() {
  const posts = [];

  // Companies with AI adoption signals
  const aiAdopters = db.prepare(`
    SELECT fs.ticker, c.name, fs.match_count, fs.context_preview
    FROM filing_signals fs
    JOIN companies c ON c.cik = fs.cik
    LEFT JOIN ticker_details td ON UPPER(td.ticker) = UPPER(fs.ticker)
    WHERE fs.signal_type = 'ai_adoption'
      AND fs.match_count >= 5
      AND td.market_cap > 20000000000
    ORDER BY RANDOM()
    LIMIT 3
  `).all();

  if (aiAdopters.length >= 2) {
    const list = aiAdopters.map(a => {
      const handle = TWITTER_HANDLES[a.ticker] || '$' + a.ticker;
      return `${handle} — "${a.context_preview?.substring(0, 60)?.replace(/\n/g, ' ')?.trim()}..."`;
    }).join('\n');

    posts.push({
      type: 'comparison',
      ticker: null,
      content: `3 companies filing heavy AI adoption language in their latest 10-K:

${list}

Sentence-level citations from SEC filings. Data, not advice.

origin.rootz.global/api/signals`,
      hashtags: '#AlternativeData #AIinvesting #stocks #EDGAR',
      link: 'https://origin.rootz.global/api/signals',
    });
  }

  return posts;
}

function generatePlatformPosts() {
  const posts = [];

  // Platform stats
  const total = db.prepare('SELECT COUNT(*) as n FROM agent_access_log').get().n;
  const companies = db.prepare('SELECT COUNT(*) as n FROM companies').get().n;
  const signals = db.prepare('SELECT COUNT(*) as n FROM filing_signals').get().n;
  const transcripts = db.prepare('SELECT COUNT(*) as n FROM transcripts').get().n;

  posts.push({
    type: 'platform',
    ticker: null,
    content: `${(total / 1000).toFixed(0)}K AI agent queries. ${(signals / 1000).toFixed(0)}K filing signals. ${transcripts.toLocaleString()} earnings transcripts.

That's what GPT, Claude, Gemini, and Perplexity are pulling from Origin right now. Every response is cryptographically signed back to SEC.gov.

origin.rootz.global`,
    hashtags: '#AIinvesting #AlternativeData #fintech #EDGAR',
    link: 'https://origin.rootz.global',
  });

  return posts;
}

function generateVisibilityPosts() {
  const posts = [];

  // Find companies with queries but limited structured data
  const poorVis = db.prepare(`
    SELECT c.ticker, c.name, c.summary, c.cik, COUNT(a.id) as queries,
      td.market_cap
    FROM agent_access_log a
    JOIN companies c ON c.cik = a.cik_requested
    LEFT JOIN transcripts t ON UPPER(t.ticker) = UPPER(c.ticker)
    LEFT JOIN ticker_details td ON UPPER(td.ticker) = UPPER(c.ticker)
    WHERE a.cik_requested IS NOT NULL
    AND td.market_cap > 500000000
    GROUP BY a.cik_requested
    HAVING queries > 30 AND MAX(t.id) IS NULL
    ORDER BY RANDOM()
    LIMIT 3
  `).all();

  for (const co of poorVis) {
    const handle = TWITTER_HANDLES[co.ticker] || '$' + co.ticker;
    const mcap = co.market_cap ? '$' + (co.market_cap / 1e9).toFixed(1) + 'B' : '';

    // Pull top filing signals for this company
    let signals = [];
    try {
      signals = db.prepare(`
        SELECT signal_type, match_count FROM filing_signals
        WHERE cik = ? ORDER BY match_count DESC LIMIT 3
      `).all(co.cik);
    } catch {}

    const signalLine = signals.length > 0
      ? signals.map(s => `${s.signal_type.replace(/_/g, ' ')} (${s.match_count}×)`).join(', ')
      : 'no filing signals detected';

    // Use company summary if available, trimmed
    const summaryLine = co.summary
      ? co.summary.substring(0, 120).replace(/\n/g, ' ').trim() + '...'
      : null;

    let hasCoverage = false;
    try {
      hasCoverage = db.prepare("SELECT 1 FROM analyst_observations WHERE UPPER(ticker) = ? LIMIT 1").get(co.ticker.toUpperCase()) != null;
    } catch {}
    const analysisUrl = hasCoverage
      ? `origin.rootz.global/coverage/${co.ticker}`
      : `origin.rootz.global/ir/${co.ticker}`;

    const content = `${co.queries} AI queries for ${handle} this month, but no structured earnings data yet.${mcap ? ' (' + mcap + ')' : ''}

10-K signals: ${signalLine}

AI agents researching this company are working blind on transcripts. IR teams: your data could be structured in hours.

${analysisUrl}`;

    posts.push({
      type: 'visibility',
      ticker: co.ticker,
      content,
      hashtags: '#InvestorRelations #AlternativeData #AIinvesting',
      link: `https://origin.rootz.global/${hasCoverage ? 'coverage' : 'ir'}/${co.ticker}`,
      mentions: handle !== '$' + co.ticker ? handle : null,
    });
  }

  return posts;
}

// ============================================================
// Main CLI
// ============================================================
const args = process.argv.slice(2);

if (args.includes('--generate')) {
  console.log('Generating posts...\n');

  const generators = [
    { name: 'Signal', fn: generateSignalPosts },
    { name: 'Trend', fn: generateTrendPosts },
    { name: 'Fact', fn: generateFactPosts },
    { name: 'Comparison', fn: generateComparisonPosts },
    { name: 'Platform', fn: generatePlatformPosts },
    { name: 'Visibility', fn: generateVisibilityPosts },
  ];

  const insert = db.prepare(`
    INSERT INTO social_posts (post_type, ticker, content, hashtags, link, mentions, status)
    VALUES (?, ?, ?, ?, ?, ?, 'pending')
  `);

  let total = 0;
  for (const gen of generators) {
    const posts = gen.fn();
    console.log(`  ${gen.name}: ${posts.length} posts`);
    for (const p of posts) {
      // Check for duplicates (same ticker + type in last 7 days)
      const existing = db.prepare(`
        SELECT id FROM social_posts
        WHERE post_type = ? AND (ticker = ? OR (ticker IS NULL AND ? IS NULL))
        AND created_at > datetime('now', '-7 days')
      `).get(p.type, p.ticker, p.ticker);

      if (!existing) {
        insert.run(p.type, p.ticker || null, p.content, p.hashtags || null, p.link || null, p.mentions || null);
        total++;
      }
    }
  }

  console.log(`\n  Total queued: ${total}`);
  console.log('  Review: node src/origin-autoposter.js --review');

} else if (args.includes('--review')) {
  const pending = db.prepare("SELECT * FROM social_posts WHERE status = 'pending' ORDER BY id").all();
  console.log(`\n=== PENDING POSTS (${pending.length}) ===\n`);

  for (const p of pending) {
    console.log(`--- POST #${p.id} [${p.post_type}] ${p.ticker || 'general'} ---`);
    console.log(p.content);
    console.log(`\n  Tags: ${p.hashtags || '-'}`);
    console.log(`  Link: ${p.link || '-'}`);
    console.log(`  Mentions: ${p.mentions || '-'}`);
    console.log(`  Chars: ${p.content.length + (p.hashtags ? p.hashtags.length + 1 : 0)}`);
    console.log('');
  }

  console.log('Approve: node src/origin-autoposter.js --approve [id]');
  console.log('Reject:  node src/origin-autoposter.js --reject [id]');
  console.log('Approve all: node src/origin-autoposter.js --approve-all');

} else if (args.includes('--approve')) {
  const id = args[args.indexOf('--approve') + 1];
  if (id) {
    db.prepare("UPDATE social_posts SET status = 'approved', approved_by = 'steven', approved_at = datetime('now') WHERE id = ?").run(id);
    console.log(`Post #${id} approved.`);
  }

} else if (args.includes('--approve-all')) {
  const result = db.prepare("UPDATE social_posts SET status = 'approved', approved_by = 'steven', approved_at = datetime('now') WHERE status = 'pending'").run();
  console.log(`${result.changes} posts approved.`);

} else if (args.includes('--reject')) {
  const id = args[args.indexOf('--reject') + 1];
  if (id) {
    db.prepare("UPDATE social_posts SET status = 'rejected' WHERE id = ?").run(id);
    console.log(`Post #${id} rejected.`);
  }

} else if (args.includes('--post')) {
  // Post the next approved post
  const next = db.prepare("SELECT * FROM social_posts WHERE status = 'approved' ORDER BY id LIMIT 1").get();
  if (!next) {
    console.log('No approved posts to send.');
    process.exit(0);
  }

  // X limit: 280 chars. URLs count as 23 chars each regardless of length.
  // Build text, trim content if needed to fit hashtags
  const hashtags = next.hashtags ? '\n\n' + next.hashtags : '';
  const MAX = 280;
  let content = next.content;
  // URLs in content count as 23 chars — approximate real length
  const urlMatches = content.match(/https?:\/\/\S+/g) || [];
  let approxLen = content.length - urlMatches.join('').length + urlMatches.length * 23 + hashtags.length;
  if (approxLen > MAX) {
    const trimBy = approxLen - MAX + 3; // +3 for ellipsis
    content = content.substring(0, content.length - trimBy) + '...';
  }
  const fullText = content + hashtags;

  // Check for X API credentials
  const xApiKey = process.env.X_API_KEY;
  const xApiSecret = process.env.X_API_SECRET;
  const xAccessToken = process.env.X_ACCESS_TOKEN;
  const xAccessSecret = process.env.X_ACCESS_SECRET;

  if (!xApiKey) {
    console.log('X API credentials not configured. Set X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET in .env');
    console.log('\nPost content (copy to post manually):\n');
    console.log(fullText);
    console.log('\nChars:', fullText.length);
    // Mark as posted-manual
    db.prepare("UPDATE social_posts SET status = 'posted-manual', posted_at = datetime('now') WHERE id = ?").run(next.id);
    process.exit(0);
  }

  // Post to X via API v2
  try {
    const OAuth = (await import('oauth-1.0a')).default;
    const { createHmac } = await import('crypto');

    const oauth = new OAuth({
      consumer: { key: xApiKey, secret: xApiSecret },
      signature_method: 'HMAC-SHA1',
      hash_function(base_string, key) {
        return createHmac('sha1', key).update(base_string).digest('base64');
      },
    });

    const token = { key: xAccessToken, secret: xAccessSecret };
    const url = 'https://api.twitter.com/2/tweets';

    const authHeader = oauth.toHeader(oauth.authorize({ url, method: 'POST' }, token));

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        ...authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: fullText }),
    });

    const result = await resp.json();

    if (resp.ok && result.data?.id) {
      db.prepare("UPDATE social_posts SET status = 'posted', posted_at = datetime('now'), post_id = ? WHERE id = ?")
        .run(result.data.id, next.id);
      console.log(`Posted! Tweet ID: ${result.data.id}`);
      console.log(`https://x.com/i/status/${result.data.id}`);
    } else {
      db.prepare("UPDATE social_posts SET error = ? WHERE id = ?").run(JSON.stringify(result), next.id);
      console.log('Post failed:', JSON.stringify(result));
    }
  } catch (err) {
    db.prepare("UPDATE social_posts SET error = ? WHERE id = ?").run(err.message, next.id);
    console.log('Error:', err.message);
  }

} else if (args.includes('--stats')) {
  const stats = db.prepare(`
    SELECT status, COUNT(*) as n FROM social_posts GROUP BY status ORDER BY n DESC
  `).all();
  console.log('\n=== POST QUEUE STATS ===');
  stats.forEach(r => console.log(`  ${r.status}: ${r.n}`));
  const total = db.prepare('SELECT COUNT(*) as n FROM social_posts').get().n;
  console.log(`  Total: ${total}`);

} else {
  console.log(`
Origin Auto-Poster — Generate and post data-driven insights to X/Twitter

Usage:
  node src/origin-autoposter.js --generate      Generate posts from Origin data
  node src/origin-autoposter.js --review        Review pending posts
  node src/origin-autoposter.js --approve [id]  Approve a post for publishing
  node src/origin-autoposter.js --approve-all   Approve all pending posts
  node src/origin-autoposter.js --reject [id]   Reject a post
  node src/origin-autoposter.js --post          Post next approved post to X
  node src/origin-autoposter.js --stats         Queue statistics

Environment (for X API):
  X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET

Without X credentials, --post will display the content for manual posting.
  `);
}
