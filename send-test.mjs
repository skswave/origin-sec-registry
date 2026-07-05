import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const __dir = dirname(fileURLToPath(import.meta.url));

let emailSvc = null;
try {
  emailSvc = await import('file://' + join(__dir, 'src/lib/email-service.mjs'));
  console.log('Email service loaded:', Object.keys(emailSvc).join(', '));
} catch (e) {
  console.error('Email service load failed:', e.message);
  process.exit(1);
}

// DB for logging sent emails
let db = null;
try {
  db = (await import(join(__dir, 'src/db.js'))).default;
} catch (e) {
  console.warn('DB not available for logging:', e.message);
}

const TEST_EMAIL = 'steven@sprague.com';
const BASE = 'http://localhost:3400';
const tickers = ['NVDA', 'AMD', 'MSFT'];

for (const ticker of tickers) {
  console.log('\n=== ' + ticker + ' ===');

  // Pass test email so unsubscribe tokens are correct
  const res = await fetch(BASE + '/api/ir/outreach/' + ticker + '?email=' + encodeURIComponent(TEST_EMAIL));
  if (!res.ok) {
    console.log('  SKIP:', res.status, await res.text().catch(() => ''));
    continue;
  }
  const data = await res.json();
  console.log('  Email ID:', data.email_id);
  console.log('  Rank #' + data.rank + '  total=' + data.total_queries + '  live=' + data.live_queries);
  console.log('  Subject:', data.subjects[0]);

  if (emailSvc && emailSvc.sendEmail) {
    try {
      await emailSvc.sendEmail({
        to: TEST_EMAIL,
        subject: '[TEST ' + ticker + '] ' + data.subjects[0],
        html: data.email_html,
        text: data.email_plain,
      });
      console.log('  Sent to ' + TEST_EMAIL + ' OK');

      // Log to DB
      if (db) {
        try {
          db.prepare(`
            INSERT OR IGNORE INTO ir_outreach_emails
            (id, ticker, company_name, to_email, subject, rank, total_queries, live_queries, crawler_queries, subject_variant)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
          `).run(data.email_id, ticker, data.company, TEST_EMAIL, data.subjects[0],
                 data.rank, data.total_queries, data.live_queries, data.total_queries - data.live_queries);
          console.log('  Logged to DB: ' + data.email_id);
        } catch (e) { console.warn('  DB log failed:', e.message); }
      }
    } catch (e) {
      console.error('  Send FAILED:', e.message);
    }
  } else {
    console.log('  sendEmail not available. Keys:', emailSvc ? Object.keys(emailSvc).join(', ') : 'none');
  }
  await new Promise(r => setTimeout(r, 2000));
}
console.log('\nDone.');
