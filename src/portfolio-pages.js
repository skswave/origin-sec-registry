/**
 * portfolio-pages.js — Web routes for /portfolio pages
 * Shows Origin Signal Index: holdings, P&L, signal scores, methodology
 * Plus /portfolio/create — personal watchlist builder
 */
import db from './db.js';

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtMoney(n) {
  if (n == null) return '-';
  return '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function fmtPct(n) {
  if (n == null) return '-';
  const sign = n >= 0 ? '+' : '';
  return sign + n.toFixed(2) + '%';
}

function fmtPrice(n) {
  if (n == null) return '-';
  return '$' + Number(n).toFixed(2);
}

function pnlColor(n) {
  if (n == null) return '#8b949e';
  return n >= 0 ? '#3fb950' : '#f85149';
}

const PORTFOLIO_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, system-ui, sans-serif; max-width: 1000px; margin: 0 auto; padding: 40px 20px; color: #e1e4e8; background: #0d1117; line-height: 1.7; }
  h1 { font-size: 1.8em; color: #f0f6fc; margin-bottom: 4px; }
  h2 { font-size: 1.3em; color: #c9d1d9; margin-top: 30px; border-bottom: 1px solid #30363d; padding-bottom: 6px; }
  h3 { font-size: 1.05em; color: #58a6ff; margin-top: 20px; }
  a { color: #58a6ff; text-decoration: none; }
  a:hover { text-decoration: underline; }
  .subtitle { color: #8b949e; margin-bottom: 20px; font-size: 0.9em; }
  .disclaimer { background: #1c1208; border: 1px solid #5a3e0a; border-radius: 6px; padding: 12px 16px; font-size: 0.8em; color: #d29922; margin: 16px 0; line-height: 1.5; }
  .disclaimer strong { color: #e3b341; }
  .stats { display: flex; gap: 12px; margin: 16px 0; flex-wrap: wrap; }
  .stat { background: #161b22; border: 1px solid #30363d; border-radius: 6px; padding: 12px 16px; min-width: 110px; text-align: center; }
  .stat .num { font-size: 1.5em; font-weight: 700; }
  .stat .label { font-size: 0.72em; color: #8b949e; text-transform: uppercase; letter-spacing: 0.5px; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; }
  th, td { padding: 8px 10px; border-bottom: 1px solid #21262d; text-align: left; font-size: 0.85em; }
  th { color: #8b949e; font-size: 0.72em; text-transform: uppercase; letter-spacing: 0.5px; }
  .ticker-link { font-weight: 700; color: #58a6ff; }
  .positive { color: #3fb950; }
  .negative { color: #f85149; }
  .neutral { color: #8b949e; }
  .methodology { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 20px; margin: 16px 0; }
  .methodology h3 { margin-top: 0; }
  .methodology ul { margin: 8px 0 8px 20px; }
  .methodology li { margin: 4px 0; font-size: 0.88em; color: #c9d1d9; }
  .chart-area { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 20px; margin: 16px 0; }
  .chart-bar { display: flex; align-items: center; margin: 4px 0; }
  .chart-bar .label { width: 60px; font-size: 0.78em; color: #8b949e; }
  .chart-bar .bar { height: 18px; border-radius: 3px; min-width: 2px; transition: width 0.3s; }
  .chart-bar .val { margin-left: 8px; font-size: 0.78em; }
  footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid #30363d; color: #484f58; font-size: 0.82em; }
  nav { border-bottom: 1px solid #30363d; padding: 10px 0; margin-bottom: 20px; font-size: 0.9em; }
  nav a { margin-right: 16px; color: #8b949e; }
  nav a:hover { color: #58a6ff; }
  .score-bar { display: inline-block; height: 6px; border-radius: 3px; vertical-align: middle; }
  .watchlist-form { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 24px; margin: 16px 0; }
  .watchlist-form label { display: block; margin-bottom: 4px; font-size: 0.85em; color: #c9d1d9; }
  .watchlist-form input, .watchlist-form select { background: #0d1117; border: 1px solid #30363d; border-radius: 4px; padding: 8px 12px; color: #e1e4e8; font-size: 0.9em; width: 100%; margin-bottom: 12px; }
  .watchlist-form button { background: #238636; border: none; border-radius: 6px; color: #fff; padding: 10px 20px; font-size: 0.9em; cursor: pointer; }
  .watchlist-form button:hover { background: #2ea043; }
  @media (max-width: 600px) {
    .stats { flex-direction: column; }
    table { font-size: 0.78em; }
    th, td { padding: 6px 4px; }
  }
`;

const DISCLAIMER_HTML = `<div class="disclaimer">
  <strong>Not investment advice.</strong> The Origin Signal Index is a research demonstration that scores publicly traded companies
  using SEC filing signals, AI query volume, and earnings transcript data. Origin does not recommend buying, selling, or holding
  any security. All data is sourced from public filings (SEC EDGAR) and presented with cryptographic provenance.
  Past performance does not indicate future results. Consult a licensed financial advisor before making investment decisions.
</div>`;

export default function mountPortfolioPages(app, logAccess) {

  // ============================================================
  // GET /portfolio — Signal Index dashboard
  // ============================================================
  app.get('/portfolio', (req, res) => {
    logAccess(req, null, 0, 200);

    // Get positions
    const positions = db.prepare(
      "SELECT * FROM portfolio_positions WHERE status = 'open' ORDER BY entry_signal_score DESC"
    ).all();

    // Get config
    const capital = parseFloat(db.prepare("SELECT value FROM portfolio_config WHERE key = 'initial_capital'").get()?.value || '100000');
    const inceptionDate = db.prepare("SELECT value FROM portfolio_config WHERE key = 'inception_date'").get()?.value || '2026-03-09';

    // Compute cash from capital minus entry cost (not from config — backtest may not update it)
    let entryCost = 0;
    positions.forEach(p => { entryCost += p.shares * p.entry_price; });
    const cash = capital - entryCost;

    // Enrich positions with live prices
    let totalValue = cash;
    const enriched = positions.map(pos => {
      const q = db.prepare("SELECT close, quote_date FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1")
        .get(pos.ticker);
      const current = q?.close || pos.entry_price;
      const posValue = pos.shares * current;
      totalValue += posValue;
      const pnl = (current - pos.entry_price) * pos.shares;
      const pnlPct = (current - pos.entry_price) / pos.entry_price * 100;
      const weight = posValue / capital * 100;

      // Get company name
      const co = db.prepare('SELECT name FROM companies WHERE UPPER(ticker) = ?').get(pos.ticker);

      return {
        ...pos,
        name: co?.name || pos.ticker,
        current_price: current,
        quote_date: q?.quote_date || pos.current_date,
        pos_value: posValue,
        pnl,
        pnl_pct: pnlPct,
        weight,
      };
    });

    const totalReturn = (totalValue - capital) / capital * 100;
    const totalPnl = totalValue - capital;

    // Get snapshots for chart
    const snapshots = db.prepare("SELECT * FROM portfolio_snapshots ORDER BY snapshot_date").all();
    const latestSnap = snapshots[snapshots.length - 1];

    // Get latest scores
    const latestScoreDate = db.prepare("SELECT MAX(score_date) as d FROM portfolio_scores").get()?.d;
    let topScores = [];
    if (latestScoreDate) {
      topScores = db.prepare(
        "SELECT * FROM portfolio_scores WHERE score_date = ? ORDER BY rank LIMIT 30"
      ).all(latestScoreDate);
    }

    // SPY benchmark
    let spyReturn = null;
    if (latestSnap?.benchmark_value) {
      spyReturn = (latestSnap.benchmark_value - capital) / capital * 100;
    }
    const alpha = spyReturn != null ? totalReturn - spyReturn : null;

    // Sort for winners/losers
    const sorted = [...enriched].sort((a, b) => b.pnl_pct - a.pnl_pct);
    const bestPick = sorted[0];
    const worstPick = sorted[sorted.length - 1];

    // Performance sparkline data (last 20 snapshots)
    const sparkData = snapshots.slice(-20).map(s => ({
      date: s.snapshot_date,
      ret: (s.total_value - capital) / capital * 100,
      bench: s.benchmark_value ? (s.benchmark_value - capital) / capital * 100 : null,
    }));

    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Origin Signal Index \u2014 Model Portfolio</title>
  <meta name="description" content="Origin Signal Index: systematic stock selection using SEC filing signals, AI query volume, and earnings data. ${positions.length} positions, ${fmtPct(totalReturn)} return.">
  <meta property="og:title" content="Origin Signal Index \u2014 ${fmtPct(totalReturn)} Return">
  <meta property="og:description" content="Model portfolio built from filing signals, AI query volume, and transcript data. ${positions.length} holdings tracked with cryptographic provenance.">
  <meta property="og:url" content="https://origin.rootz.global/portfolio">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:site" content="@RootzOrigin">
  <style>${PORTFOLIO_CSS}</style>
</head>
<body>
  <nav>
    <a href="/">Origin</a>
    <a href="/coverage">Analyst</a>
    <a href="/portfolio" style="color:#58a6ff;font-weight:600">Signal Index</a>
    <a href="/companies">Companies</a>
    <a href="/pricing">Pricing</a>
  </nav>

  <h1>Origin Signal Index</h1>
  <p class="subtitle">Systematic stock selection using SEC filing signals, AI query volume, and earnings transcript data.<br>
  Inception: ${inceptionDate} \u00b7 ${positions.length} positions \u00b7 Long-only, no leverage</p>

  ${DISCLAIMER_HTML}

  <div class="stats">
    <div class="stat">
      <div class="num" style="color:${pnlColor(totalReturn)}">${fmtPct(totalReturn)}</div>
      <div class="label">Total Return</div>
    </div>
    <div class="stat">
      <div class="num" style="color:#58a6ff">${fmtMoney(totalValue)}</div>
      <div class="label">Portfolio Value</div>
    </div>
    <div class="stat">
      <div class="num" style="color:${pnlColor(totalPnl)}">${totalPnl >= 0 ? '+' : ''}${fmtMoney(totalPnl)}</div>
      <div class="label">P&L</div>
    </div>
    ${spyReturn != null ? `<div class="stat">
      <div class="num" style="color:${pnlColor(spyReturn)}">${fmtPct(spyReturn)}</div>
      <div class="label">SPY (Benchmark)</div>
    </div>` : ''}
    ${alpha != null ? `<div class="stat">
      <div class="num" style="color:${pnlColor(alpha)}">${fmtPct(alpha)}</div>
      <div class="label">Alpha vs SPY</div>
    </div>` : ''}
    <div class="stat">
      <div class="num" style="color:#8b949e">${positions.length}</div>
      <div class="label">Positions</div>
    </div>
  </div>

  ${sparkData.length > 1 ? `
  <div class="chart-area">
    <h3 style="margin-top:0">Performance History</h3>
    <div style="font-size:0.78em;color:#8b949e;margin-bottom:8px">${sparkData[0].date} \u2014 ${sparkData[sparkData.length-1].date}</div>
    ${sparkData.map(d => {
      const barWidth = Math.max(2, Math.abs(d.ret) * 3);
      const benchWidth = d.bench != null ? Math.max(2, Math.abs(d.bench) * 3) : 0;
      return `<div class="chart-bar">
        <span class="label">${d.date.substring(5)}</span>
        <span class="bar" style="width:${barWidth}px;background:${d.ret >= 0 ? '#3fb950' : '#f85149'}"></span>
        <span class="val" style="color:${pnlColor(d.ret)}">${fmtPct(d.ret)}</span>
        ${d.bench != null ? `<span style="margin-left:8px;font-size:0.72em;color:#8b949e">SPY ${fmtPct(d.bench)}</span>` : ''}
      </div>`;
    }).join('')}
  </div>` : ''}

  <h2>Holdings</h2>
  ${enriched.length > 0 ? `
  <table>
    <tr>
      <th>Ticker</th><th>Company</th><th>Shares</th><th>Entry</th><th>Current</th>
      <th>P&L</th><th>Return</th><th>Weight</th><th>Signal Score</th>
    </tr>
    ${enriched.map(p => `<tr>
      <td><a href="/coverage/${p.ticker}" class="ticker-link">${p.ticker}</a></td>
      <td style="font-size:0.82em">${escapeHtml(p.name.substring(0, 30))}</td>
      <td>${p.shares}</td>
      <td>${fmtPrice(p.entry_price)}</td>
      <td>${fmtPrice(p.current_price)}</td>
      <td style="color:${pnlColor(p.pnl)}">${p.pnl >= 0 ? '+' : ''}${fmtMoney(p.pnl)}</td>
      <td style="color:${pnlColor(p.pnl_pct)}">${fmtPct(p.pnl_pct)}</td>
      <td>${p.weight.toFixed(1)}%</td>
      <td>
        <span class="score-bar" style="width:${Math.round(p.entry_signal_score || 0)}px;background:${(p.entry_signal_score || 0) > 50 ? '#3fb950' : '#58a6ff'}"></span>
        ${(p.entry_signal_score || 0).toFixed(1)}
      </td>
    </tr>`).join('')}
  </table>

  ${bestPick ? `<div style="margin:12px 0;font-size:0.88em">
    <span class="positive">\u25b2 Best: ${bestPick.ticker} ${fmtPct(bestPick.pnl_pct)}</span>
    &nbsp;\u00b7&nbsp;
    <span class="negative">\u25bc Worst: ${worstPick.ticker} ${fmtPct(worstPick.pnl_pct)}</span>
  </div>` : ''}
  ` : '<p style="color:#8b949e">No positions allocated. Run backtest to generate portfolio.</p>'}

  ${topScores.length > 0 ? `
  <h2>Signal Scores <span style="font-size:0.7em;color:#8b949e">(${latestScoreDate})</span></h2>
  <table>
    <tr><th>#</th><th>Ticker</th><th>Filing (40%)</th><th>Query (30%)</th><th>Transcript (30%)</th><th>Total</th></tr>
    ${topScores.slice(0, 20).map(s => `<tr>
      <td>${s.rank}</td>
      <td><a href="/coverage/${s.ticker}" class="ticker-link">${s.ticker}</a></td>
      <td>${s.filing_score.toFixed(1)}</td>
      <td>${s.query_score.toFixed(1)}</td>
      <td>${s.transcript_score.toFixed(1)}</td>
      <td style="font-weight:600">${s.total_score.toFixed(1)}</td>
    </tr>`).join('')}
  </table>` : ''}

  <div class="methodology">
    <h3>Methodology</h3>
    <p style="font-size:0.88em;color:#c9d1d9;margin-bottom:12px">
      The Origin Signal Index scores publicly traded companies using three data sources, all derived from public SEC filings and observable AI agent behavior:
    </p>
    <ul>
      <li><strong>Filing Signals (40%)</strong> \u2014 Pattern detection in 10-K/10-Q filings: AI adoption, capex increases, platform shifts, growth inflection points. Each signal links to the exact filing sentence.</li>
      <li><strong>AI Query Volume (30%)</strong> \u2014 How often AI agents (GPT, Claude, Gemini, Perplexity) query this company on Origin. Includes momentum (7-day surge vs average) and platform diversity.</li>
      <li><strong>Transcript Coverage (30%)</strong> \u2014 Depth of earnings call data: transcript count, extracted fact density, speaker diversity. More data = higher confidence in our understanding.</li>
    </ul>
    <p style="font-size:0.88em;color:#c9d1d9;margin-top:12px">
      <strong>Portfolio construction:</strong> Top 20 by composite score, signal-weighted position sizing (higher score = larger position), max 10% per position. Long-only. No options. No leverage. Rebalance on material signal changes, not calendar.
    </p>
    <p style="font-size:0.82em;color:#8b949e;margin-top:8px">
      Every data point is cryptographically signed and chains back to its SEC.gov source. Verify any claim at <a href="/api/signals">/api/signals</a>.
    </p>
  </div>

  <div style="margin-top:20px;text-align:center">
    <a href="/portfolio/create" style="background:#238636;color:#fff;padding:8px 20px;border-radius:6px;font-size:0.9em">Build Your Own Watchlist</a>
    &nbsp;\u00b7&nbsp;
    <a href="/coverage">Analyst Coverage</a>
    &nbsp;\u00b7&nbsp;
    <a href="/api/signals">Signal API</a>
  </div>

  ${DISCLAIMER_HTML}

  <footer>
    <strong>Origin Signal Index</strong> by <a href="https://rootz.global">Rootz Corp</a><br>
    Data with origin is more trustworthy than data without origin.<br>
    <a href="/.well-known/ai">AI Discovery</a> \u00b7 <a href="/coverage">Analyst</a> \u00b7 <a href="/pricing">IR for AI</a>
  </footer>
</body>
</html>`);
  });

  // ============================================================
  // GET /portfolio/create — Personal watchlist builder
  // ============================================================
  app.get('/portfolio/create', (req, res) => {
    logAccess(req, null, 0, 200);

    // Get top scored tickers for suggestions
    const latestScoreDate = db.prepare("SELECT MAX(score_date) as d FROM portfolio_scores").get()?.d;
    let suggestions = [];
    if (latestScoreDate) {
      suggestions = db.prepare(
        "SELECT ps.ticker, ps.total_score, ps.rank FROM portfolio_scores ps WHERE ps.score_date = ? ORDER BY ps.rank LIMIT 30"
      ).all(latestScoreDate);
    }

    // Get all tickers with quotes for autocomplete
    let allTickers = [];
    try {
      allTickers = db.prepare(
        "SELECT DISTINCT UPPER(ticker) as ticker FROM stock_quotes ORDER BY ticker"
      ).all().map(r => r.ticker);
    } catch {}

    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Create Watchlist \u2014 Origin Signal Index</title>
  <style>${PORTFOLIO_CSS}</style>
</head>
<body>
  <nav>
    <a href="/">Origin</a>
    <a href="/coverage">Analyst</a>
    <a href="/portfolio">Signal Index</a>
    <a href="/portfolio/create" style="color:#58a6ff;font-weight:600">Create Watchlist</a>
  </nav>

  <h1>Build Your Watchlist</h1>
  <p class="subtitle">Track companies with Origin's signal scoring. Get AI-generated observations when filing signals change, earnings drop, or AI query volume spikes.</p>

  ${DISCLAIMER_HTML}

  <div class="watchlist-form">
    <h3 style="margin-top:0;margin-bottom:16px">Create a Watchlist</h3>
    <form action="/api/engage/enroll" method="POST" id="watchlistForm">
      <label for="email">Email Address</label>
      <input type="email" id="email" name="email" placeholder="you@company.com" required>

      <label for="tickers">Tickers (comma-separated)</label>
      <input type="text" id="tickers" name="tickers" placeholder="NVDA, AAPL, AMD, TSLA" required>

      <label for="frequency">Digest Frequency</label>
      <select id="frequency" name="frequency">
        <option value="daily">Daily</option>
        <option value="weekly" selected>Weekly</option>
      </select>

      <button type="submit">Create Watchlist</button>
    </form>
    <p style="font-size:0.78em;color:#8b949e;margin-top:8px">
      Your watchlist monitors filing signals, AI query trends, and new earnings data.
      You'll receive a digest with scored observations \u2014 data, not advice.
    </p>
  </div>

  <script>
  document.getElementById('watchlistForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.textContent = 'Creating...';
    try {
      const resp = await fetch('/api/engage/enroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: document.getElementById('email').value,
          tickers: document.getElementById('tickers').value.split(',').map(t => t.trim().toUpperCase()).filter(Boolean),
          frequency: document.getElementById('frequency').value,
        }),
      });
      const data = await resp.json();
      if (resp.ok) {
        btn.textContent = 'Created!';
        btn.style.background = '#3fb950';
      } else {
        btn.textContent = data.error || 'Error';
        btn.style.background = '#f85149';
      }
    } catch {
      btn.textContent = 'Error \u2014 try again';
      btn.style.background = '#f85149';
    }
    setTimeout(() => { btn.textContent = 'Create Watchlist'; btn.style.background = '#238636'; }, 3000);
  });
  </script>

  ${suggestions.length > 0 ? `
  <h2>Top Signal Scores</h2>
  <p style="font-size:0.85em;color:#8b949e">Click a ticker to add it to your watchlist.</p>
  <div style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0">
    ${suggestions.slice(0, 20).map(s => `
      <a href="#" onclick="document.getElementById('tickers').value+=(document.getElementById('tickers').value?', ':'')+this.dataset.t;return false"
         data-t="${s.ticker}"
         style="background:#161b22;border:1px solid #30363d;border-radius:6px;padding:6px 12px;color:#58a6ff;font-weight:600;font-size:0.85em">
        ${s.ticker} <span style="color:#8b949e;font-weight:400">${s.total_score.toFixed(1)}</span>
      </a>
    `).join('')}
  </div>` : ''}

  <div class="methodology">
    <h3>What You'll Get</h3>
    <ul>
      <li><strong>Signal Alerts</strong> \u2014 New filing signals detected in 10-K/10-Q filings</li>
      <li><strong>AI Interest Spikes</strong> \u2014 When AI agents suddenly research a company more</li>
      <li><strong>Earnings Coverage</strong> \u2014 New transcript facts and speaker insights</li>
      <li><strong>Score Changes</strong> \u2014 When a company's composite score moves significantly</li>
    </ul>
    <p style="font-size:0.82em;color:#8b949e;margin-top:8px">
      Every alert links to verifiable source data. We report what we observe in public filings \u2014 nothing more.
    </p>
  </div>

  ${DISCLAIMER_HTML}

  <footer>
    <strong>Origin Signal Index</strong> by <a href="https://rootz.global">Rootz Corp</a><br>
    <a href="/portfolio">\u2190 Signal Index</a> \u00b7 <a href="/coverage">Analyst Coverage</a>
  </footer>
</body>
</html>`);
  });

  // ============================================================
  // GET /portfolio/api — JSON endpoint for portfolio data
  // ============================================================
  app.get('/api/portfolio', (req, res) => {
    logAccess(req, null, 0, 200);

    const positions = db.prepare(
      "SELECT * FROM portfolio_positions WHERE status = 'open' ORDER BY entry_signal_score DESC"
    ).all();

    const capital = parseFloat(db.prepare("SELECT value FROM portfolio_config WHERE key = 'initial_capital'").get()?.value || '100000');
    const inceptionDate = db.prepare("SELECT value FROM portfolio_config WHERE key = 'inception_date'").get()?.value || '2026-03-09';

    // Compute cash from capital minus entry cost
    let entryCost = 0;
    positions.forEach(p => { entryCost += p.shares * p.entry_price; });
    let totalValue = capital - entryCost;
    const holdings = positions.map(pos => {
      const q = db.prepare("SELECT close, quote_date FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1")
        .get(pos.ticker);
      const current = q?.close || pos.entry_price;
      const posValue = pos.shares * current;
      totalValue += posValue;
      return {
        ticker: pos.ticker,
        shares: pos.shares,
        entry_price: pos.entry_price,
        entry_date: pos.entry_date,
        current_price: current,
        quote_date: q?.quote_date,
        pnl: (current - pos.entry_price) * pos.shares,
        pnl_pct: (current - pos.entry_price) / pos.entry_price * 100,
        signal_score: pos.entry_signal_score,
      };
    });

    const snapshots = db.prepare(
      "SELECT snapshot_date, total_value, benchmark_value FROM portfolio_snapshots ORDER BY snapshot_date"
    ).all();

    res.json({
      index: 'Origin Signal Index',
      inception_date: inceptionDate,
      initial_capital: capital,
      current_value: totalValue,
      total_return_pct: (totalValue - capital) / capital * 100,
      positions: holdings.length,
      holdings,
      history: snapshots,
      disclaimer: 'Research demonstration only. Not investment advice. Past performance does not indicate future results.',
      source: 'origin.rootz.global',
    });
  });
}
