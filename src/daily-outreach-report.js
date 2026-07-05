/**
 * Daily Outreach Report — Sends a status email to the team every morning.
 *
 * Reports:
 * - Emails sent yesterday and all-time
 * - Open/click rates
 * - Any replies received
 * - Bounces or unsubscribes
 * - Contact scraper progress
 * - Next batch preview
 * - Deliverability health (bounce rate, unsubscribe rate)
 *
 * Usage:
 *   node --env-file=.env src/daily-outreach-report.js           # Send report now
 *   node --env-file=.env src/daily-outreach-report.js --dry-run # Preview without sending
 *
 * Cron: Run daily at 8 AM ET (12:00 UTC)
 *   pm2 start src/daily-outreach-report.js --name outreach-report --cron "0 12 * * *" --no-autorestart
 */

import db from './db.js';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const dryRun = process.argv.includes('--dry-run');

// Load email service
let emailSvc = null;
try {
  emailSvc = await import('file://' + join(__dir, 'lib', 'email-service.mjs'));
} catch (e) {
  console.error('Email service not available:', e.message);
  process.exit(1);
}

// Gmail API for inbox check
async function getAccessToken() {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GMAIL_CLIENT_ID,
      client_secret: process.env.GMAIL_CLIENT_SECRET,
      refresh_token: process.env.GMAIL_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json();
  return data.access_token;
}

async function checkInbox() {
  try {
    const token = await getAccessToken();
    if (!token) return [];

    const listRes = await fetch(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=20&q=in:inbox+newer_than:2d',
      { headers: { Authorization: 'Bearer ' + token } }
    );
    const listData = await listRes.json();
    if (!listData.messages) return [];

    const replies = [];
    for (const msg of listData.messages) {
      const r = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=full&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers: { Authorization: 'Bearer ' + token } }
      );
      const d = await r.json();
      const hdrs = {};
      (d.payload?.headers || []).forEach(h => { hdrs[h.name.toLowerCase()] = h.value; });
      // Only include inbound (not our own sent)
      if (d.labelIds && d.labelIds.includes('INBOX')) {
        // Extract body snippet
        let body = d.snippet || '';
        const parts = d.payload?.parts || [d.payload];
        for (const p of parts) {
          if (p.mimeType === 'text/plain' && p.body?.data) {
            body = Buffer.from(p.body.data, 'base64url').toString('utf8').substring(0, 500);
            break;
          }
        }

        const from = hdrs.from || '?';
        const subject = hdrs.subject || '?';
        const date = hdrs.date || '?';
        const msgId = msg.id;

        replies.push({ from, subject, date, body, msgId });

        // --- Auto-log to CRM ---
        // Extract sender email
        const emailMatch = from.match(/[\w.+-]+@[\w.-]+\.\w+/);
        const senderEmail = emailMatch ? emailMatch[0].toLowerCase() : null;

        if (senderEmail) {
          // Check if this is a reply to one of our outreach emails
          const outreach = db.prepare(
            "SELECT ticker, id FROM ir_outreach_emails WHERE LOWER(to_email) = ? ORDER BY sent_at DESC LIMIT 1"
          ).get(senderEmail);

          // Check if this is a bounce/block
          const isBounce = from.includes('mailer-daemon') || from.includes('postmaster');
          const isAutoReply = subject.toLowerCase().includes('automatic reply') ||
                              subject.toLowerCase().includes('auto-reply') ||
                              subject.toLowerCase().includes('out of office');

          // Don't re-log if we already logged this message
          const alreadyLogged = db.prepare(
            "SELECT id FROM sales_activity WHERE body LIKE ? LIMIT 1"
          ).get('%gmail_msg:' + msgId + '%');

          if (!alreadyLogged) {
            if (isBounce) {
              // Parse which email bounced from body
              const bouncedTo = body.match(/to\s+([\w.+-]+@[\w.-]+\.\w+)/i);
              const bouncedEmail = bouncedTo ? bouncedTo[1].toLowerCase() : null;
              const bounceOutreach = bouncedEmail
                ? db.prepare("SELECT ticker FROM ir_outreach_emails WHERE LOWER(to_email) = ? LIMIT 1").get(bouncedEmail)
                : null;
              if (bounceOutreach) {
                // Determine block type
                const isBlock = body.includes('Local Policy') || body.includes('550 5.7');
                const blockType = isBlock ? 'corporate_policy' : body.includes('550 5.1') ? 'invalid_address' : 'bounce';
                const reason = body.match(/\d{3}\s+\d\.\d\.\d\s+[^\n]{0,100}/)?.[0] || 'Unknown bounce';

                db.prepare("UPDATE sales_pipeline SET delivery_status = ?, block_reason = ?, block_type = ? WHERE ticker = ?")
                  .run(isBlock ? 'blocked' : 'bounced', reason, blockType, bounceOutreach.ticker);
                db.prepare("INSERT INTO sales_activity (ticker, activity_type, subject, body, created_by) VALUES (?, ?, ?, ?, 'system')")
                  .run(bounceOutreach.ticker, isBlock ? 'block_analysis' : 'bounce',
                    (isBlock ? 'Blocked' : 'Bounced') + ': ' + bouncedEmail,
                    reason + ' | gmail_msg:' + msgId);
              }
            } else if (outreach) {
              // Real reply or auto-reply — log to CRM
              const actType = isAutoReply ? 'auto_reply' : 'reply_received';
              db.prepare("INSERT INTO sales_activity (ticker, activity_type, subject, body, created_by) VALUES (?, ?, ?, ?, 'system')")
                .run(outreach.ticker, actType,
                  (isAutoReply ? 'Auto-reply' : 'Reply') + ' from ' + from,
                  body.substring(0, 500) + ' | gmail_msg:' + msgId);

              // Update pipeline
              if (!isAutoReply) {
                db.prepare("UPDATE ir_outreach_emails SET replied = 1 WHERE id = ?").run(outreach.id);
                db.prepare("UPDATE sales_pipeline SET stage = 'replied', updated_at = datetime('now') WHERE ticker = ?")
                  .run(outreach.ticker);
              }
            }
          }
        }
      }
    }
    return replies;
  } catch (e) {
    return [{ from: 'ERROR', subject: e.message, date: '' }];
  }
}

// Gather stats
const today = new Date().toISOString().split('T')[0];

// All-time stats
const allTime = db.prepare(`
  SELECT
    COUNT(*) as sent,
    SUM(open_count > 0) as opened,
    SUM(click_count > 0) as clicked,
    SUM(replied) as replied,
    SUM(unsubscribed) as unsubscribed
  FROM ir_outreach_emails
`).get();

// Yesterday stats
const yesterday = db.prepare(`
  SELECT
    COUNT(*) as sent,
    SUM(open_count > 0) as opened,
    SUM(click_count > 0) as clicked,
    SUM(replied) as replied,
    SUM(unsubscribed) as unsubscribed
  FROM ir_outreach_emails
  WHERE sent_at > datetime('now', '-1 day')
`).get();

// Last 24h emails detail
const recentEmails = db.prepare(`
  SELECT id, ticker, company_name, to_email, subject, open_count, click_count, sent_at
  FROM ir_outreach_emails
  WHERE sent_at > datetime('now', '-1 day')
  ORDER BY sent_at DESC
`).all();

// Recent clicks detail
const recentClicks = db.prepare(`
  SELECT c.email_id, c.link_key, c.clicked_at, e.ticker, e.to_email
  FROM ir_outreach_clicks c
  JOIN ir_outreach_emails e ON c.email_id = e.id
  WHERE c.clicked_at > datetime('now', '-1 day') AND c.link_key != 'pixel'
  ORDER BY c.clicked_at DESC LIMIT 20
`).all();

// Recent opens (pixel fires)
const recentOpens = db.prepare(`
  SELECT e.ticker, e.to_email, e.opened_at, e.open_count
  FROM ir_outreach_emails e
  WHERE e.opened_at IS NOT NULL AND e.opened_at > datetime('now', '-1 day')
  ORDER BY e.opened_at DESC
`).all();

// Unsubscribes
const unsubscribes = db.prepare(`
  SELECT email, ticker, created_at FROM ir_outreach_unsubscribes
  WHERE created_at > datetime('now', '-1 day')
`).all();

// Contact scraper progress
let scraperStats = { total: 0, scraped: 0, found: 0 };
try {
  scraperStats.total = db.prepare('SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_domain IS NOT NULL').get().n;
  scraperStats.scraped = db.prepare("SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_contact_scraped_at IS NOT NULL").get().n;
  scraperStats.found = db.prepare("SELECT COUNT(*) as n FROM ir_site_registry WHERE ir_contact_email IS NOT NULL").get().n;
} catch {}

// Pipeline stats
const pipelineStats = db.prepare(`
  SELECT stage, COUNT(*) as n FROM sales_pipeline GROUP BY stage ORDER BY n DESC
`).all();

// Next batch preview (what would send tomorrow)
const nextBatch = db.prepare(`
  SELECT p.ticker, p.contact_email, p.contact_name,
    (SELECT COUNT(*) FROM agent_access_log WHERE cik_requested = p.cik) as queries
  FROM sales_pipeline p
  WHERE p.contact_email IS NOT NULL
    AND p.ticker NOT IN (SELECT ticker FROM ir_outreach_emails WHERE sent_at > datetime('now', '-7 days'))
    AND p.contact_email NOT IN (SELECT email FROM ir_outreach_unsubscribes)
  ORDER BY queries DESC
  LIMIT 15
`).all();

// Deliverability health
const totalSent = allTime.sent || 0;
const openRate = totalSent > 0 ? (100 * (allTime.opened || 0) / totalSent).toFixed(1) : '0.0';
const clickRate = totalSent > 0 ? (100 * (allTime.clicked || 0) / totalSent).toFixed(1) : '0.0';
const unsubRate = totalSent > 0 ? (100 * (allTime.unsubscribed || 0) / totalSent).toFixed(1) : '0.0';

// Check inbox for replies
const inboxReplies = await checkInbox();

// Build report
const report = `Origin IR Outreach — Daily Report
${today}
${'='.repeat(50)}

HEADLINE
  Sent all-time: ${totalSent}
  Open rate:     ${openRate}% (${allTime.opened || 0}/${totalSent})
  Click rate:    ${clickRate}% (${allTime.clicked || 0}/${totalSent})
  Replies:       ${allTime.replied || 0}
  Unsubscribes:  ${allTime.unsubscribed || 0} (${unsubRate}%)

LAST 24 HOURS
  Sent:          ${yesterday.sent || 0}
  Opened:        ${yesterday.opened || 0}
  Clicked:       ${yesterday.clicked || 0}
  Unsubscribed:  ${yesterday.unsubscribed || 0}

${recentEmails.length > 0 ? `EMAILS SENT (last 24h)
${recentEmails.map(e => `  ${e.ticker.padEnd(6)} ${e.to_email.padEnd(40)} opens:${e.open_count} clicks:${e.click_count}`).join('\n')}
` : 'No emails sent in last 24h.\n'}
${recentOpens.length > 0 ? `OPENS (last 24h)
${recentOpens.map(o => `  ${o.ticker.padEnd(6)} ${o.to_email.padEnd(40)} ${o.opened_at} (${o.open_count}x)`).join('\n')}
` : ''}
${recentClicks.length > 0 ? `CLICKS (last 24h)
${recentClicks.map(c => `  ${c.ticker.padEnd(6)} ${c.to_email.padEnd(40)} ${c.link_key}`).join('\n')}
` : ''}
${unsubscribes.length > 0 ? `UNSUBSCRIBES (last 24h)
${unsubscribes.map(u => `  ${u.email} (${u.ticker || 'all'}) — ${u.created_at}`).join('\n')}
` : ''}
INBOX (last 48h)
${inboxReplies.length > 0 ? inboxReplies.map(r => `  From: ${r.from}\n  Subject: ${r.subject}\n  Date: ${r.date}\n`).join('\n') : '  No inbound messages.\n'}

CONTACT SCRAPER
  IR sites:      ${scraperStats.total}
  Scraped:       ${scraperStats.scraped}
  Found:         ${scraperStats.found} (${scraperStats.total > 0 ? (100 * scraperStats.found / scraperStats.total).toFixed(1) : 0}%)
  Remaining:     ${scraperStats.total - scraperStats.scraped}

PIPELINE
${pipelineStats.map(s => `  ${s.stage.padEnd(20)} ${s.n}`).join('\n')}

NEXT BATCH (up to 15)
${nextBatch.length > 0 ? nextBatch.map((b, i) => `  ${(i + 1 + '.').padEnd(4)} ${b.ticker.padEnd(6)} ${(b.contact_email || '').padEnd(40)} ${b.queries} queries`).join('\n') : '  No targets available — need more contacts scraped.'}

HEALTH CHECK
  ${openRate >= 25 ? '✓' : '⚠'} Open rate: ${openRate}% ${openRate < 15 ? '— DANGER: change subject lines' : openRate < 25 ? '— watch closely' : '— healthy'}
  ${unsubRate <= 1 ? '✓' : '⚠'} Unsub rate: ${unsubRate}% ${unsubRate > 2 ? '— DANGER: reduce frequency' : unsubRate > 1 ? '— elevated' : '— healthy'}
  ${(allTime.clicked || 0) > 0 ? '✓' : '—'} Engagement: ${allTime.clicked || 0} link clicks ${(allTime.clicked || 0) === 0 && totalSent > 10 ? '— consider improving CTA' : ''}

---
CRM: https://origin.rootz.global/sales
Metrics API: https://origin.rootz.global/api/ir/outreach-metrics
Rankings: https://origin.rootz.global/ir/rankings
`;

console.log(report);

// Send report email
const REPORT_TO = ['steven@sprague.com', 'eric@rootz.global', 'michael@sprague.com', 'sticks112@yahoo.com'];

if (!dryRun) {
  for (const to of REPORT_TO) {
    try {
      await emailSvc.sendEmail({
        to,
        subject: `Origin Outreach Report — ${today} — ${yesterday.sent || 0} sent, ${openRate}% open rate`,
        text: report,
        html: '<pre style="font-family:Consolas,monospace;font-size:13px;line-height:1.6;max-width:700px;margin:0 auto;padding:20px;background:#f8f9fa;border:1px solid #e0e0e0;border-radius:6px;white-space:pre-wrap">' +
              report.replace(/✓/g, '<span style="color:green">✓</span>')
                    .replace(/⚠/g, '<span style="color:orange">⚠</span>')
                    .replace(/(DANGER[^\n]*)/g, '<span style="color:red;font-weight:bold">$1</span>') +
              '</pre>',
      });
      console.log('Report sent to ' + to);
    } catch (e) {
      console.error('Failed to send to ' + to + ':', e.message);
    }
  }
} else {
  console.log('[DRY RUN] Would send to:', REPORT_TO.join(', '));
}
