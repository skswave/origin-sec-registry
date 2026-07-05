/**
 * IR Outreach Email Sender
 *
 * Usage:
 *   node --env-file=.env send-outreach.mjs                    # Send to top 15 companies
 *   node --env-file=.env send-outreach.mjs --limit 5          # Send to top 5
 *   node --env-file=.env send-outreach.mjs --tickers NVDA,AMD # Specific tickers
 *   node --env-file=.env send-outreach.mjs --dry-run          # Preview without sending
 *
 * Sends one email per company to the IR contact (or generic ir@company domain).
 * Logs to ir_outreach_emails, sales_pipeline, and sales_activity.
 * Respects unsubscribes. Spaces sends 3 seconds apart.
 */
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const __dir = dirname(fileURLToPath(import.meta.url));

// Parse args
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const limitIdx = args.indexOf('--limit');
const sendLimit = limitIdx >= 0 ? parseInt(args[limitIdx + 1]) || 15 : 15;
const tickerIdx = args.indexOf('--tickers');
const specificTickers = tickerIdx >= 0 ? args[tickerIdx + 1].split(',').map(t => t.trim().toUpperCase()) : null;

let emailSvc = null;
try {
  emailSvc = await import('file://' + join(__dir, 'src/lib/email-service.mjs'));
  console.log('Email service loaded');
} catch (e) {
  console.error('Email service load failed:', e.message);
  process.exit(1);
}

let db = null;
try {
  db = (await import(join(__dir, 'src/db.js'))).default;
} catch (e) {
  console.error('DB not available:', e.message);
  process.exit(1);
}

const BASE = 'http://localhost:3400';
const REPLY_TO = 'discover@rootz.global';

// Get target companies — either specific tickers or top N by query volume
let targets;
if (specificTickers) {
  targets = specificTickers.map(t => {
    const c = db.prepare('SELECT ticker, name, cik FROM companies WHERE UPPER(ticker) = ?').get(t);
    return c || { ticker: t, name: t, cik: null };
  });
} else {
  targets = db.prepare(`
    SELECT c.ticker, c.name, c.cik, COUNT(*) as queries
    FROM agent_access_log a
    JOIN companies c ON a.cik_requested = c.cik
    WHERE c.ticker IS NOT NULL
    GROUP BY c.cik ORDER BY queries DESC
    LIMIT ?
  `).all(sendLimit);
}

console.log(dryRun ? '\n=== DRY RUN ===' : '\n=== SENDING ===');
console.log('Targets:', targets.length, 'companies\n');

let sent = 0, skipped = 0, failed = 0;

for (const target of targets) {
  const ticker = target.ticker;

  // Check if already sent today
  const alreadySent = db.prepare(
    "SELECT id FROM ir_outreach_emails WHERE ticker = ? AND sent_at > datetime('now', '-7 days')"
  ).get(ticker);
  if (alreadySent) {
    console.log(ticker + ': SKIP (already sent this week)');
    skipped++;
    continue;
  }

  // Check unsubscribe
  // We don't have the actual IR email yet — use a placeholder check
  // Real check happens in the /api/ir/outreach endpoint

  // Generate the outreach email
  const res = await fetch(BASE + '/api/ir/outreach/' + ticker);
  if (!res.ok) {
    console.log(ticker + ': SKIP (no data, status ' + res.status + ')');
    skipped++;
    continue;
  }
  const data = await res.json();
  if (data.error) {
    console.log(ticker + ': SKIP (' + data.error + ')');
    skipped++;
    continue;
  }

  // Find IR contact from sales_pipeline, ir_onboarding, or ticker_details
  let contactEmail = null;
  let contactName = null;
  const pipeline = db.prepare('SELECT contact_email, contact_name FROM sales_pipeline WHERE ticker = ?').get(ticker);
  if (pipeline?.contact_email) {
    contactEmail = pipeline.contact_email;
    contactName = pipeline.contact_name;
  }
  // For now, if no contact, use discover@rootz.global as test (skip in production)
  if (!contactEmail) {
    console.log(ticker + ': SKIP (no IR contact email in pipeline)');
    skipped++;
    continue;
  }

  console.log(ticker + ' -> ' + (contactName || '') + ' <' + contactEmail + '>');
  console.log('  Rank #' + data.rank + '  queries=' + data.total_queries + '  EID=' + data.email_id);

  if (dryRun) {
    console.log('  [DRY RUN] Would send: ' + data.subjects[0]);
    continue;
  }

  // Send
  try {
    await emailSvc.sendEmail({
      to: contactEmail,
      subject: data.subjects[0],
      html: data.email_html,
      text: data.email_plain,
      replyTo: REPLY_TO,
    });
    sent++;
    console.log('  SENT OK');

    // Log to ir_outreach_emails
    try {
      db.prepare(`
        INSERT OR IGNORE INTO ir_outreach_emails
        (id, ticker, company_name, to_email, subject, rank, total_queries, live_queries, crawler_queries, subject_variant)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(data.email_id, ticker, data.company, contactEmail, data.subjects[0],
             data.rank, data.total_queries, data.live_queries, data.total_queries - data.live_queries);
    } catch {}

    // Upsert sales_pipeline
    try {
      db.prepare(`
        INSERT INTO sales_pipeline (ticker, cik, company_name, contact_email, contact_name, stage, first_contact_date, last_contact_date)
        VALUES (?, ?, ?, ?, ?, 'outreach_sent', datetime('now'), datetime('now'))
        ON CONFLICT(ticker) DO UPDATE SET
          last_contact_date = datetime('now'),
          stage = CASE WHEN stage = 'prospect' THEN 'outreach_sent' ELSE stage END,
          updated_at = datetime('now')
      `).run(ticker, target.cik, data.company, contactEmail, contactName);
    } catch {}

    // Log sales_activity
    try {
      db.prepare(`
        INSERT INTO sales_activity (ticker, activity_type, subject, body, created_by)
        VALUES (?, 'email_sent', ?, ?, 'system')
      `).run(ticker, data.subjects[0], 'Outreach email ' + data.email_id + ' sent to ' + contactEmail + '. Rank #' + data.rank + ', ' + data.total_queries + ' queries.');
    } catch {}

  } catch (e) {
    console.error('  FAILED:', e.message);
    failed++;
  }

  // Pace: 3 seconds between sends
  await new Promise(r => setTimeout(r, 3000));
}

console.log('\n=== DONE ===');
console.log('Sent:', sent, ' Skipped:', skipped, ' Failed:', failed);
console.log('Check CRM: https://origin.rootz.global/sales');
