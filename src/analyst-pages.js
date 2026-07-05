/**
 * analyst-pages.js — Web routes for /analyst/* pages
 * Shows per-company AI commentary with origin chain visualization
 */
import { readFileSync, existsSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import db from './db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ANALYST_DIR = join(__dirname, '..', 'data', 'analyst');

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const ANALYST_CSS = `
  * { box-sizing: border-box; }
  body { font-family: -apple-system, system-ui, sans-serif; max-width: 900px; margin: 0 auto; padding: 40px 20px; color: #e1e4e8; background: #0d1117; line-height: 1.7; }
  h1 { font-size: 1.8em; color: #f0f6fc; margin-bottom: 4px; }
  h2 { font-size: 1.3em; color: #c9d1d9; margin-top: 30px; border-bottom: 1px solid #30363d; padding-bottom: 6px; }
  h3 { font-size: 1.05em; color: #58a6ff; margin-top: 24px; }
  a { color: #58a6ff; text-decoration: none; }
  a:hover { text-decoration: underline; }
  .subtitle { color: #8b949e; margin-bottom: 20px; font-size: 0.9em; }
  .disclaimer { background: #161b22; border: 1px solid #30363d; border-radius: 6px; padding: 10px 16px; font-size: 0.82em; color: #8b949e; margin: 16px 0; }
  .observation { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 20px; margin: 16px 0; }
  .observation h3 { margin-top: 0; }
  .obs-meta { font-size: 0.8em; color: #8b949e; margin-bottom: 10px; }
  .obs-meta code { background: #0d1117; padding: 2px 6px; border-radius: 3px; color: #f0883e; font-size: 0.9em; }
  .obs-body { color: #c9d1d9; }
  .obs-links { margin-top: 12px; font-size: 0.85em; color: #8b949e; }
  .obs-links a { margin-right: 16px; }
  .chain-viz { display: flex; gap: 8px; flex-wrap: wrap; margin: 16px 0; }
  .chain-node { background: #161b22; border: 1px solid #30363d; border-radius: 6px; padding: 8px 12px; font-size: 0.78em; font-family: monospace; color: #f0883e; }
  .chain-node.latest { border-color: #58a6ff; color: #58a6ff; }
  .chain-arrow { color: #30363d; line-height: 36px; }
  .stats { display: flex; gap: 12px; margin: 16px 0; flex-wrap: wrap; }
  .stat { background: #161b22; border: 1px solid #30363d; border-radius: 6px; padding: 12px 16px; min-width: 100px; text-align: center; }
  .stat .num { font-size: 1.4em; font-weight: 700; color: #58a6ff; }
  .stat .label { font-size: 0.75em; color: #8b949e; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; }
  th, td { padding: 8px 12px; border-bottom: 1px solid #21262d; text-align: left; font-size: 0.88em; }
  th { color: #8b949e; font-size: 0.78em; text-transform: uppercase; letter-spacing: 0.5px; }
  .ticker-link { font-weight: 700; color: #58a6ff; }
  footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid #30363d; color: #484f58; font-size: 0.82em; }
  nav { border-bottom: 1px solid #30363d; padding: 10px 0; margin-bottom: 20px; font-size: 0.9em; }
  nav a { margin-right: 16px; color: #8b949e; }
  nav a:hover { color: #58a6ff; }
`;

export default function mountAnalystPages(app, logAccess) {
  // ============================================================
  // /analyst — Index of all tracked companies
  // ============================================================
  app.get('/coverage', (req, res) => {
    logAccess(req, null, 0, 200);

    let companies = [];
    try {
      companies = db.prepare(`
        SELECT ticker, COUNT(*) as observations, MAX(created_at) as last_obs,
          (SELECT origin_leaf FROM analyst_observations a2 WHERE a2.ticker = a1.ticker ORDER BY id DESC LIMIT 1) as latest_leaf
        FROM analyst_observations a1
        GROUP BY ticker
        ORDER BY last_obs DESC
      `).all();
    } catch {}

    // Enrich with company data
    companies.forEach(c => {
      const co = db.prepare('SELECT name, exchange FROM companies WHERE UPPER(ticker) = ?').get(c.ticker);
      c.name = co?.name || c.ticker;
      c.exchange = co?.exchange || '';
      try {
        c.queries = db.prepare('SELECT COUNT(*) as n FROM agent_access_log WHERE cik_requested = (SELECT cik FROM companies WHERE UPPER(ticker) = ?)').get(c.ticker)?.n || 0;
      } catch { c.queries = 0; }
    });

    const totalObs = companies.reduce((s, c) => s + c.observations, 0);

    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Origin Analyst — AI Company Coverage</title>
  <meta name="description" content="Origin Stock Analyst: AI-generated, cryptographically signed analysis for ${companies.length} public companies. Every observation chains back to SEC filings.">
  <style>${ANALYST_CSS}</style>
</head>
<body>
  <nav><a href="/">Origin</a> <a href="/coverage" style="color:#58a6ff;font-weight:600">Coverage</a> <a href="/ir">Scanner</a> <a href="/companies">Companies</a> <a href="/pricing">Pricing</a></nav>

  <h1>Origin Analyst</h1>
  <p class="subtitle">AI-generated company analysis with cryptographic provenance. Every observation is signed and chains back to SEC filings.</p>

  <div class="disclaimer"><strong>Not investment advice.</strong> Origin provides data analysis with cryptographic provenance. Every observation is derived from public SEC filings and presented as-is. Origin does not recommend buying, selling, or holding any security. Consult a licensed financial advisor.</div>

  <div class="stats">
    <div class="stat"><div class="num">${companies.length}</div><div class="label">Companies</div></div>
    <div class="stat"><div class="num">${totalObs}</div><div class="label">Observations</div></div>
    <div class="stat"><div class="num">${totalObs > 0 ? companies[0]?.last_obs?.split(' ')[0] || '-' : '-'}</div><div class="label">Last Updated</div></div>
  </div>

  <table>
    <tr><th>Ticker</th><th>Company</th><th>Observations</th><th>AI Queries</th><th>Last Observation</th><th>Latest Leaf</th></tr>
    ${companies.map(c => `<tr>
      <td><a href="/coverage/${c.ticker}" class="ticker-link">${c.ticker}</a></td>
      <td>${escapeHtml(c.name.substring(0, 35))}</td>
      <td>${c.observations}</td>
      <td>${c.queries}</td>
      <td style="font-size:0.82em">${c.last_obs?.split(' ')[0] || '-'}</td>
      <td style="font-family:monospace;font-size:0.75em;color:#f0883e">${c.latest_leaf?.substring(0, 12) || '-'}...</td>
    </tr>`).join('')}
  </table>

  <footer>
    <strong>Origin Analyst</strong> by <a href="https://rootz.global">Rootz Corp</a><br>
    Data with origin is more trustworthy than data without origin.<br>
    <a href="/.well-known/ai">AI Discovery</a> · <a href="/ir">Scanner</a> · <a href="/pricing">IR for AI Program</a>
  </footer>
</body>
</html>`);
  });

  // ============================================================
  // /analyst/:ticker — Company analyst page
  // ============================================================
  app.get('/coverage/:ticker', (req, res) => {
    const ticker = req.params.ticker.toUpperCase();
    logAccess(req, null, 0, 200);

    // Serve raw markdown to AI agents
    const ua = (req.headers['user-agent'] || '').toLowerCase();
    const wantsHtml = (req.headers['accept'] || '').includes('text/html') || ua.includes('mozilla');

    if (!wantsHtml) {
      const memPath = join(ANALYST_DIR, `${ticker}.md`);
      if (existsSync(memPath)) {
        return res.type('text/markdown').send(readFileSync(memPath, 'utf-8'));
      }
      return res.status(404).type('text').send(`No analyst coverage for ${ticker}`);
    }

    // Get observations
    const observations = db.prepare(`
      SELECT * FROM analyst_observations WHERE UPPER(ticker) = ? ORDER BY id DESC
    `).all(ticker);

    if (observations.length === 0) {
      return res.status(404).type('html').send(`<!DOCTYPE html><html><head><title>Not Found</title><style>${ANALYST_CSS}</style></head>
        <body><h1>${ticker} — No Coverage</h1><p>Origin Analyst has not started tracking this company yet.</p>
        <p><a href="/ir/${ticker}">Check AI readiness scan</a> · <a href="/coverage">View all coverage</a></p></body></html>`);
    }

    const company = db.prepare('SELECT * FROM companies WHERE UPPER(ticker) = ?').get(ticker);
    let det = null;
    try { det = db.prepare('SELECT * FROM ticker_details WHERE UPPER(ticker) = ?').get(ticker); } catch {}

    const mcap = det?.market_cap ? '$' + (det.market_cap / 1e9).toFixed(0) + 'B' : '';
    const queries = db.prepare('SELECT COUNT(*) as n FROM agent_access_log WHERE cik_requested = ?').get(company?.cik)?.n || 0;

    // Get latest observation title for OG tags
    const latestTitle = observations[0]?.observation?.match(/^## (.+)$/m)?.[1] || `${ticker} Analysis`;
    const latestSnippet = observations[0]?.observation?.replace(/^## .+\n\n?/, '').substring(0, 160).replace(/\n/g, ' ').trim() || '';
    const ogDescription = `${latestTitle}. ${latestSnippet}...`;

    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${ticker} — Origin Analyst | ${company?.name || ticker}</title>
  <meta name="description" content="Origin Analyst coverage of ${company?.name || ticker} ($${ticker}). ${observations.length} signed observations with cryptographic provenance chain.">
  <!-- Open Graph / Twitter Card -->
  <meta property="og:type" content="article">
  <meta property="og:url" content="https://origin.rootz.global/coverage/${ticker}">
  <meta property="og:title" content="${escapeHtml(ticker)} — ${escapeHtml(company?.name || ticker)} | Origin Analyst">
  <meta property="og:description" content="${escapeHtml(ogDescription)}">
  <meta property="og:image" content="https://origin.rootz.global/static/img/rootz-logo.svg">
  <meta property="og:site_name" content="Origin Analyst">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:site" content="@RootzOrigin">
  <meta name="twitter:title" content="$${escapeHtml(ticker)} — ${escapeHtml(latestTitle)}">
  <meta name="twitter:description" content="${escapeHtml(latestSnippet)}">
  <meta name="twitter:image" content="https://origin.rootz.global/static/img/rootz-logo.svg">
  <style>${ANALYST_CSS}</style>
</head>
<body>
  <nav><a href="/">Origin</a> <a href="/coverage">Analyst</a> <a href="/ir/${ticker}">Scanner</a> <a href="/api/company/${ticker}">API</a></nav>

  <h1>${escapeHtml(company?.name || ticker)}</h1>
  <p class="subtitle">${ticker} · ${company?.exchange || ''} · ${mcap} · ${queries} AI queries on Origin</p>

  <div class="disclaimer"><strong>Not investment advice.</strong> Origin reports data from public SEC filings with cryptographic provenance. No buy/sell/hold recommendations. Past performance does not indicate future results.</div>

  <div class="stats">
    <div class="stat"><div class="num">${observations.length}</div><div class="label">Observations</div></div>
    <div class="stat"><div class="num">${observations[0]?.chain_length || 0}</div><div class="label">Chain Length</div></div>
    <div class="stat"><div class="num">${queries}</div><div class="label">AI Queries</div></div>
  </div>

  <h2>Origin Chain</h2>
  <div class="chain-viz">
    ${observations.slice().reverse().map((o, i) => `
      ${i > 0 ? '<span class="chain-arrow">→</span>' : ''}
      <div class="chain-node ${i === observations.length - 1 ? 'latest' : ''}" title="${o.created_at}">#${o.chain_length} ${o.origin_leaf.substring(0, 8)}...</div>
    `).join('')}
  </div>

  <h2>Observations</h2>
  ${observations.map(o => `
    <div class="observation">
      <div class="obs-meta">
        ${o.created_at.split(' ')[0]} · Chain #${o.chain_length} · <code>${o.origin_leaf.substring(0, 16)}...</code>
        ${o.parent_leaf && o.parent_leaf !== '0'.repeat(64) ? ` · parent: <code>${o.parent_leaf.substring(0, 12)}...</code>` : ' · genesis'}
        · ${o.trigger_type} · ${o.model_used || 'template'}
      </div>
      <div class="obs-body">${o.observation.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</div>
      <div class="obs-links">
        <a href="/api/company/${ticker}">Company Data</a>
        <a href="/api/signals?ticker=${ticker}">Filing Signals</a>
        <a href="/ir/${ticker}">AI Scanner</a>
      </div>
    </div>
  `).join('')}

  <div style="margin-top:30px;text-align:center">
    <a href="/coverage" style="color:#8b949e">← All Coverage</a> ·
    <a href="/ir/${ticker}">Scan ${ticker}</a> ·
    <a href="/api/company/${ticker}">API Data</a>
  </div>

  <footer>
    <strong>Origin Analyst</strong> by <a href="https://rootz.global">Rootz Corp</a><br>
    Data with origin is more trustworthy than data without origin.
  </footer>
</body>
</html>`);
  });
}
