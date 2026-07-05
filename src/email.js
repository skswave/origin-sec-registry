/**
 * Email Module — Uses the existing email-service.mjs on the server.
 * Falls back to console log if the email service isn't available.
 */

const SITE_URL = process.env.SITE_URL || 'https://origin.rootz.global';
let emailService = null;

// Try to load the existing email service
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const __email_dirname = dirname(fileURLToPath(import.meta.url));
try {
  const servicePath = join(__email_dirname, 'lib', 'email-service.mjs');
  emailService = await import('file://' + servicePath.replace(/\\/g, '/'));
  console.log('  Email: using Gmail OAuth2 via email-service.mjs');
} catch (e) {
  console.log('  Email: email-service.mjs not available (' + e.message.substring(0, 60) + ') — using console log fallback');
}

export async function sendMagicLink(email, token, purpose = 'login') {
  const url = `${SITE_URL}/auth/verify?token=${token}`;

  const subject = purpose === 'invite'
    ? "You've been invited to Origin"
    : purpose === 'verify'
    ? 'Verify your Origin account'
    : 'Sign in to Origin';

  // Use sendEmail with our own URL (sendMagicLink in email-service.mjs hardcodes a different path)
  if (emailService?.sendEmail) {
    try {
      await emailService.sendEmail({
        to: email,
        subject,
        html: `
          <div style="font-family:system-ui,sans-serif;max-width:500px;margin:0 auto;padding:30px">
            <h1 style="color:#1a1a1a;font-size:1.5em">Origin</h1>
            <p>${purpose === 'invite' ? "You've been invited to join Origin." : purpose === 'verify' ? 'Verify your email to activate your account.' : 'Click the link below to sign in.'}</p>
            <a href="${url}" style="display:inline-block;padding:14px 28px;background:#0066cc;color:#fff;text-decoration:none;border-radius:6px;font-weight:600;margin:20px 0">${purpose === 'invite' ? 'Accept Invitation' : purpose === 'verify' ? 'Verify Email' : 'Sign In'}</a>
            <p style="color:#888;font-size:0.85em">This link expires in 15 minutes. If you didn't request this, you can ignore this email.</p>
            <hr style="border:none;border-top:1px solid #eee;margin:20px 0">
            <p style="color:#999;font-size:0.8em">Origin by Rootz Corp — origin.rootz.global</p>
          </div>
        `,
      });
      console.log(`  Email: magic link sent to ${email} via sendEmail (${purpose})`);
      return { sent: true, method: 'gmail-generic', url };
    } catch (e) {
      console.log(`  Email: sendEmail failed (${e.message}) — falling back to console`);
    }
  }

  // Final fallback: console log
  console.log('\n========================================');
  console.log(`  MAGIC LINK — ${purpose.toUpperCase()}`);
  console.log(`  To: ${email}`);
  console.log(`  Subject: ${subject}`);
  console.log(`  Link: ${url}`);
  console.log('========================================\n');

  return { sent: true, method: 'console', url };
}
