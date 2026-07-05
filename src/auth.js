/**
 * Auth Module — Magic link, JWT sessions, API keys, and requireAuth middleware.
 * No passwords. No cookies dependency. Pure functions + DB.
 */
import db from './db.js';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { SignJWT, jwtVerify } from 'jose';

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET || 'dev-secret-change-in-production-' + randomBytes(16).toString('hex'));
const SESSION_TTL_DAYS = 7;

// ============================================================
// Tier → Rate Limit mapping
// ============================================================
export const TIER_LIMITS = {
  free:          { rate: 100,   filing_reads: 10,  signals: 10,  write: false },
  pro:           { rate: 1000,  filing_reads: 500, signals: 500, write: false },
  analyst:       { rate: 5000,  filing_reads: -1,  signals: -1,  write: false },
  full_access:   { rate: -1,    filing_reads: -1,  signals: -1,  write: false },
  essential:     { rate: 1000,  filing_reads: 500, signals: 500, write: true },
  professional:  { rate: 5000,  filing_reads: -1,  signals: -1,  write: true },
  enterprise:    { rate: -1,    filing_reads: -1,  signals: -1,  write: true },
};

function tierToRateLimit(tier) {
  return TIER_LIMITS[tier]?.rate || 100;
}

// ============================================================
// ID generation
// ============================================================
function genId(prefix) {
  return prefix + '_' + randomBytes(16).toString('hex');
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

// ============================================================
// Account CRUD
// ============================================================
export function createAccount({ email, name, accountType = 'research', ticker, companyName, companyCik, onboardingId }) {
  const id = genId('acct');
  db.prepare(`
    INSERT INTO accounts (id, email, name, account_type, ticker, company_name, company_cik, onboarding_id, tier, rate_limit_per_hour)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'free', 100)
  `).run(id, email.toLowerCase(), name, accountType, ticker || null, companyName || null, companyCik || null, onboardingId || null);
  return getAccountById(id);
}

export function getAccountByEmail(email) {
  return db.prepare('SELECT * FROM accounts WHERE email = ?').get(email.toLowerCase());
}

export function getAccountById(id) {
  return db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
}

export function updateAccountTier(accountId, tier) {
  const rateLimit = tierToRateLimit(tier);
  db.prepare('UPDATE accounts SET tier = ?, rate_limit_per_hour = ?, updated_at = datetime(?) WHERE id = ?')
    .run(tier, rateLimit, new Date().toISOString(), accountId);
}

export function updateAccountStripe(accountId, stripeCustomerId, subscriptionStatus, expiresAt) {
  db.prepare('UPDATE accounts SET stripe_customer_id = ?, subscription_status = ?, subscription_expires_at = ?, updated_at = datetime(?) WHERE id = ?')
    .run(stripeCustomerId, subscriptionStatus, expiresAt, new Date().toISOString(), accountId);
}

// ============================================================
// Magic Links — passwordless auth
// ============================================================
export function createMagicLinkToken(email, purpose = 'login', accountId = null, ip = null) {
  const token = randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 minutes

  // Rate limit: max 5 magic links per email per hour
  const recentCount = db.prepare(
    "SELECT COUNT(*) as n FROM magic_links WHERE email = ? AND created_at > datetime('now', '-1 hour')"
  ).get(email.toLowerCase()).n;
  if (recentCount >= 5) return { error: 'Too many login attempts. Try again in an hour.' };

  db.prepare(`
    INSERT INTO magic_links (email, token_hash, purpose, account_id, expires_at, ip_address)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(email.toLowerCase(), tokenHash, purpose, accountId, expiresAt, ip);

  return { token, expiresAt };
}

export function verifyMagicLinkToken(token) {
  const tokenHash = hashToken(token);
  const link = db.prepare(`
    SELECT * FROM magic_links
    WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now')
  `).get(tokenHash);

  if (!link) return null;

  // Mark as used
  db.prepare('UPDATE magic_links SET used_at = datetime(?) WHERE id = ?')
    .run(new Date().toISOString(), link.id);

  return link;
}

// ============================================================
// Sessions — JWT + DB tracking for revocation
// ============================================================
export async function createSession(accountId, req) {
  const sessionId = genId('sess');
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const account = getAccountById(accountId);
  if (!account) return null;

  // Store session in DB
  db.prepare(`
    INSERT INTO sessions (id, account_id, ip_address, user_agent, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(sessionId, accountId, req?.ip || null, req?.headers?.['user-agent']?.substring(0, 200) || null, expiresAt);

  // Sign JWT
  const jwt = await new SignJWT({
    sub: accountId,
    jti: sessionId,
    tier: account.tier,
    type: account.account_type,
    email: account.email,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime(`${SESSION_TTL_DAYS}d`)
    .setIssuedAt()
    .sign(JWT_SECRET);

  return { jwt, sessionId, expiresAt };
}

export async function verifySession(jwt) {
  try {
    const { payload } = await jwtVerify(jwt, JWT_SECRET);

    // Check session not revoked
    const session = db.prepare('SELECT * FROM sessions WHERE id = ? AND revoked = 0').get(payload.jti);
    if (!session) return null;

    // Check not expired in DB
    if (new Date(session.expires_at) < new Date()) return null;

    return getAccountById(payload.sub);
  } catch (e) {
    return null;
  }
}

export function revokeSession(sessionId) {
  db.prepare('UPDATE sessions SET revoked = 1 WHERE id = ?').run(sessionId);
}

export function revokeAllSessions(accountId) {
  db.prepare('UPDATE sessions SET revoked = 1 WHERE account_id = ?').run(accountId);
}

// ============================================================
// API Keys — programmatic access
// ============================================================
export function createApiKey(accountId, name = 'default', scopes = ['read']) {
  const id = genId('key');
  const rawKey = 'org_' + randomBytes(24).toString('hex');
  const keyHash = hashToken(rawKey);
  const keyPrefix = rawKey.substring(0, 12) + '...';

  db.prepare(`
    INSERT INTO api_keys (id, account_id, key_hash, key_prefix, name, scopes)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, accountId, keyHash, keyPrefix, name, JSON.stringify(scopes));

  // Return the raw key — shown once, never stored
  return { id, rawKey, keyPrefix, name, scopes };
}

export function verifyApiKey(rawKey) {
  if (!rawKey || !rawKey.startsWith('org_')) return null;

  const keyHash = hashToken(rawKey);
  const key = db.prepare(`
    SELECT k.*, a.id as account_id, a.email, a.name as account_name, a.account_type,
           a.ticker, a.tier, a.rate_limit_per_hour, a.subscription_status
    FROM api_keys k
    JOIN accounts a ON k.account_id = a.id
    WHERE k.key_hash = ? AND k.revoked = 0
  `).get(keyHash);

  if (!key) return null;

  // Update last_used_at
  db.prepare('UPDATE api_keys SET last_used_at = datetime(?) WHERE id = ?')
    .run(new Date().toISOString(), key.id);

  return {
    id: key.account_id,
    email: key.email,
    name: key.account_name,
    account_type: key.account_type,
    ticker: key.ticker,
    tier: key.tier,
    rate_limit_per_hour: key.rate_limit_per_hour,
    subscription_status: key.subscription_status,
    key_id: key.id,
    key_scopes: JSON.parse(key.scopes || '["read"]'),
  };
}

export function listApiKeys(accountId) {
  return db.prepare('SELECT id, key_prefix, name, scopes, last_used_at, created_at, revoked FROM api_keys WHERE account_id = ? ORDER BY created_at DESC').all(accountId);
}

export function revokeApiKey(keyId, accountId) {
  return db.prepare('UPDATE api_keys SET revoked = 1 WHERE id = ? AND account_id = ?').run(keyId, accountId);
}

// ============================================================
// requireAuth — unified middleware function
// Checks API key, then Bearer JWT, then session cookie
// Returns account object or null (free tier)
// ============================================================
export async function requireAuth(req) {
  // 1. API Key — check header first, then query parameter
  const apiKey = req.headers['x-api-key'] || req.query?.key || req.query?.api_key;
  if (apiKey) {
    const account = verifyApiKey(apiKey);
    if (account) { account._auth_method = 'api_key'; return account; }
  }

  // 2. Bearer JWT header
  const authHeader = req.headers['authorization'];
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    const account = await verifySession(token);
    if (account) { account._auth_method = 'bearer'; return account; }
  }

  // 3. Session cookie
  const sessionCookie = req.cookies?.origin_session || req.signedCookies?.origin_session;
  if (sessionCookie) {
    const account = await verifySession(sessionCookie);
    if (account) { account._auth_method = 'cookie'; return account; }
  }

  return null;
}

// ============================================================
// Team Management
// ============================================================
export function inviteTeamMember(companyAccountId, email, role = 'member') {
  const existing = db.prepare('SELECT id FROM team_members WHERE company_account_id = ? AND email = ? AND invite_status != ?')
    .get(companyAccountId, email.toLowerCase(), 'revoked');
  if (existing) return { error: 'Already invited' };

  db.prepare(`
    INSERT INTO team_members (company_account_id, email, role)
    VALUES (?, ?, ?)
  `).run(companyAccountId, email.toLowerCase(), role);

  return { success: true, email: email.toLowerCase() };
}

export function acceptTeamInvite(email, memberAccountId) {
  db.prepare(`
    UPDATE team_members SET member_account_id = ?, invite_status = 'accepted', accepted_at = datetime(?)
    WHERE email = ? AND invite_status = 'pending'
  `).run(memberAccountId, new Date().toISOString(), email.toLowerCase());
}

export function listTeamMembers(companyAccountId) {
  return db.prepare('SELECT * FROM team_members WHERE company_account_id = ? ORDER BY invited_at').all(companyAccountId);
}

export function removeTeamMember(teamMemberId, companyAccountId) {
  db.prepare("UPDATE team_members SET invite_status = 'revoked' WHERE id = ? AND company_account_id = ?").run(teamMemberId, companyAccountId);
}

// Check if an account has access to a company dashboard (owner or team member)
export function hasCompanyAccess(accountId, ticker) {
  // Direct owner
  const owner = db.prepare('SELECT id FROM accounts WHERE id = ? AND ticker = ?').get(accountId, ticker);
  if (owner) return 'owner';

  // Team member
  const member = db.prepare(`
    SELECT tm.role FROM team_members tm
    JOIN accounts a ON tm.company_account_id = a.id
    WHERE tm.member_account_id = ? AND a.ticker = ? AND tm.invite_status = 'accepted'
  `).get(accountId, ticker);
  if (member) return member.role;

  return null;
}
