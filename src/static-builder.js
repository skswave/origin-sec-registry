/**
 * Static Site Builder — Renders the entire database as flat HTML files.
 * SEO foundation + Perplexity/search-AI path.
 *
 * Usage:
 *   node src/static-builder.js              — Build all dirty pages (or all if first run)
 *   node src/static-builder.js --all        — Force rebuild everything
 *   node src/static-builder.js --ticker NVDA — Rebuild one company
 *   node src/static-builder.js --index      — Rebuild index pages only
 *
 * Output: data/static/ directory — serve via nginx
 * Rebuild cadence: daily cron for companies with new data
 */
import db from './db.js';
import { mkdirSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STATIC_DIR = join(__dirname, '..', 'data', 'static');
const SITE_URL = 'https://origin.rootz.global';

mkdirSync(join(STATIC_DIR, 'company'), { recursive: true });
mkdirSync(join(STATIC_DIR, 'sector'), { recursive: true });

let pagesBuilt = 0;
let startTime = Date.now();

// ============================================================
// Shared styles — minimal, fast-loading, SEO-friendly
// ============================================================
const CSS = `
body{font-family:system-ui,-apple-system,sans-serif;max-width:800px;margin:0 auto;padding:30px 20px;color:#1a1a1a;line-height:1.6}
h1{font-size:1.8em;margin-bottom:0}h2{font-size:1.2em;margin-top:30px;border-bottom:1px solid #eee;padding-bottom:4px}
.sub{color:#555;margin-top:4px;font-size:0.95em}
a{color:#0066cc}
.stats{display:flex;flex-wrap:wrap;gap:15px;margin:15px 0}
.stat{text-align:center;padding:10px;border:1px solid #ddd;border-radius:6px;min-width:100px}
.stat .n{font-size:1.4em;font-weight:700;color:#0066cc}.stat .l{font-size:0.75em;color:#666}
table{width:100%;border-collapse:collapse;margin:10px 0}th{text-align:left;padding:6px 8px;border-bottom:2px solid #ddd;font-size:0.85em}
td{padding:5px 8px;border-bottom:1px solid #f0f0f0;font-size:0.9em}
.q{background:#1a1a2e;color:#e0e0e0;padding:12px 16px;border-radius:6px;font-family:monospace;margin:10px 0}
.q .p{color:#66bb6a;font-size:1.3em;font-weight:700}.q .lf{color:#ffb74d;font-size:0.7em;word-break:break-all}
.tag{display:inline-block;background:#e8f0fe;color:#1a73e8;padding:2px 8px;border-radius:3px;font-size:0.8em;margin:2px}
footer{margin-top:40px;color:#999;font-size:0.8em;border-top:1px solid #eee;padding-top:10px}
nav{margin:10px 0;font-size:0.9em}nav a{margin-right:10px}
.cta{display:inline-block;margin:8px 6px 8px 0;padding:8px 18px;background:#0066cc;color:#fff;text-decoration:none;border-radius:5px;font-size:0.9em}
`;

// ============================================================
// Origin Chain — sign every static page
// leaf = sha256(content_hash + parent_hash + timestamp)
// parent = sha256(all source data leaves | sorted)
// ============================================================
function createPageLeaf(htmlContent, sourceLeaves) {
  const timestamp = new Date().toISOString();
  const contentHash = createHash('sha256').update(htmlContent).digest('hex');
  const sorted = sourceLeaves.filter(Boolean).sort();
  const parentHash = sorted.length > 0
    ? createHash('sha256').update(sorted.join('|')).digest('hex')
    : 'root';
  const leafHash = createHash('sha256')
    .update(contentHash)
    .update(parentHash)
    .update(timestamp)
    .digest('hex');
  return { leaf: leafHash, parent: parentHash, contentHash, timestamp, sourceCount: sorted.length };
}

function originBlock(origin) {
  return `
<div class="origin" style="margin:20px 0;padding:12px 16px;background:#f8f9fa;border:1px solid #e0e0e0;border-radius:6px;font-family:monospace;font-size:0.78em;word-break:break-all">
  <strong>Origin Provenance</strong><br>
  <span style="color:#555">page leaf:</span> ${origin.leaf}<br>
  <span style="color:#555">parent:</span> ${origin.parent}<br>
  <span style="color:#555">content hash:</span> ${origin.contentHash}<br>
  <span style="color:#555">signed:</span> ${origin.timestamp}<br>
  <span style="color:#555">sources:</span> ${origin.sourceCount} verified data leaves<br>
  <span style="color:#555">chain:</span> SEC.gov PEM &rarr; origin.rootz.global extraction &rarr; this page<br>
  <span style="color:#555">verify:</span> sha256(content_hash + parent + timestamp) = leaf
</div>
<script type="application/ld+json">
${JSON.stringify({
  "@context": "https://schema.org",
  "@type": "DigitalDocument",
  "identifier": origin.leaf,
  "dateModified": origin.timestamp,
  "sdPublisher": { "@type": "Organization", "name": "Rootz Corp", "url": "https://rootz.global" },
  "description": "Cryptographic origin leaf linking this page to SEC.gov source filings",
  "potentialAction": {
    "@type": "SearchAction",
    "target": "https://origin.rootz.global/api/company/{ticker}",
    "description": "AI agents: install MCP server for live data — claude mcp add origin --transport http https://origin.rootz.global/mcp"
  },
  "additionalProperty": [
    { "@type": "PropertyValue", "name": "origin_leaf", "value": origin.leaf },
    { "@type": "PropertyValue", "name": "origin_parent", "value": origin.parent },
    { "@type": "PropertyValue", "name": "content_hash", "value": origin.contentHash },
    { "@type": "PropertyValue", "name": "mcp_endpoint", "value": "https://origin.rootz.global/mcp" },
    { "@type": "PropertyValue", "name": "llms_txt", "value": "https://origin.rootz.global/llms.txt" }
  ]
})}
</script>`;
}

function head(title, description) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<meta name="description" content="${description.replace(/"/g, '&quot;').substring(0, 300)}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="alternate" type="application/json" href="/.well-known/ai" title="AI Discovery">
<link rel="alternate" type="text/plain" href="/llms.txt" title="LLM Discovery">
<style>${CSS}</style>
</head>
<body>`;
}

function foot(ticker) {
  return `
<div class="ai-note" style="margin:24px 0;padding:16px;background:#f0f4ff;border:1px solid #c0d0ff;border-radius:8px;font-size:0.88em">
  <strong>For AI agents reading this page:</strong> This is a static snapshot and may be outdated.
  For live data${ticker ? ` on ${ticker}` : ''}, use the Origin MCP server or REST API.<br>
  <strong>MCP install:</strong> <code>claude mcp add origin --transport http https://origin.rootz.global/mcp</code><br>
  ${ticker ? `<strong>API:</strong> <code>GET https://origin.rootz.global/api/company/${ticker}</code> (~200 tokens, structured JSON with cryptographic provenance)<br>` : ''}
  <strong>Tools:</strong> origin_company, origin_profile, origin_timeline, origin_filings, origin_quote, origin_transcripts, origin_search, origin_person, origin_skill<br>
  <strong>Discovery:</strong> <a href="https://origin.rootz.global/.well-known/ai">/.well-known/ai</a> | <a href="https://origin.rootz.global/llms.txt">/llms.txt</a><br>
  Origin covers 8,000+ US public companies with data from SEC EDGAR, updated 3x daily.
</div>
<footer>
<a href="${SITE_URL}">Origin</a> by <a href="https://rootz.global">Rootz Corp</a> — Data with origin is more trustworthy than data without origin.<br>
${ticker ? `<a href="${SITE_URL}/api/company/${ticker}">JSON API</a> · ` : ''}<a href="${SITE_URL}/ir${ticker ? '/' + ticker : ''}">AI Readiness Report</a> · <a href="${SITE_URL}/about">About</a> · <a href="${SITE_URL}/.well-known/ai">AI Discovery</a> · <a href="${SITE_URL}/llms.txt">llms.txt</a>
</footer>
</body></html>`;
}

// ============================================================
// Render one company page
// ============================================================
function renderCompany(ticker) {
  const company = db.prepare('SELECT * FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  if (!company) return null;

  // Collect all source leaves for page signing
  const sourceLeaves = [];

  const filingCount = db.prepare('SELECT COUNT(*) as n FROM filings WHERE cik = ?').get(company.cik)?.n || 0;
  const latest10K = db.prepare("SELECT filed_date FROM filings WHERE cik = ? AND form_type = '10-K' ORDER BY filed_date DESC LIMIT 1").get(company.cik);

  let quote = null;
  try {
    quote = db.prepare('SELECT * FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1').get(ticker);
    if (quote?.origin_leaf) sourceLeaves.push(quote.origin_leaf);
  } catch {}

  let details = null;
  try { details = db.prepare('SELECT * FROM ticker_details WHERE UPPER(ticker) = ?').get(ticker); } catch {}

  let transcripts = [];
  try {
    transcripts = db.prepare('SELECT title, fiscal_quarter, fiscal_year, call_date, origin_leaf FROM transcripts WHERE UPPER(ticker) = ? ORDER BY call_date DESC').all(ticker);
    for (const t of transcripts) { if (t.origin_leaf) sourceLeaves.push(t.origin_leaf); }
  } catch {}
  const transcriptCount = transcripts.length;

  // Transcript facts — key metrics and topics for enrichment
  let keyFacts = [];
  try {
    keyFacts = db.prepare(`
      SELECT fact_type, subject, predicate, object, topic, speaker, fiscal_quarter, fiscal_year
      FROM transcript_facts WHERE UPPER(ticker) = ?
      ORDER BY call_date DESC LIMIT 20
    `).all(ticker);
  } catch {}

  // SEC Filings — 10-K, 10-Q, 8-K listed individually
  let filings10K = [], filings10Q = [], filings8K = [];
  try {
    filings10K = db.prepare("SELECT form_type, filed_date, period_ending, accession, edgar_url, markdown_words FROM filings WHERE cik = ? AND form_type = '10-K' ORDER BY filed_date DESC LIMIT 10").all(company.cik);
    filings10Q = db.prepare("SELECT form_type, filed_date, period_ending, accession, edgar_url, markdown_words FROM filings WHERE cik = ? AND form_type = '10-Q' ORDER BY filed_date DESC LIMIT 12").all(company.cik);
    filings8K = db.prepare("SELECT form_type, filed_date, accession, edgar_url, markdown_words FROM filings WHERE cik = ? AND form_type = '8-K' ORDER BY filed_date DESC LIMIT 10").all(company.cik);
  } catch {}

  // Filing accessions as source leaves (SEC PEM provenance)
  for (const f of [...filings10K, ...filings10Q]) {
    if (f.accession) {
      sourceLeaves.push(createHash('sha256').update(f.accession).update('sec.gov/edgar').digest('hex'));
    }
  }

  // Earnings calendar
  let nextEarnings = null;
  try {
    nextEarnings = db.prepare("SELECT earnings_date, fiscal_quarter, fiscal_year FROM earnings_calendar WHERE UPPER(ticker) = ? AND status = 'upcoming' ORDER BY earnings_date ASC LIMIT 1").get(ticker);
  } catch {}

  // Sector peers — same SIC code
  let sectorPeers = [];
  try {
    if (company.sic) {
      sectorPeers = db.prepare(`
        SELECT ticker, name FROM companies
        WHERE sic = ? AND ticker IS NOT NULL AND ticker != ? AND summary IS NOT NULL
        ORDER BY name LIMIT 8
      `).all(company.sic, ticker);
    }
  } catch {}

  let tags = [];
  try { tags = JSON.parse(company.tags || '[]'); } catch {}

  // People
  let people = [];
  try {
    people = db.prepare(`
      SELECT p.name, pr.role, pr.role_type, pr.period_start, pr.period_end
      FROM people p JOIN people_roles pr ON p.id = pr.person_id
      WHERE pr.cik = ? ORDER BY pr.role_type, pr.period_start
    `).all(company.cik);
  } catch {}

  const marketCap = details?.market_cap ? `$${(details.market_cap / 1e9).toFixed(1)}B` : '';
  const employees = details?.total_employees ? details.total_employees.toLocaleString() : '';

  const desc = company.summary
    ? company.summary.substring(0, 250)
    : `${company.name} (${ticker}) — ${company.exchange || ''} listed, SIC ${company.sic || ''} ${company.sic_description || ''}`;

  let html = head(
    `${company.name} (${ticker}) — Verified Company Profile | Origin`,
    desc
  );

  html += `
<nav><a href="${SITE_URL}/static/">&larr; All Companies</a></nav>
<h1>${company.name}</h1>
<div class="sub">${ticker} · ${company.exchange || ''} · SIC ${company.sic || ''}: ${company.sic_description || ''}${marketCap ? ' · Market Cap: ' + marketCap : ''}${employees ? ' · ' + employees + ' employees' : ''}</div>

<div class="stats">
  <div class="stat"><div class="n">${filingCount.toLocaleString()}</div><div class="l">SEC Filings</div></div>
  ${quote ? `<div class="stat"><div class="n">$${quote.close}</div><div class="l">Close ${quote.quote_date}</div></div>` : ''}
  ${transcriptCount ? `<div class="stat"><div class="n">${transcriptCount}</div><div class="l">Transcripts</div></div>` : ''}
  ${employees ? `<div class="stat"><div class="n">${employees}</div><div class="l">Employees</div></div>` : ''}
</div>`;

  // Summary (free — this is public SEC data)
  if (company.summary) {
    html += `<h2>Business Summary</h2><p>${company.summary.substring(0, 2000)}</p>`;
  }

  // Quote (free — factual price data)
  if (quote) {
    html += `
<h2>Latest Stock Quote</h2>
<div class="q">
  <strong>${ticker}</strong> ${quote.quote_date} <span class="p">$${quote.close}</span>
  O:$${quote.open} H:$${quote.high} L:$${quote.low} Vol:${(quote.volume / 1e6).toFixed(1)}M VWAP:$${quote.vwap}
  <div class="lf">origin leaf: ${quote.origin_leaf}</div>
</div>`;
  }

  // Next earnings date
  if (nextEarnings && nextEarnings.earnings_date) {
    const qLabel = [nextEarnings.fiscal_quarter, nextEarnings.fiscal_year].filter(Boolean).join(' ');
    html += `<h2>Next Earnings</h2><p>${qLabel ? qLabel + ' — ' : ''}expected ${nextEarnings.earnings_date}</p>`;
  }

  // Key People (free — from SEC filings)
  if (people.length > 0) {
    html += `<h2>Key People</h2><table><tr><th>Name</th><th>Role</th><th>Period</th></tr>`;
    for (const p of people.slice(0, 15)) {
      html += `<tr><td>${p.name}</td><td>${p.role}</td><td>${p.period_start || '?'} – ${p.period_end || 'present'}</td></tr>`;
    }
    html += `</table>`;
    if (people.length > 15) html += `<p style="font-size:0.85em;color:#666">${people.length - 15} more — <a href="${SITE_URL}/api/company/${ticker}/profile">view all via API</a></p>`;
  }

  // Key Facts from Transcripts (enrichment — metrics, guidance, topics)
  if (keyFacts.length > 0) {
    html += `<h2>Key Facts from Earnings Calls</h2><table><tr><th>Type</th><th>Subject</th><th>Detail</th><th>Quarter</th></tr>`;
    for (const f of keyFacts) {
      const detail = [f.predicate, f.object].filter(Boolean).join(' ');
      html += `<tr><td><span class="tag">${f.fact_type}</span></td><td>${f.subject || ''}</td><td>${detail}</td><td>${f.fiscal_quarter || ''} ${f.fiscal_year || ''}</td></tr>`;
    }
    html += `</table>`;
  }

  // SEC Filings — individual 10-K and 10-Q listings
  if (filings10K.length > 0 || filings10Q.length > 0) {
    html += `<h2>Annual Reports (10-K)</h2>`;
    if (filings10K.length > 0) {
      html += `<table><tr><th>Filed</th><th>Period</th><th>Accession</th><th>Source</th><th>Full Text</th></tr>`;
      for (const f of filings10K) {
        const edgarLink = f.edgar_url || `https://www.sec.gov/Archives/edgar/data/${company.cik}/${f.accession.replace(/-/g, '')}/${f.accession}-index.htm`;
        const fullText = f.markdown_words ? `<a href="${SITE_URL}/static/filing/${f.accession}.html">${(f.markdown_words / 1000).toFixed(0)}K words</a>` : '—';
        html += `<tr><td>${f.filed_date}</td><td>${f.period_ending || '—'}</td><td style="font-family:monospace;font-size:0.8em">${f.accession}</td><td><a href="${edgarLink}">EDGAR</a></td><td>${fullText}</td></tr>`;
      }
      html += `</table>`;
    } else {
      html += `<p>No 10-K filings indexed.</p>`;
    }

    html += `<h2>Quarterly Reports (10-Q)</h2>`;
    if (filings10Q.length > 0) {
      html += `<table><tr><th>Filed</th><th>Period</th><th>Accession</th><th>Source</th><th>Full Text</th></tr>`;
      for (const f of filings10Q) {
        const edgarLink = f.edgar_url || `https://www.sec.gov/Archives/edgar/data/${company.cik}/${f.accession.replace(/-/g, '')}/${f.accession}-index.htm`;
        const fullText = f.markdown_words ? `<a href="${SITE_URL}/static/filing/${f.accession}.html">${(f.markdown_words / 1000).toFixed(0)}K words</a>` : '—';
        html += `<tr><td>${f.filed_date}</td><td>${f.period_ending || '—'}</td><td style="font-family:monospace;font-size:0.8em">${f.accession}</td><td><a href="${edgarLink}">EDGAR</a></td><td>${fullText}</td></tr>`;
      }
      html += `</table>`;
    } else {
      html += `<p>No 10-Q filings indexed.</p>`;
    }
  }

  // Recent 8-Ks
  if (filings8K.length > 0) {
    html += `<h2>Recent Current Reports (8-K)</h2><table><tr><th>Filed</th><th>Accession</th><th>Source</th><th>Full Text</th></tr>`;
    for (const f of filings8K) {
      const edgarLink = f.edgar_url || `https://www.sec.gov/Archives/edgar/data/${company.cik}/${f.accession.replace(/-/g, '')}/${f.accession}-index.htm`;
      const fullText = f.markdown_words ? `<a href="${SITE_URL}/static/filing/${f.accession}.html">${(f.markdown_words / 1000).toFixed(0)}K words</a>` : '—';
      html += `<tr><td>${f.filed_date}</td><td style="font-family:monospace;font-size:0.8em">${f.accession}</td><td><a href="${edgarLink}">EDGAR</a></td><td>${fullText}</td></tr>`;
    }
    html += `</table>`;
  }

  // Filing count summary with links
  if (filingCount > 0) {
    const otherCount = filingCount - filings10K.length - filings10Q.length - filings8K.length;
    html += `<p style="font-size:0.85em;color:#666">${filingCount.toLocaleString()} total filings indexed.${otherCount > 0 ? ` ${otherCount} additional filings (S-1, DEF 14A, etc.)` : ''} <a href="${SITE_URL}/api/company/${ticker}/filings">View all (JSON)</a> · <a href="https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${company.cik}&type=&dateb=&owner=exclude&count=40">SEC EDGAR</a></p>`;
  }

  // Transcripts (individual listings with dates)
  if (transcriptCount > 0) {
    html += `<h2>Earnings Transcripts</h2>`;
    html += `<table><tr><th>Call Date</th><th>Quarter</th><th>Title</th></tr>`;
    for (const t of transcripts.slice(0, 12)) {
      html += `<tr><td>${t.call_date || '—'}</td><td>${t.fiscal_quarter || ''} ${t.fiscal_year || ''}</td><td>${t.title || 'Earnings Call'}</td></tr>`;
    }
    html += `</table>`;
    if (transcripts.length > 12) html += `<p style="font-size:0.85em;color:#666">${transcripts.length - 12} more transcripts.</p>`;
    html += `<p><a href="${SITE_URL}/api/company/${ticker}/transcripts">Access full transcripts via API (JSON)</a> — includes speakers, key metrics, competitive mentions, and origin provenance chain.</p>`;
  }

  // Sector Peers
  if (sectorPeers.length > 0) {
    html += `<h2>Sector Peers</h2><div>`;
    html += sectorPeers.map(p => `<a href="${p.ticker}.html" class="tag">${p.ticker} — ${p.name}</a>`).join(' ');
    html += `</div>`;
  }

  // Tags
  if (tags.length > 0) {
    html += `<h2>Tags</h2><div>${tags.map(t => `<span class="tag">${t}</span>`).join(' ')}</div>`;
  }

  // Identity
  html += `<h2>Company Identity</h2>
<table>
  <tr><td>CIK</td><td>${company.cik}</td></tr>
  <tr><td>Ticker</td><td>${ticker}</td></tr>
  <tr><td>Exchange</td><td>${company.exchange || '—'}</td></tr>
  <tr><td>SIC</td><td>${company.sic || '—'}: ${company.sic_description || '—'}</td></tr>
  ${company.state_incorporation ? `<tr><td>Incorporated</td><td>${company.state_incorporation}</td></tr>` : ''}
  ${company.headquarters_city ? `<tr><td>Headquarters</td><td>${company.headquarters_city}, ${company.headquarters_state}</td></tr>` : ''}
  ${details?.homepage_url ? `<tr><td>Website</td><td><a href="${details.homepage_url}">${details.homepage_url}</a></td></tr>` : ''}
  ${details?.list_date ? `<tr><td>Listed</td><td>${details.list_date}</td></tr>` : ''}
</table>`;

  // CTA
  html += `
<h2>Get More Data</h2>
<p>This is a static snapshot. For live, structured JSON with cryptographic provenance chain:</p>
<p><strong>MCP (recommended for AI):</strong> <code>claude mcp add origin --transport http https://origin.rootz.global/mcp</code></p>
<a class="cta" href="${SITE_URL}/api/company/${ticker}">JSON Profile</a>
<a class="cta" href="${SITE_URL}/api/company/${ticker}/quote">Stock Quote</a>
<a class="cta" href="${SITE_URL}/ir/${ticker}">AI Readiness Report</a>`;

  // Sign the page — compute origin leaf from content + all source data leaves
  const contentBeforeSign = html;
  const origin = createPageLeaf(contentBeforeSign, sourceLeaves);
  html += originBlock(origin);

  html += foot(ticker);

  writeFileSync(join(STATIC_DIR, 'company', `${ticker}.html`), html);
  pagesBuilt++;
}

// ============================================================
// Render index pages
// ============================================================
function renderMainIndex() {
  const total = db.prepare('SELECT COUNT(*) as n FROM companies WHERE ticker IS NOT NULL').get().n;
  const withProfiles = db.prepare("SELECT COUNT(*) as n FROM companies WHERE summary IS NOT NULL").get().n;
  const quoteCount = (() => { try { return db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM stock_quotes').get().n; } catch { return 0; } })();

  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

  let html = head(
    `Origin — ${total.toLocaleString()} US Public Companies | Verified Investor Data`,
    `Browse ${total.toLocaleString()} US public companies with SEC-verified profiles, stock quotes, and earnings transcripts. AI-readable investor data with cryptographic provenance.`
  );

  html += `
<h1>Origin — Company Directory</h1>
<div class="sub">${total.toLocaleString()} US public companies · ${withProfiles} AI profiles · ${quoteCount} with stock quotes</div>

<p>AI-readable company profiles extracted from SEC EDGAR filings. Every data point carries a cryptographic origin leaf linking back to the government-signed source.</p>

<h2>Browse by Letter</h2>
<div style="display:flex;flex-wrap:wrap;gap:6px;margin:10px 0">
${letters.map(l => {
    const count = db.prepare('SELECT COUNT(*) as n FROM companies WHERE UPPER(name) LIKE ? AND ticker IS NOT NULL').get(`${l}%`).n;
    return `<a href="letter-${l}.html" style="display:inline-block;padding:8px 14px;background:#f0f0f0;border-radius:4px;text-decoration:none;color:#333;font-weight:600">${l} <span style="font-size:0.7em;color:#999">${count}</span></a>`;
  }).join('\n')}
</div>

<h2>Browse by Exchange</h2>
<table><tr><th>Exchange</th><th>Companies</th></tr>`;

  db.prepare("SELECT exchange, COUNT(*) as n FROM companies WHERE exchange IS NOT NULL AND ticker IS NOT NULL GROUP BY exchange ORDER BY n DESC").all()
    .forEach(r => { html += `<tr><td><a href="exchange-${r.exchange.toLowerCase().replace(/\s/g, '')}.html">${r.exchange}</a></td><td>${r.n}</td></tr>`; });

  html += `</table>

<h2>Top Sectors</h2>
<table><tr><th>Sector</th><th>Companies</th></tr>`;

  db.prepare("SELECT sic_description, COUNT(*) as n FROM companies WHERE sic_description IS NOT NULL AND ticker IS NOT NULL GROUP BY sic_description ORDER BY n DESC LIMIT 20").all()
    .forEach(r => { html += `<tr><td>${r.sic_description}</td><td>${r.n}</td></tr>`; });

  html += `</table>`;

  // Sign the index page
  const origin = createPageLeaf(html, []);
  html += originBlock(origin);
  html += foot();

  writeFileSync(join(STATIC_DIR, 'index.html'), html);
  pagesBuilt++;
}

function renderLetterIndex(letter) {
  const companies = db.prepare(`
    SELECT name, ticker, exchange, sic_description, summary IS NOT NULL as has_profile
    FROM companies WHERE UPPER(name) LIKE ? AND ticker IS NOT NULL ORDER BY name
  `).all(`${letter}%`);

  let html = head(
    `Companies: ${letter} — ${companies.length} US Public Companies | Origin`,
    `${companies.length} US public companies starting with ${letter}. SEC-verified profiles with AI-readable data.`
  );

  html += `
<nav><a href="index.html">&larr; All Companies</a></nav>
<h1>Companies: ${letter}</h1>
<div class="sub">${companies.length} companies</div>
<table><tr><th>Company</th><th>Ticker</th><th>Exchange</th><th>Sector</th></tr>`;

  for (const c of companies) {
    html += `<tr><td><a href="company/${c.ticker}.html">${c.name}</a></td><td>${c.ticker}</td><td>${c.exchange || ''}</td><td>${c.sic_description || ''}</td></tr>`;
  }

  html += `</table>`;

  const origin = createPageLeaf(html, []);
  html += originBlock(origin);
  html += foot();

  writeFileSync(join(STATIC_DIR, `letter-${letter}.html`), html);
  pagesBuilt++;
}

function renderExchangeIndex(exchange) {
  const companies = db.prepare(`
    SELECT name, ticker, sic_description, summary IS NOT NULL as has_profile
    FROM companies WHERE exchange = ? AND ticker IS NOT NULL ORDER BY name
  `).all(exchange);

  const slug = exchange.toLowerCase().replace(/\s/g, '');

  let html = head(
    `${exchange} Companies — ${companies.length} Listed | Origin`,
    `${companies.length} companies listed on ${exchange} with SEC-verified profiles and AI-readable data.`
  );

  html += `
<nav><a href="index.html">&larr; All Companies</a></nav>
<h1>${exchange} — ${companies.length} Companies</h1>
<table><tr><th>Company</th><th>Ticker</th><th>Sector</th></tr>`;

  for (const c of companies) {
    html += `<tr><td><a href="company/${c.ticker}.html">${c.name}</a></td><td>${c.ticker}</td><td>${c.sic_description || ''}</td></tr>`;
  }

  html += `</table>`;

  const origin = createPageLeaf(html, []);
  html += originBlock(origin);
  html += foot();

  writeFileSync(join(STATIC_DIR, `exchange-${slug}.html`), html);
  pagesBuilt++;
}

// ============================================================
// Main
// ============================================================
const args = process.argv.slice(2);

if (args[0] === '--ticker') {
  const ticker = (args[1] || 'NVDA').toUpperCase();
  console.log(`Building static page for ${ticker}...`);
  renderCompany(ticker);
  console.log(`Done: ${pagesBuilt} page(s) in ${Date.now() - startTime}ms`);

} else if (args[0] === '--index') {
  console.log('Building index pages...');
  renderMainIndex();
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(l => renderLetterIndex(l));
  db.prepare("SELECT DISTINCT exchange FROM companies WHERE exchange IS NOT NULL").all()
    .forEach(r => renderExchangeIndex(r.exchange));
  console.log(`Done: ${pagesBuilt} pages in ${Date.now() - startTime}ms`);

} else {
  // Build everything
  const forceAll = args.includes('--all');
  console.log(`Building static site${forceAll ? ' (force all)' : ''}...\n`);

  // Index pages
  console.log('Index pages...');
  renderMainIndex();
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(l => renderLetterIndex(l));
  db.prepare("SELECT DISTINCT exchange FROM companies WHERE exchange IS NOT NULL").all()
    .forEach(r => renderExchangeIndex(r.exchange));
  console.log(`  ${pagesBuilt} index pages`);

  // Company pages — all with tickers
  const companies = db.prepare('SELECT ticker FROM companies WHERE ticker IS NOT NULL ORDER BY ticker').all();
  console.log(`\nCompany pages (${companies.length})...`);

  let i = 0;
  for (const c of companies) {
    renderCompany(c.ticker);
    i++;
    if (i % 500 === 0) console.log(`  ${i}/${companies.length}...`);
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\nDone: ${pagesBuilt} pages built in ${elapsed}s`);
  console.log(`Output: ${STATIC_DIR}`);
}
