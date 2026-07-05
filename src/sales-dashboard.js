/**
 * Sales Dashboard — Internal CRM for Origin IR outreach
 * Password-protected. Pre-populated from Origin's company database.
 * "The scanner is the pitch. The dashboard is the process."
 */
import { createHash } from 'crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import nodemailer from 'nodemailer';
import db from './db.js';

// ============================================================
// Email Transport — Google Workspace SMTP Relay
// IP-allowlisted (141.148.25.214), no auth needed
// ============================================================
const smtpTransport = nodemailer.createTransport({
  host: 'smtp-relay.gmail.com',
  port: 587,
  secure: false,
  name: 'origin.rootz.global',
  tls: { rejectUnauthorized: true },
  // No auth — relay trusts the server IP via Google Workspace SMTP relay rule
});

async function sendSalesEmail({ from, fromName, to, subject, body, replyTo }) {
  const result = await smtpTransport.sendMail({
    from: `"${fromName || 'Eric Cox, Origin'}" <${from || 'eric@rootz.global'}>`,
    to,
    subject,
    text: body,
    replyTo: replyTo || from || 'eric@rootz.global',
    headers: {
      'X-Origin-Source': 'sales-dashboard',
    },
  });
  return result;
}

// ============================================================
// Database Schema — Sales Pipeline Tables
// ============================================================
db.exec(`
  CREATE TABLE IF NOT EXISTS sales_pipeline (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    company_name TEXT,
    -- Contact info
    contact_name TEXT,
    contact_email TEXT,
    contact_title TEXT,
    contact_phone TEXT,
    contact_linkedin TEXT,
    -- Pipeline state
    stage TEXT DEFAULT 'prospect',
    priority TEXT DEFAULT 'medium',
    assigned_to TEXT DEFAULT 'eric',
    tier TEXT,
    -- Tracking
    first_contact_date TEXT,
    last_contact_date TEXT,
    next_followup TEXT,
    scanner_viewed INTEGER DEFAULT 0,
    scanner_viewed_at TEXT,
    -- Outcome
    deal_value INTEGER,
    closed_at TEXT,
    lost_reason TEXT,
    -- Meta
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ticker)
  );

  CREATE TABLE IF NOT EXISTS sales_activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    activity_type TEXT NOT NULL,
    subject TEXT,
    body TEXT,
    created_by TEXT DEFAULT 'eric',
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sales_email_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_sales_pipeline_ticker ON sales_pipeline(ticker);
  CREATE INDEX IF NOT EXISTS idx_sales_pipeline_stage ON sales_pipeline(stage);
  CREATE INDEX IF NOT EXISTS idx_sales_activity_ticker ON sales_activity(ticker);
`);

// Seed email templates if empty
const templateCount = db.prepare('SELECT COUNT(*) as n FROM sales_email_templates').get().n;
if (templateCount === 0) {
  const seedTemplates = db.prepare('INSERT OR IGNORE INTO sales_email_templates (name, subject, body) VALUES (?, ?, ?)');
  seedTemplates.run('cold_outreach',
    '{queries} AI agents researched {company} through Origin',
    `Hi {contact_name},

{queries} AI agent queries about {company} have come through Origin — GPT, Claude, Gemini, and Grok, all researching {ticker} for investors.

Your current AI readiness grade is {grade}.

I built Origin to solve a problem I discovered while working with SEC data: most IR sites are built beautifully for humans, but AI agents have to work very hard to consume them — burning 130,000 tokens per company vs 2,000 with structured data.

I ran a scan for {ticker}: origin.rootz.global/ir/{ticker}

It shows what AI agents can access about {company} today — what's working, what's harder to reach, and what agents are asking about. Takes 30 seconds, no signup.

If you're curious what IR for AI means for {company}, I'd welcome 15 minutes to walk through it. We're taking the first 100 companies at founding pricing ($5-25K/year, locked for 2 years).

Best,
Steven Sprague
Founder, Rootz Corp
Former CEO, Wave Systems Corp (WAVX)
discover@rootz.global | origin.rootz.global`);

  seedTemplates.run('scanner_followup',
    'Re: Your {ticker} AI visibility scan',
    `Hi {contact_name},

I noticed someone from {company} checked the {ticker} AI visibility scan recently. Thanks for taking a look.

A few things that stood out:

What's working:
- {has_profile}
- {has_transcripts}

What could be stronger:
- {missing_items}

The gap between what's working and what's not is exactly what the IR for AI program addresses. We handle all of it — no changes to your site, no engineering work on your end.

Would 15 minutes this week work for a quick walkthrough?

Best,
Steven`);

  seedTemplates.run('linkedin_connect',
    '',
    `Hi {contact_name} — I lead Origin, an AI visibility platform for IR teams. {queries} AI agents researched {company} through our system. Built a free scan: origin.rootz.global/ir/{ticker}. Would love to connect and share what we're seeing.`);

  seedTemplates.run('meeting_followup',
    '{company} + Origin — next steps',
    `Hi {contact_name},

Great speaking with you. Quick recap:

- Your AI visibility scan: origin.rootz.global/ir/{ticker}
- {queries} AI queries across multiple agent types
- Filing signals detected in your latest 10-K

{tier} tier: {deal_value}/year (founding rate, locked 2 years)
90-day money-back guarantee.

To get started: origin.rootz.global/auth/signup?type=company
Or reply and we'll set everything up.

Best,
Steven`);
}

// ============================================================
// Pipeline Stages
// ============================================================
const STAGES = [
  { id: 'prospect', label: 'Prospect', color: '#6c757d', icon: '○' },
  { id: 'researching', label: 'Researching', color: '#17a2b8', icon: '◔' },
  { id: 'contacted', label: 'Contacted', color: '#007bff', icon: '◑' },
  { id: 'engaged', label: 'Engaged', color: '#fd7e14', icon: '◕' },
  { id: 'meeting', label: 'Meeting', color: '#6f42c1', icon: '●' },
  { id: 'proposal', label: 'Proposal', color: '#e83e8c', icon: '◆' },
  { id: 'signed', label: 'Signed', color: '#28a745', icon: '✓' },
  { id: 'paused', label: 'Paused', color: '#868e96', icon: '⏸' },
  { id: 'lost', label: 'Lost', color: '#dc3545', icon: '✗' },
];

// ============================================================
// Helpers — Enrich company data from Origin DB
// ============================================================
function enrichCompany(ticker) {
  const company = db.prepare('SELECT * FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  if (!company) return null;

  let queries = 0, agentBreakdown = [];
  try {
    queries = db.prepare('SELECT COUNT(*) as n FROM agent_access_log WHERE cik_requested = ?').get(company.cik)?.n || 0;
    agentBreakdown = db.prepare("SELECT agent_type, COUNT(*) as n FROM agent_access_log WHERE cik_requested = ? AND agent_type != 'browser' GROUP BY agent_type ORDER BY n DESC LIMIT 5").all(company.cik);
  } catch {}

  let details = null;
  try { details = db.prepare('SELECT * FROM ticker_details WHERE UPPER(ticker) = ?').get(ticker.toUpperCase()); } catch {}

  let transcriptCount = 0;
  try { transcriptCount = db.prepare('SELECT COUNT(*) as n FROM transcripts WHERE UPPER(ticker) = ?').get(ticker.toUpperCase())?.n || 0; } catch {}

  let factCount = 0;
  try { factCount = db.prepare('SELECT COUNT(*) as n FROM transcript_facts WHERE UPPER(ticker) = ?').get(ticker.toUpperCase())?.n || 0; } catch {}

  let irSite = null;
  try { irSite = db.prepare('SELECT * FROM ir_site_registry WHERE UPPER(ticker) = ?').get(ticker.toUpperCase()); } catch {}

  let quote = null;
  try { quote = db.prepare('SELECT * FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1').get(ticker.toUpperCase()); } catch {}

  const hasProfile = !!company.summary;
  const grade = (transcriptCount > 0 && hasProfile) ? 'A' : hasProfile ? 'B' : 'C';
  const mcap = details?.market_cap;
  const tier = mcap ? (mcap > 10e9 ? 'Enterprise $25K' : mcap > 2e9 ? 'Professional $10K' : 'Essential $5K') : 'TBD';

  // Get executives from transcript speakers (clean entries only)
  let executives = [];
  try {
    executives = db.prepare(`
      SELECT DISTINCT name, title, speaker_type FROM transcript_speakers
      WHERE UPPER(ticker) = ? AND LENGTH(title) < 100 AND LENGTH(name) < 60
        AND name NOT LIKE '%Control%' AND name NOT LIKE '%Covenant%' AND name NOT LIKE '%Corp.%'
        AND speaker_type IN ('executive', 'analyst')
      ORDER BY CASE speaker_type WHEN 'executive' THEN 0 ELSE 1 END, name
      LIMIT 20
    `).all(ticker.toUpperCase());
  } catch {}

  // Find IR-specific contacts from transcript speakers
  let irContacts = [];
  try {
    irContacts = db.prepare(`
      SELECT DISTINCT name, title FROM transcript_speakers
      WHERE UPPER(ticker) = ? AND speaker_type = 'executive'
        AND LENGTH(title) < 100 AND LENGTH(name) < 60
        AND (LOWER(title) LIKE '%investor relation%' OR LOWER(title) LIKE '% ir %' OR LOWER(title) LIKE '% ir,%')
      ORDER BY id DESC LIMIT 3
    `).all(ticker.toUpperCase());
  } catch {}

  // Get pipeline record for IR contact fields
  let pipelineData = null;
  try {
    pipelineData = db.prepare('SELECT * FROM sales_pipeline WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  } catch {}

  // Build social media links from homepage
  const homepage = details?.homepage_url || '';
  let socials = {};
  if (homepage) {
    try {
      const domain = new URL(homepage).hostname.replace('www.', '');
      const slug = domain.replace(/\.(com|net|org|io|global)$/, '');
      socials = { twitter: `https://x.com/${slug}`, linkedin: `https://linkedin.com/company/${slug}` };
    } catch {}
  }

  return {
    ticker: ticker.toUpperCase(), cik: company.cik, name: company.name, exchange: company.exchange,
    summary: company.summary, queries, agentBreakdown, grade, tier,
    mcap: mcap ? (mcap / 1e9).toFixed(1) + 'B' : '-',
    employees: details?.total_employees || '-',
    homepage: details?.homepage_url || '-',
    transcripts: transcriptCount, facts: factCount,
    irDifficulty: irSite?.difficulty || 'unknown',
    irUrl: irSite?.ir_landing_url || '-',
    quote, details, executives, irContacts, socials, pipelineData,
  };
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ============================================================
// Styles — Dark professional CRM theme
// ============================================================
const SALES_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, system-ui, 'Segoe UI', sans-serif; background: #0f1117; color: #e1e4e8; display: flex; min-height: 100vh; }

  /* Sidebar */
  .sidebar { width: 220px; background: #161b22; border-right: 1px solid #30363d; padding: 20px 0; flex-shrink: 0; position: fixed; height: 100vh; overflow-y: auto; }
  .sidebar .logo { padding: 0 20px 20px; font-size: 1.1em; font-weight: 700; color: #58a6ff; border-bottom: 1px solid #30363d; margin-bottom: 10px; }
  .sidebar .logo span { color: #8b949e; font-weight: 400; font-size: 0.8em; display: block; }
  .sidebar a { display: block; padding: 8px 20px; color: #c9d1d9; text-decoration: none; font-size: 0.9em; border-left: 3px solid transparent; }
  .sidebar a:hover, .sidebar a.active { background: #1c2128; color: #58a6ff; border-left-color: #58a6ff; }
  .sidebar .divider { border-top: 1px solid #30363d; margin: 10px 0; }

  /* Main content */
  .main { margin-left: 220px; flex: 1; padding: 24px 32px; min-height: 100vh; }
  h1 { font-size: 1.6em; margin-bottom: 4px; color: #f0f6fc; }
  h2 { font-size: 1.2em; margin: 24px 0 12px; color: #c9d1d9; border-bottom: 1px solid #30363d; padding-bottom: 6px; }
  .subtitle { color: #8b949e; margin-bottom: 20px; font-size: 0.9em; }

  /* Stats row */
  .stats { display: flex; gap: 16px; margin: 16px 0 24px; flex-wrap: wrap; }
  .stat { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 16px 20px; min-width: 140px; flex: 1; }
  .stat .num { font-size: 1.8em; font-weight: 700; color: #58a6ff; }
  .stat .label { font-size: 0.8em; color: #8b949e; margin-top: 2px; }

  /* Table */
  table { width: 100%; border-collapse: collapse; margin: 12px 0; }
  th { text-align: left; padding: 10px 12px; font-size: 0.78em; text-transform: uppercase; letter-spacing: 0.5px; color: #8b949e; border-bottom: 2px solid #30363d; background: #161b22; position: sticky; top: 0; }
  td { padding: 10px 12px; border-bottom: 1px solid #21262d; font-size: 0.88em; }
  tr:hover td { background: #1c2128; }
  a { color: #58a6ff; text-decoration: none; }
  a:hover { text-decoration: underline; }

  /* Stage badge */
  .stage { display: inline-block; padding: 3px 10px; border-radius: 12px; font-size: 0.78em; font-weight: 600; }
  .stage-prospect { background: #6c757d22; color: #8b949e; border: 1px solid #6c757d; }
  .stage-researching { background: #17a2b822; color: #56d4ef; border: 1px solid #17a2b8; }
  .stage-contacted { background: #007bff22; color: #58a6ff; border: 1px solid #007bff; }
  .stage-engaged { background: #fd7e1422; color: #f0883e; border: 1px solid #fd7e14; }
  .stage-meeting { background: #6f42c122; color: #bc8cff; border: 1px solid #6f42c1; }
  .stage-proposal { background: #e83e8c22; color: #f778ba; border: 1px solid #e83e8c; }
  .stage-signed { background: #28a74522; color: #56d364; border: 1px solid #28a745; }
  .stage-paused { background: #868e9622; color: #8b949e; border: 1px solid #868e96; }
  .stage-lost { background: #dc354522; color: #f85149; border: 1px solid #dc3545; }

  /* Grade badge */
  .grade { display: inline-block; width: 28px; height: 28px; line-height: 28px; text-align: center; border-radius: 50%; font-weight: 700; font-size: 0.85em; }
  .grade-A { background: #28a74533; color: #56d364; }
  .grade-B { background: #fd7e1433; color: #f0883e; }
  .grade-C { background: #dc354533; color: #f85149; }
  .grade-F { background: #6c757d33; color: #8b949e; }

  /* Priority */
  .priority-high { color: #f85149; }
  .priority-medium { color: #f0883e; }
  .priority-low { color: #8b949e; }

  /* Cards */
  .card { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 20px; margin: 12px 0; }
  .card h3 { font-size: 1em; color: #f0f6fc; margin-bottom: 10px; }

  /* Forms */
  input, select, textarea { background: #0d1117; border: 1px solid #30363d; color: #c9d1d9; padding: 8px 12px; border-radius: 6px; font-size: 0.9em; font-family: inherit; }
  input:focus, select:focus, textarea:focus { outline: none; border-color: #58a6ff; box-shadow: 0 0 0 3px #58a6ff22; }
  textarea { width: 100%; min-height: 80px; resize: vertical; }
  label { display: block; font-size: 0.82em; color: #8b949e; margin: 10px 0 4px; text-transform: uppercase; letter-spacing: 0.5px; }

  /* Buttons */
  .btn { display: inline-block; padding: 8px 16px; border-radius: 6px; font-size: 0.88em; font-weight: 600; cursor: pointer; border: none; text-decoration: none; }
  .btn-primary { background: #238636; color: #fff; }
  .btn-primary:hover { background: #2ea043; }
  .btn-blue { background: #1f6feb; color: #fff; }
  .btn-blue:hover { background: #388bfd; }
  .btn-outline { background: transparent; border: 1px solid #30363d; color: #c9d1d9; }
  .btn-outline:hover { border-color: #58a6ff; color: #58a6ff; }
  .btn-danger { background: #da3633; color: #fff; }
  .btn-sm { padding: 4px 10px; font-size: 0.8em; }

  /* Activity feed */
  .activity { border-left: 2px solid #30363d; margin-left: 12px; padding-left: 16px; }
  .activity-item { margin: 12px 0; position: relative; }
  .activity-item::before { content: ''; position: absolute; left: -21px; top: 6px; width: 10px; height: 10px; border-radius: 50%; background: #30363d; }
  .activity-item.type-email::before { background: #58a6ff; }
  .activity-item.type-note::before { background: #f0883e; }
  .activity-item.type-stage::before { background: #bc8cff; }
  .activity-item.type-call::before { background: #56d364; }
  .activity-time { font-size: 0.75em; color: #6e7681; }
  .activity-text { font-size: 0.88em; margin-top: 2px; }

  /* Kanban */
  .kanban { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 12px; }
  .kanban-col { min-width: 240px; max-width: 280px; background: #161b22; border: 1px solid #30363d; border-radius: 8px; flex-shrink: 0; }
  .kanban-header { padding: 10px 14px; font-weight: 600; font-size: 0.85em; border-bottom: 1px solid #30363d; display: flex; justify-content: space-between; }
  .kanban-count { background: #30363d; padding: 1px 8px; border-radius: 10px; font-size: 0.8em; }
  .kanban-card { margin: 8px; padding: 10px; background: #0d1117; border: 1px solid #21262d; border-radius: 6px; font-size: 0.85em; }
  .kanban-card:hover { border-color: #58a6ff; }
  .kanban-card .ticker { font-weight: 700; color: #58a6ff; }
  .kanban-card .company { color: #8b949e; font-size: 0.85em; }
  .kanban-card .queries { color: #56d364; font-size: 0.8em; margin-top: 4px; }

  /* Responsive */
  @media (max-width: 900px) {
    .sidebar { display: none; }
    .main { margin-left: 0; padding: 16px; }
  }

  /* Flash messages */
  .flash { padding: 10px 16px; border-radius: 6px; margin-bottom: 16px; font-size: 0.9em; }
  .flash-success { background: #28a74522; border: 1px solid #28a745; color: #56d364; }
  .flash-error { background: #dc354522; border: 1px solid #dc3545; color: #f85149; }

  /* Email preview */
  .email-preview { background: #0d1117; border: 1px solid #30363d; border-radius: 6px; padding: 16px; margin: 10px 0; font-family: monospace; font-size: 0.85em; white-space: pre-wrap; line-height: 1.5; }
`;

// ============================================================
// Sidebar HTML
// ============================================================
function sidebar(activePage) {
  const items = [
    { href: '/sales', label: 'Dashboard', id: 'dashboard' },
    { href: '/sales/pipeline', label: 'Pipeline', id: 'pipeline' },
    { href: '/sales/targets', label: 'Target List', id: 'targets' },
    { href: '/sales/activity', label: 'Activity Feed', id: 'activity' },
    { href: '/sales/templates', label: 'Email Templates', id: 'templates' },
  ];
  return `
    <div class="sidebar">
      <div class="logo">Origin Sales<span>Internal CRM</span></div>
      ${items.map(i => `<a href="${i.href}" class="${activePage === i.id ? 'active' : ''}">${i.label}</a>`).join('\n')}
      <div class="divider"></div>
      <a href="/sales/seed">Seed Pipeline</a>
      <a href="/sales/export">Export CSV</a>
      <div class="divider"></div>
      <a href="/ir">Public Scanner</a>
      <a href="/pricing">Pricing Page</a>
      <a href="/" style="color:#8b949e">Back to Origin</a>
    </div>`;
}

function page(title, activePage, content) {
  return `<!DOCTYPE html><html lang="en"><head>
    <meta charset="utf-8"><title>${escapeHtml(title)} — Origin Sales</title>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex,nofollow">
    <style>${SALES_CSS}</style>
  </head><body>${sidebar(activePage)}<div class="main">${content}</div></body></html>`;
}

// ============================================================
// Auth Middleware — Simple password gate
// ============================================================
const SALES_PASSWORD = process.env.SALES_PASSWORD || 'origin2026';

function salesAuth(req, res, next) {
  // Check cookie first
  if (req.cookies?.sales_auth === createHash('sha256').update(SALES_PASSWORD).digest('hex')) {
    return next();
  }
  // Check if login form submitted
  if (req.method === 'POST' && req.body?.sales_password) {
    if (req.body.sales_password === SALES_PASSWORD) {
      res.cookie('sales_auth', createHash('sha256').update(SALES_PASSWORD).digest('hex'), {
        httpOnly: true, maxAge: 30 * 24 * 60 * 60 * 1000, sameSite: 'lax'
      });
      return res.redirect(req.originalUrl);
    }
  }
  // Show login form
  res.type('html').send(`<!DOCTYPE html><html><head>
    <title>Origin Sales — Login</title>
    <style>${SALES_CSS} body { justify-content: center; align-items: center; }
    .login { background: #161b22; border: 1px solid #30363d; border-radius: 12px; padding: 40px; max-width: 360px; text-align: center; }
    .login h1 { font-size: 1.3em; margin-bottom: 8px; }
    .login input { width: 100%; margin: 12px 0; }
    .login .btn { width: 100%; margin-top: 8px; }
    </style></head>
    <body><div class="login">
      <h1>Origin Sales</h1>
      <p class="subtitle">Internal CRM Dashboard</p>
      <form method="POST">
        <input type="password" name="sales_password" placeholder="Password" autofocus>
        <button type="submit" class="btn btn-primary">Sign In</button>
      </form>
    </div></body></html>`);
}

// ============================================================
// Mount all sales routes
// ============================================================
export default function mountSalesDashboard(app) {
  // Parse form data for all /sales routes
  app.use('/sales', express.urlencoded({ extended: false }));
  app.use('/sales', cookieParser());
  app.use('/sales', salesAuth);

  // ============================================================
  // Dashboard — Overview
  // ============================================================
  app.get('/sales', (req, res) => {
    const pipeline = db.prepare('SELECT stage, COUNT(*) as n FROM sales_pipeline GROUP BY stage').all();
    const stageMap = {};
    pipeline.forEach(p => stageMap[p.stage] = p.n);
    const total = pipeline.reduce((s, p) => s + p.n, 0);

    const todayFollowups = db.prepare("SELECT * FROM sales_pipeline WHERE next_followup <= date('now') AND stage NOT IN ('signed','lost','paused') ORDER BY next_followup").all();
    const recentActivity = db.prepare('SELECT * FROM sales_activity ORDER BY created_at DESC LIMIT 15').all();

    // Platform stats
    const totalQueries = db.prepare('SELECT COUNT(*) as n FROM agent_access_log').get().n;
    const companies = db.prepare('SELECT COUNT(*) as n FROM companies').get().n;

    res.type('html').send(page('Dashboard', 'dashboard', `
      <h1>Sales Dashboard</h1>
      <p class="subtitle">Origin IR for AI — Outreach Pipeline</p>

      <div class="stats">
        <div class="stat"><div class="num">${total}</div><div class="label">In Pipeline</div></div>
        <div class="stat"><div class="num">${stageMap.contacted || 0}</div><div class="label">Contacted</div></div>
        <div class="stat"><div class="num">${stageMap.engaged || 0}</div><div class="label">Engaged</div></div>
        <div class="stat"><div class="num">${stageMap.meeting || 0}</div><div class="label">Meetings</div></div>
        <div class="stat"><div class="num">${stageMap.signed || 0}</div><div class="label">Signed</div></div>
        <div class="stat"><div class="num">${totalQueries.toLocaleString()}</div><div class="label">Total AI Queries</div></div>
      </div>

      ${todayFollowups.length > 0 ? `
      <h2>Today's Follow-ups</h2>
      <table>
        <tr><th>Company</th><th>Stage</th><th>Follow-up</th><th>Contact</th><th></th></tr>
        ${todayFollowups.map(p => `<tr>
          <td><a href="/sales/company/${p.ticker}">${escapeHtml(p.ticker)} — ${escapeHtml(p.company_name)}</a></td>
          <td><span class="stage stage-${p.stage}">${p.stage}</span></td>
          <td>${p.next_followup || '-'}</td>
          <td>${escapeHtml(p.contact_name || '-')}</td>
          <td><a href="/sales/company/${p.ticker}" class="btn btn-sm btn-outline">View</a></td>
        </tr>`).join('')}
      </table>` : '<div class="card"><h3>No follow-ups due today</h3></div>'}

      <h2>Recent Activity</h2>
      <div class="activity">
        ${recentActivity.map(a => `
          <div class="activity-item type-${a.activity_type}">
            <div class="activity-time">${a.created_at} · ${escapeHtml(a.created_by)}</div>
            <div class="activity-text"><strong>${escapeHtml(a.ticker)}</strong> — ${escapeHtml(a.activity_type)}: ${escapeHtml(a.subject || a.body?.substring(0, 100) || '')}</div>
          </div>`).join('')}
        ${recentActivity.length === 0 ? '<p style="color:#8b949e;font-size:0.9em">No activity yet. Start by seeding the pipeline.</p>' : ''}
      </div>
    `));
  });

  // ============================================================
  // Pipeline — Kanban + List View
  // ============================================================
  app.get('/sales/pipeline', (req, res) => {
    const view = req.query.view || 'list';
    const stageFilter = req.query.stage || '';
    const tierFilter = req.query.tier || '';

    let query = 'SELECT * FROM sales_pipeline WHERE 1=1';
    const params = [];
    if (stageFilter) { query += ' AND stage = ?'; params.push(stageFilter); }
    if (tierFilter) { query += ' AND tier LIKE ?'; params.push(`%${tierFilter}%`); }
    query += " ORDER BY CASE stage WHEN 'meeting' THEN 1 WHEN 'engaged' THEN 2 WHEN 'proposal' THEN 3 WHEN 'contacted' THEN 4 WHEN 'researching' THEN 5 WHEN 'prospect' THEN 6 WHEN 'signed' THEN 7 WHEN 'paused' THEN 8 WHEN 'lost' THEN 9 END, priority DESC";

    const rows = db.prepare(query).all(...params);

    // Enrich with live query counts
    rows.forEach(r => {
      try {
        const company = db.prepare('SELECT cik FROM companies WHERE UPPER(ticker) = ?').get(r.ticker);
        if (company) {
          r.live_queries = db.prepare('SELECT COUNT(*) as n FROM agent_access_log WHERE cik_requested = ?').get(company.cik)?.n || 0;
        }
      } catch { r.live_queries = 0; }
    });

    if (view === 'kanban') {
      const byStage = {};
      STAGES.forEach(s => byStage[s.id] = []);
      rows.forEach(r => { if (byStage[r.stage]) byStage[r.stage].push(r); });

      res.type('html').send(page('Pipeline', 'pipeline', `
        <h1>Pipeline</h1>
        <p class="subtitle">
          <a href="/sales/pipeline?view=list" class="btn btn-sm ${view === 'list' ? 'btn-blue' : 'btn-outline'}">List</a>
          <a href="/sales/pipeline?view=kanban" class="btn btn-sm ${view === 'kanban' ? 'btn-blue' : 'btn-outline'}">Kanban</a>
        </p>
        <div class="kanban">
          ${STAGES.filter(s => !['paused','lost'].includes(s.id) || byStage[s.id].length > 0).map(s => `
            <div class="kanban-col">
              <div class="kanban-header" style="color:${s.color}">${s.label} <span class="kanban-count">${byStage[s.id].length}</span></div>
              ${byStage[s.id].map(r => `
                <a href="/sales/company/${r.ticker}" class="kanban-card" style="display:block;color:inherit;text-decoration:none">
                  <div class="ticker">${r.ticker}</div>
                  <div class="company">${escapeHtml(r.company_name?.substring(0, 30))}</div>
                  <div class="queries">${r.live_queries || 0} queries · ${r.tier || 'TBD'}</div>
                </a>`).join('')}
            </div>`).join('')}
        </div>
      `));
      return;
    }

    // List view
    res.type('html').send(page('Pipeline', 'pipeline', `
      <h1>Pipeline <span style="color:#8b949e;font-size:0.6em">${rows.length} companies</span></h1>
      <p class="subtitle">
        <a href="/sales/pipeline?view=list" class="btn btn-sm ${view === 'list' ? 'btn-blue' : 'btn-outline'}">List</a>
        <a href="/sales/pipeline?view=kanban" class="btn btn-sm ${view === 'kanban' ? 'btn-blue' : 'btn-outline'}">Kanban</a>
        &nbsp;&nbsp; Filter:
        ${STAGES.map(s => `<a href="/sales/pipeline?stage=${s.id}" class="btn btn-sm ${stageFilter === s.id ? 'btn-blue' : 'btn-outline'}">${s.label}</a>`).join(' ')}
        <a href="/sales/pipeline" class="btn btn-sm btn-outline">All</a>
      </p>
      <table>
        <tr><th>Ticker</th><th>Company</th><th>Queries</th><th>Grade</th><th>Tier</th><th>Stage</th><th>Contact</th><th>Next Follow-up</th><th></th></tr>
        ${rows.map(r => `<tr>
          <td><a href="/sales/company/${r.ticker}" style="font-weight:700">${r.ticker}</a></td>
          <td>${escapeHtml(r.company_name?.substring(0, 35))}</td>
          <td style="color:#56d364;font-weight:600">${r.live_queries || 0}</td>
          <td><span class="grade grade-${r.grade || 'F'}">${r.grade || '?'}</span></td>
          <td style="font-size:0.82em">${r.tier || 'TBD'}</td>
          <td><span class="stage stage-${r.stage}">${r.stage}</span></td>
          <td style="font-size:0.82em">${escapeHtml(r.contact_name || '-')}</td>
          <td style="font-size:0.82em">${r.next_followup || '-'}</td>
          <td><a href="/sales/company/${r.ticker}" class="btn btn-sm btn-outline">Open</a></td>
        </tr>`).join('')}
      </table>
    `));
  });

  // ============================================================
  // Company Detail — The CRM heart
  // ============================================================
  app.get('/sales/company/:ticker', (req, res) => {
    const ticker = req.params.ticker.toUpperCase();
    const data = enrichCompany(ticker);
    if (!data) return res.status(404).type('html').send(page('Not Found', '', '<h1>Company not found</h1>'));

    // Get or create pipeline entry
    let pipeline = db.prepare('SELECT * FROM sales_pipeline WHERE UPPER(ticker) = ?').get(ticker);
    const activities = db.prepare('SELECT * FROM sales_activity WHERE UPPER(ticker) = ? ORDER BY created_at DESC LIMIT 25').all(ticker);
    const templates = db.prepare('SELECT * FROM sales_email_templates').all();

    const flash = req.query.flash;

    res.type('html').send(page(`${ticker} — ${data.name}`, '', `
      ${flash ? `<div class="flash flash-success">${escapeHtml(flash)}</div>` : ''}

      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:16px">
        <div>
          <h1>${escapeHtml(data.name)}</h1>
          <p class="subtitle">${ticker} · ${data.exchange || ''} · Market Cap: ${data.mcap} · ${data.employees} employees
            ${pipeline ? ` · <span class="stage stage-${pipeline.stage}">${pipeline.stage}</span>` : ''}
          </p>
        </div>
        <div>
          <a href="/ir/${ticker}" target="_blank" class="btn btn-blue btn-sm">Public Scanner</a>
          <a href="/sales/pipeline" class="btn btn-outline btn-sm">Back to Pipeline</a>
        </div>
      </div>

      <div style="display:flex;gap:20px;flex-wrap:wrap">
        <!-- Left column: Company data -->
        <div style="flex:2;min-width:400px">

          <div class="stats">
            <div class="stat"><div class="num">${data.queries}</div><div class="label">AI Queries</div></div>
            <div class="stat"><div class="num"><span class="grade grade-${data.grade}">${data.grade}</span></div><div class="label">AI Grade</div></div>
            <div class="stat"><div class="num">${data.transcripts}</div><div class="label">Transcripts</div></div>
            <div class="stat"><div class="num">${data.facts}</div><div class="label">Facts</div></div>
          </div>

          ${data.agentBreakdown.length > 0 ? `
          <div class="card">
            <h3>AI Agent Breakdown</h3>
            <table>
              <tr><th>Agent</th><th>Queries</th><th>%</th></tr>
              ${data.agentBreakdown.map(a => `<tr><td>${escapeHtml(a.agent_type)}</td><td>${a.n}</td><td>${data.queries > 0 ? Math.round(a.n / data.queries * 100) : 0}%</td></tr>`).join('')}
            </table>
          </div>` : ''}

          <div class="card">
            <h3>Company Intel</h3>
            <table>
              <tr><td style="color:#8b949e">Tier</td><td><strong>${data.tier}</strong></td></tr>
              <tr><td style="color:#8b949e">IR Difficulty</td><td>${data.irDifficulty}</td></tr>
              <tr><td style="color:#8b949e">Homepage</td><td><a href="${data.homepage}" target="_blank">${data.homepage}</a></td></tr>
              <tr><td style="color:#8b949e">IR Site</td><td>${data.irUrl !== '-' ? `<a href="${data.irUrl}" target="_blank">${data.irUrl}</a>` : 'Not tracked'}</td></tr>
              <tr><td style="color:#8b949e">Has Profile</td><td>${data.summary ? 'Yes' : 'No'}</td></tr>
              ${data.quote ? `<tr><td style="color:#8b949e">Last Quote</td><td>$${data.quote.close} (${data.quote.quote_date})</td></tr>` : ''}
              ${pipeline?.sec_phone ? `<tr><td style="color:#8b949e">SEC Phone</td><td>${escapeHtml(pipeline.sec_phone)}</td></tr>` : ''}
              ${pipeline?.company_address ? `<tr><td style="color:#8b949e">Address</td><td>${escapeHtml(pipeline.company_address)}, ${escapeHtml(pipeline.company_city || '')} ${escapeHtml(pipeline.company_state || '')} ${escapeHtml(pipeline.company_zip || '')}</td></tr>` : ''}
            </table>
          </div>

          ${data.irContacts.length > 0 || pipeline?.ir_head_name || pipeline?.ir_email ? `
          <div class="card">
            <h3>IR Contacts</h3>
            <table>
              ${pipeline?.ir_head_name ? `<tr><td style="color:#8b949e">IR Head</td><td><strong>${escapeHtml(pipeline.ir_head_name)}</strong>${pipeline?.ir_head_title ? ' — ' + escapeHtml(pipeline.ir_head_title) : ''}</td></tr>` : ''}
              ${pipeline?.ir_email ? `<tr><td style="color:#8b949e">IR Email</td><td><a href="mailto:${escapeHtml(pipeline.ir_email)}">${escapeHtml(pipeline.ir_email)}</a></td></tr>` : ''}
              ${pipeline?.ir_phone ? `<tr><td style="color:#8b949e">IR Phone</td><td>${escapeHtml(pipeline.ir_phone)}</td></tr>` : ''}
              ${pipeline?.ir_website ? `<tr><td style="color:#8b949e">IR Website</td><td><a href="${escapeHtml(pipeline.ir_website)}" target="_blank">${escapeHtml(pipeline.ir_website)}</a></td></tr>` : ''}
              ${pipeline?.ir_head_linkedin ? `<tr><td style="color:#8b949e">LinkedIn Search</td><td><a href="${escapeHtml(pipeline.ir_head_linkedin)}" target="_blank">Find IR Contact</a></td></tr>` : ''}
              ${data.irContacts.map(c => `<tr><td style="color:#8b949e">From Transcripts</td><td>${escapeHtml(c.name)} — ${escapeHtml(c.title)}</td></tr>`).join('')}
            </table>
          </div>` : ''}

          ${data.socials.twitter || data.socials.linkedin || pipeline?.ir_social_twitter ? `
          <div class="card">
            <h3>Social & Web</h3>
            <table>
              ${pipeline?.ir_social_linkedin_co || data.socials.linkedin ? `<tr><td style="color:#8b949e">Company LinkedIn</td><td><a href="${escapeHtml(pipeline?.ir_social_linkedin_co || data.socials.linkedin)}" target="_blank">${escapeHtml(pipeline?.ir_social_linkedin_co || data.socials.linkedin)}</a></td></tr>` : ''}
              ${pipeline?.ir_social_twitter || data.socials.twitter ? `<tr><td style="color:#8b949e">X / Twitter</td><td><a href="${escapeHtml(pipeline?.ir_social_twitter || data.socials.twitter)}" target="_blank">${escapeHtml(pipeline?.ir_social_twitter || data.socials.twitter)}</a></td></tr>` : ''}
              <tr><td style="color:#8b949e">IR Scanner</td><td><a href="/ir/${ticker}" target="_blank">origin.rootz.global/ir/${ticker}</a></td></tr>
            </table>
          </div>` : ''}

          ${data.executives.length > 0 ? `
          <div class="card">
            <h3>Management (from Earnings Calls)</h3>
            <table>
              <tr><th>Name</th><th>Title</th><th>Type</th></tr>
              ${data.executives.filter(e => e.speaker_type === 'executive').slice(0, 12).map(e => `<tr>
                <td><a href="https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(e.name + ' ' + data.name)}" target="_blank">${escapeHtml(e.name)}</a></td>
                <td style="font-size:0.82em">${escapeHtml(e.title?.substring(0, 70))}</td>
                <td style="font-size:0.78em;color:#8b949e">${e.speaker_type}</td>
              </tr>`).join('')}
            </table>
            ${data.executives.filter(e => e.speaker_type === 'analyst').length > 0 ? `
            <details style="margin-top:8px"><summary style="cursor:pointer;color:#8b949e;font-size:0.85em">Covering Analysts (${data.executives.filter(e => e.speaker_type === 'analyst').length})</summary>
            <table style="margin-top:6px">
              ${data.executives.filter(e => e.speaker_type === 'analyst').slice(0, 8).map(e => `<tr>
                <td>${escapeHtml(e.name)}</td>
                <td style="font-size:0.82em;color:#8b949e">${escapeHtml(e.title?.substring(0, 70))}</td>
              </tr>`).join('')}
            </table></details>` : ''}
          </div>` : ''}

          <!-- Email Composer -->
          <div class="card">
            <h3>Send Email</h3>
            <form method="POST" action="/sales/company/${ticker}/email">
              <label>From</label>
              <select name="sender" style="width:100%">
                <option value="eric" ${(req.query.sender || 'eric') === 'eric' ? 'selected' : ''}>Eric Cox — eric@rootz.global</option>
                <option value="discover" ${req.query.sender === 'discover' ? 'selected' : ''}>Origin — discover@rootz.global</option>
                <option value="steven" ${req.query.sender === 'steven' ? 'selected' : ''}>Steven Sprague — steven@rootz.global</option>
              </select>
              <label>Template</label>
              <select name="template_id" onchange="this.form.action='/sales/company/${ticker}/email?preview=1'; this.form.method='GET'; this.form.submit();">
                <option value="">— select template —</option>
                ${templates.map(t => `<option value="${t.id}" ${req.query.template_id == t.id ? 'selected' : ''}>${escapeHtml(t.name)}</option>`).join('')}
              </select>
              <label>To</label>
              <input type="email" name="to" value="${escapeHtml(pipeline?.contact_email || pipeline?.ir_email || '')}" placeholder="ir@company.com" style="width:100%">
              <label>Subject</label>
              <input type="text" name="subject" value="${escapeHtml(req.query.subject || '')}" style="width:100%">
              <label>Body</label>
              <textarea name="body" rows="12">${escapeHtml(req.query.body || '')}</textarea>
              <div style="margin-top:10px">
                <button type="submit" class="btn btn-primary">Send Email</button>
                <button type="submit" name="preview" value="1" class="btn btn-outline">Preview</button>
              </div>
            </form>
          </div>

        </div>

        <!-- Right column: Pipeline management -->
        <div style="flex:1;min-width:280px">

          <div class="card">
            <h3>Pipeline Status</h3>
            <form method="POST" action="/sales/company/${ticker}/update">
              <label>Stage</label>
              <select name="stage" style="width:100%">
                ${STAGES.map(s => `<option value="${s.id}" ${pipeline?.stage === s.id ? 'selected' : ''}>${s.icon} ${s.label}</option>`).join('')}
              </select>
              <label>Priority</label>
              <select name="priority" style="width:100%">
                <option value="high" ${pipeline?.priority === 'high' ? 'selected' : ''}>High</option>
                <option value="medium" ${pipeline?.priority === 'medium' ? 'selected' : ''}>Medium</option>
                <option value="low" ${pipeline?.priority === 'low' ? 'selected' : ''}>Low</option>
              </select>
              <label>Next Follow-up</label>
              <input type="date" name="next_followup" value="${pipeline?.next_followup || ''}" style="width:100%">
              <div style="margin-top:10px"><button type="submit" class="btn btn-primary btn-sm">Update</button></div>
            </form>
          </div>

          <div class="card">
            <h3>Contact</h3>
            <form method="POST" action="/sales/company/${ticker}/contact">
              <label>Name</label>
              <input type="text" name="contact_name" value="${escapeHtml(pipeline?.contact_name || '')}" style="width:100%">
              <label>Email</label>
              <input type="email" name="contact_email" value="${escapeHtml(pipeline?.contact_email || '')}" style="width:100%">
              <label>Title</label>
              <input type="text" name="contact_title" value="${escapeHtml(pipeline?.contact_title || '')}" style="width:100%">
              <label>Phone</label>
              <input type="text" name="contact_phone" value="${escapeHtml(pipeline?.contact_phone || '')}" style="width:100%">
              <label>LinkedIn</label>
              <input type="text" name="contact_linkedin" value="${escapeHtml(pipeline?.contact_linkedin || '')}" style="width:100%">
              <div style="margin-top:10px"><button type="submit" class="btn btn-primary btn-sm">Save Contact</button></div>
            </form>
          </div>

          <div class="card">
            <h3>Add Note</h3>
            <form method="POST" action="/sales/company/${ticker}/note">
              <textarea name="body" placeholder="Meeting notes, observations, next steps..." rows="4"></textarea>
              <div style="margin-top:8px"><button type="submit" class="btn btn-primary btn-sm">Add Note</button></div>
            </form>
          </div>

          <div class="card">
            <h3>Activity Log</h3>
            <div class="activity">
              ${activities.map(a => `
                <div class="activity-item type-${a.activity_type}">
                  <div class="activity-time">${a.created_at}</div>
                  <div class="activity-text"><strong>${a.activity_type}</strong>: ${escapeHtml(a.subject || a.body?.substring(0, 200) || '')}</div>
                </div>`).join('')}
              ${activities.length === 0 ? '<p style="color:#8b949e;font-size:0.85em">No activity yet</p>' : ''}
            </div>
          </div>

        </div>
      </div>
    `));
  });

  // ============================================================
  // Actions — Update pipeline, add notes, send emails
  // ============================================================

  // Ensure pipeline entry exists
  function ensurePipeline(ticker) {
    const existing = db.prepare('SELECT id FROM sales_pipeline WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
    if (existing) return;
    const data = enrichCompany(ticker);
    if (!data) return;
    db.prepare(`INSERT INTO sales_pipeline (ticker, cik, company_name, tier, stage, priority)
      VALUES (?, ?, ?, ?, 'prospect', 'medium')`).run(data.ticker, data.cik, data.name, data.tier);
  }

  app.post('/sales/company/:ticker/update', (req, res) => {
    const ticker = req.params.ticker.toUpperCase();
    ensurePipeline(ticker);
    const { stage, priority, next_followup } = req.body;
    db.prepare(`UPDATE sales_pipeline SET stage = ?, priority = ?, next_followup = ?, updated_at = datetime('now') WHERE UPPER(ticker) = ?`)
      .run(stage, priority, next_followup || null, ticker);
    db.prepare('INSERT INTO sales_activity (ticker, activity_type, subject, created_by) VALUES (?, ?, ?, ?)')
      .run(ticker, 'stage', `Stage → ${stage}, Priority → ${priority}`, 'eric');
    res.redirect(`/sales/company/${ticker}?flash=Pipeline updated`);
  });

  app.post('/sales/company/:ticker/contact', (req, res) => {
    const ticker = req.params.ticker.toUpperCase();
    ensurePipeline(ticker);
    const { contact_name, contact_email, contact_title, contact_phone, contact_linkedin } = req.body;
    db.prepare(`UPDATE sales_pipeline SET contact_name = ?, contact_email = ?, contact_title = ?, contact_phone = ?, contact_linkedin = ?, updated_at = datetime('now') WHERE UPPER(ticker) = ?`)
      .run(contact_name, contact_email, contact_title, contact_phone, contact_linkedin, ticker);
    res.redirect(`/sales/company/${ticker}?flash=Contact saved`);
  });

  app.post('/sales/company/:ticker/note', (req, res) => {
    const ticker = req.params.ticker.toUpperCase();
    ensurePipeline(ticker);
    db.prepare('INSERT INTO sales_activity (ticker, activity_type, body, created_by) VALUES (?, ?, ?, ?)').run(ticker, 'note', req.body.body, 'eric');
    res.redirect(`/sales/company/${ticker}?flash=Note added`);
  });

  app.post('/sales/company/:ticker/email', async (req, res) => {
    const ticker = req.params.ticker.toUpperCase();
    ensurePipeline(ticker);
    const { to, subject, body, preview, sender } = req.body;

    // If preview requested, just redirect back with the content
    if (preview) {
      return res.redirect(`/sales/company/${ticker}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}&sender=${sender || 'eric'}`);
    }

    if (!to || !subject || !body) {
      return res.redirect(`/sales/company/${ticker}?flash=Missing to, subject, or body`);
    }

    // Resolve sender identity
    const SENDERS = {
      eric:     { from: 'eric@rootz.global',     fromName: 'Eric Cox, Origin' },
      discover: { from: 'discover@rootz.global',  fromName: 'Origin' },
      steven:   { from: 'steven@rootz.global',    fromName: 'Steven Sprague, Origin' },
    };
    const senderInfo = SENDERS[sender] || SENDERS.eric;

    // Actually send the email via Google Workspace SMTP relay
    try {
      const result = await sendSalesEmail({
        from: senderInfo.from,
        fromName: senderInfo.fromName,
        to,
        subject,
        body,
        replyTo: senderInfo.from,
      });

      // Log the email as activity
      db.prepare('INSERT INTO sales_activity (ticker, activity_type, subject, body, created_by) VALUES (?, ?, ?, ?, ?)')
        .run(ticker, 'email', subject, `From: ${senderInfo.from}\nTo: ${to}\nMessage-ID: ${result.messageId}\n\n${body}`, sender || 'eric');
      db.prepare(`UPDATE sales_pipeline SET last_contact_date = date('now'), updated_at = datetime('now') WHERE UPPER(ticker) = ?`).run(ticker);

      // Auto-advance stage if still prospect
      const pipeline = db.prepare('SELECT stage FROM sales_pipeline WHERE UPPER(ticker) = ?').get(ticker);
      if (pipeline?.stage === 'prospect') {
        db.prepare("UPDATE sales_pipeline SET stage = 'contacted' WHERE UPPER(ticker) = ?").run(ticker);
        db.prepare('INSERT INTO sales_activity (ticker, activity_type, subject, created_by) VALUES (?, ?, ?, ?)')
          .run(ticker, 'stage', 'Auto-advanced: prospect → contacted (first email sent)', 'system');
      }

      res.redirect(`/sales/company/${ticker}?flash=Email sent to ${to}`);
    } catch (err) {
      console.error('[sales] Email send error:', err.message);
      // Still log the attempt
      db.prepare('INSERT INTO sales_activity (ticker, activity_type, subject, body, created_by) VALUES (?, ?, ?, ?, ?)')
        .run(ticker, 'email_failed', subject, `To: ${to}\nError: ${err.message}\n\n${body}`, 'system');
      res.redirect(`/sales/company/${ticker}?flash=Send failed: ${err.message}`);
    }
  });

  // ============================================================
  // Targets — Auto-generated from query data
  // ============================================================
  app.get('/sales/targets', (req, res) => {
    const tierFilter = req.query.tier || '';
    const difficultyFilter = req.query.difficulty || '';

    const targets = db.prepare(`
      SELECT c.ticker, c.name, c.exchange, c.cik, COUNT(a.id) as queries,
        COUNT(DISTINCT a.agent_type) as agent_types
      FROM agent_access_log a
      JOIN companies c ON c.cik = a.cik_requested
      WHERE a.cik_requested IS NOT NULL
      GROUP BY a.cik_requested
      HAVING queries >= 20
      ORDER BY queries DESC
      LIMIT 100
    `).all();

    // Enrich
    targets.forEach(t => {
      let det = null; try { det = db.prepare('SELECT market_cap, total_employees FROM ticker_details WHERE UPPER(ticker) = ?').get(t.ticker); } catch {}
      let ir = null; try { ir = db.prepare('SELECT difficulty FROM ir_site_registry WHERE UPPER(ticker) = ?').get(t.ticker); } catch {}
      let tc = 0; try { tc = db.prepare('SELECT COUNT(*) as n FROM transcripts WHERE UPPER(ticker) = ?').get(t.ticker)?.n || 0; } catch {}
      let hasProfile = !!db.prepare('SELECT summary FROM companies WHERE UPPER(ticker) = ?').get(t.ticker)?.summary;
      t.mcap = det?.market_cap;
      t.mcapLabel = t.mcap ? '$' + (t.mcap / 1e9).toFixed(1) + 'B' : '-';
      t.employees = det?.total_employees || '-';
      t.grade = (tc > 0 && hasProfile) ? 'A' : hasProfile ? 'B' : 'C';
      t.transcripts = tc;
      t.difficulty = ir?.difficulty || 'unknown';
      t.tier = t.mcap ? (t.mcap > 10e9 ? 'Enterprise' : t.mcap > 2e9 ? 'Professional' : 'Essential') : 'TBD';
      t.inPipeline = !!db.prepare('SELECT id FROM sales_pipeline WHERE UPPER(ticker) = ?').get(t.ticker);
    });

    // Apply filters
    let filtered = targets;
    if (tierFilter) filtered = filtered.filter(t => t.tier === tierFilter);
    if (difficultyFilter) filtered = filtered.filter(t => t.difficulty === difficultyFilter);

    res.type('html').send(page('Targets', 'targets', `
      <h1>Target Companies <span style="color:#8b949e;font-size:0.6em">${filtered.length} companies with 20+ AI queries</span></h1>
      <p class="subtitle">
        Tier: ${['Enterprise','Professional','Essential','TBD'].map(t => `<a href="/sales/targets?tier=${t}&difficulty=${difficultyFilter}" class="btn btn-sm ${tierFilter === t ? 'btn-blue' : 'btn-outline'}">${t}</a>`).join(' ')}
        <a href="/sales/targets?difficulty=${difficultyFilter}" class="btn btn-sm ${!tierFilter ? 'btn-blue' : 'btn-outline'}">All</a>
        &nbsp;&nbsp; Difficulty: ${['easy','moderate','hard','impossible'].map(d => `<a href="/sales/targets?difficulty=${d}&tier=${tierFilter}" class="btn btn-sm ${difficultyFilter === d ? 'btn-blue' : 'btn-outline'}">${d}</a>`).join(' ')}
        <a href="/sales/targets?tier=${tierFilter}" class="btn btn-sm ${!difficultyFilter ? 'btn-blue' : 'btn-outline'}">All</a>
      </p>
      <table>
        <tr><th>Ticker</th><th>Company</th><th>Queries</th><th>Grade</th><th>Tier</th><th>Transcripts</th><th>IR Difficulty</th><th>Pipeline</th><th></th></tr>
        ${filtered.map(t => `<tr>
          <td><a href="/sales/company/${t.ticker}" style="font-weight:700">${t.ticker}</a></td>
          <td>${escapeHtml(t.name?.substring(0, 35))}</td>
          <td style="color:#56d364;font-weight:600">${t.queries}</td>
          <td><span class="grade grade-${t.grade}">${t.grade}</span></td>
          <td style="font-size:0.82em">${t.tier}</td>
          <td>${t.transcripts}</td>
          <td style="font-size:0.82em">${t.difficulty}</td>
          <td>${t.inPipeline ? '<span style="color:#56d364">In pipeline</span>' : ''}</td>
          <td>
            ${!t.inPipeline ? `<form method="POST" action="/sales/targets/add" style="display:inline"><input type="hidden" name="ticker" value="${t.ticker}"><button type="submit" class="btn btn-sm btn-primary">Add</button></form>` : ''}
            <a href="/ir/${t.ticker}" target="_blank" class="btn btn-sm btn-outline">Scan</a>
          </td>
        </tr>`).join('')}
      </table>
    `));
  });

  // Add target to pipeline
  app.post('/sales/targets/add', (req, res) => {
    const ticker = req.body.ticker?.toUpperCase();
    if (ticker) ensurePipeline(ticker);
    res.redirect('/sales/targets?flash=Added ' + ticker);
  });

  // ============================================================
  // Activity Feed
  // ============================================================
  app.get('/sales/activity', (req, res) => {
    const activities = db.prepare('SELECT * FROM sales_activity ORDER BY created_at DESC LIMIT 100').all();
    res.type('html').send(page('Activity', 'activity', `
      <h1>Activity Feed</h1>
      <p class="subtitle">All sales activity across pipeline</p>
      <div class="activity">
        ${activities.map(a => `
          <div class="activity-item type-${a.activity_type}">
            <div class="activity-time">${a.created_at} · ${escapeHtml(a.created_by)}</div>
            <div class="activity-text">
              <a href="/sales/company/${a.ticker}" style="font-weight:700">${escapeHtml(a.ticker)}</a> —
              <strong>${a.activity_type}</strong>${a.subject ? ': ' + escapeHtml(a.subject) : ''}
              ${a.body ? '<div style="color:#8b949e;margin-top:4px;font-size:0.9em">' + escapeHtml(a.body.substring(0, 200)) + '</div>' : ''}
            </div>
          </div>`).join('')}
        ${activities.length === 0 ? '<p style="color:#8b949e">No activity yet.</p>' : ''}
      </div>
    `));
  });

  // ============================================================
  // Email Templates
  // ============================================================
  app.get('/sales/templates', (req, res) => {
    const templates = db.prepare('SELECT * FROM sales_email_templates').all();
    res.type('html').send(page('Templates', 'templates', `
      <h1>Email Templates</h1>
      <p class="subtitle">Merge fields: {ticker}, {company}, {contact_name}, {queries}, {grade}, {tier}, {deal_value}, {has_profile}, {has_transcripts}, {missing_items}</p>
      ${templates.map(t => `
        <div class="card">
          <h3>${escapeHtml(t.name)}</h3>
          <p style="color:#8b949e;font-size:0.85em">Subject: ${escapeHtml(t.subject)}</p>
          <div class="email-preview">${escapeHtml(t.body)}</div>
        </div>`).join('')}
    `));
  });

  // ============================================================
  // Seed Pipeline — Populate from top queried companies
  // ============================================================
  app.get('/sales/seed', (req, res) => {
    const existing = db.prepare('SELECT COUNT(*) as n FROM sales_pipeline').get().n;

    res.type('html').send(page('Seed Pipeline', '', `
      <h1>Seed Pipeline</h1>
      <p class="subtitle">${existing} companies currently in pipeline</p>
      <div class="card">
        <h3>Add Top Queried Companies</h3>
        <p>This will add the top 40 most-queried companies to the pipeline as prospects, with a mix of tiers and IR difficulties.</p>
        <form method="POST" action="/sales/seed">
          <label>How many companies?</label>
          <select name="count" style="width:200px">
            <option value="20">Top 20</option>
            <option value="40" selected>Top 40</option>
            <option value="60">Top 60</option>
          </select>
          <div style="margin-top:12px"><button type="submit" class="btn btn-primary">Seed Pipeline</button></div>
        </form>
      </div>
    `));
  });

  app.post('/sales/seed', (req, res) => {
    const count = parseInt(req.body.count) || 40;
    const targets = db.prepare(`
      SELECT c.ticker, c.name, c.cik, COUNT(a.id) as queries
      FROM agent_access_log a
      JOIN companies c ON c.cik = a.cik_requested
      WHERE a.cik_requested IS NOT NULL AND c.ticker != 'WAVX'
      GROUP BY a.cik_requested
      ORDER BY queries DESC
      LIMIT ?
    `).all(count);

    let added = 0;
    const insert = db.prepare(`INSERT OR IGNORE INTO sales_pipeline (ticker, cik, company_name, tier, stage, priority) VALUES (?, ?, ?, ?, 'prospect', ?)`);

    targets.forEach(t => {
      let det = null; try { det = db.prepare('SELECT market_cap FROM ticker_details WHERE UPPER(ticker) = ?').get(t.ticker); } catch {}
      const mcap = det?.market_cap;
      const tier = mcap ? (mcap > 10e9 ? 'Enterprise $25K' : mcap > 2e9 ? 'Professional $10K' : 'Essential $5K') : 'TBD';
      const priority = t.queries > 100 ? 'high' : t.queries > 50 ? 'medium' : 'low';
      const result = insert.run(t.ticker, t.cik, t.name, tier, priority);
      if (result.changes > 0) added++;
    });

    res.redirect(`/sales?flash=Added ${added} companies to pipeline`);
  });

  // ============================================================
  // Export CSV
  // ============================================================
  app.get('/sales/export', (req, res) => {
    const rows = db.prepare('SELECT * FROM sales_pipeline ORDER BY stage, ticker').all();
    let csv = 'Ticker,Company,Stage,Priority,Tier,Contact Name,Contact Email,Contact Title,Next Followup,Last Contact\n';
    rows.forEach(r => {
      csv += `${r.ticker},"${(r.company_name || '').replace(/"/g, '""')}",${r.stage},${r.priority},${r.tier || ''},"${(r.contact_name || '').replace(/"/g, '""')}",${r.contact_email || ''},${r.contact_title || ''},${r.next_followup || ''},${r.last_contact_date || ''}\n`;
    });
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=origin-sales-pipeline.csv');
    res.send(csv);
  });

  // ============================================================
  // Email preview with template merge
  // ============================================================
  app.get('/sales/company/:ticker/email', (req, res) => {
    const ticker = req.params.ticker.toUpperCase();
    if (!req.query.template_id) return res.redirect(`/sales/company/${ticker}`);

    const template = db.prepare('SELECT * FROM sales_email_templates WHERE id = ?').get(req.query.template_id);
    if (!template) return res.redirect(`/sales/company/${ticker}`);

    const data = enrichCompany(ticker);
    const pipeline = db.prepare('SELECT * FROM sales_pipeline WHERE UPPER(ticker) = ?').get(ticker);

    // Merge fields
    const merge = (text) => text
      .replace(/\{ticker\}/g, ticker)
      .replace(/\{company\}/g, data?.name || ticker)
      .replace(/\{contact_name\}/g, pipeline?.contact_name || '[Name]')
      .replace(/\{queries\}/g, String(data?.queries || 0))
      .replace(/\{grade\}/g, data?.grade || '?')
      .replace(/\{tier\}/g, data?.tier || 'TBD')
      .replace(/\{deal_value\}/g, pipeline?.deal_value ? `$${pipeline.deal_value.toLocaleString()}` : data?.tier || '$5-25K')
      .replace(/\{has_profile\}/g, data?.summary ? `AI profile active (${data.facts} facts extracted)` : 'AI profile pending extraction')
      .replace(/\{has_transcripts\}/g, data?.transcripts > 0 ? `${data.transcripts} earnings transcripts captured` : 'No transcripts captured yet')
      .replace(/\{missing_items\}/g, [
        !data?.summary ? 'No structured AI profile yet' : null,
        data?.transcripts === 0 ? 'No earnings transcripts captured' : null,
        'No .well-known/ai discovery file detected',
        'No DNS/DKIM domain verification',
      ].filter(Boolean).join('\n- '));

    const subject = merge(template.subject);
    const body = merge(template.body);

    res.redirect(`/sales/company/${ticker}?template_id=${req.query.template_id}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
  });
}
