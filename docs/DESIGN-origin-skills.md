# Origin Skills — Design Document

## The Insight (Steven, Apr 13 2026)

Anthropic's Cookbook introduced "Skills" — folders containing a SKILL.md manifest, helper scripts, and data files that give Claude specialized capabilities. They built generic skills like "analyzing-financial-statements" that know HOW to calculate P/E ratios but have NO data.

Origin has the data. 8,054 companies. 2,137 transcripts. 38,164 facts. 247 daily stock quotes. SSL-verified IR site identities.

**Origin Skills are per-company skill packages — auto-generated, server-signed, git-distributed, API-verified.** The Cookbook showed the format. Origin fills it with real data. The server signs it so agents know it's authentic.

The key realization: Anthropic's own Cookbook (38K stars) can't be found by their own AI without someone pasting a URL. Origin already solved AI-to-knowledge discovery with MCP and `.well-known/ai`. Skills are the packaging format that makes it portable to git.

## What Is an Origin Skill

An Origin Skill is a folder — one per company — containing structured financial data extracted from SEC filings, with cryptographic signatures proving Origin published it.

```
origin-skills/
├── AAPL/
│   ├── SKILL.md           Discovery manifest (what's here, how to access)
│   ├── LICENSE            Data open, verification for commercial use
│   ├── manifest.json      File hashes + server signature + version
│   ├── profile.json       Company profile from SEC filing
│   ├── identity.json      SSL certificate + DNS snapshot of IR site
│   ├── filings.json       Filing index with SHA-384 hashes per PDF
│   ├── facts.json         Extracted facts across all filings
│   └── analyze.py         Python client that calls Origin API to verify
├── NVDA/
│   ├── SKILL.md
│   ├── ...
├── MSFT/
│   ├── SKILL.md
│   ├── ...
└── manifest-index.json    Master index: all skills, all versions, master signature
```

### Anthropic Skill Format Compatibility

Origin Skills follow the Anthropic SKILL.md format:

```yaml
---
name: origin-AAPL
description: Apple Inc. financial analysis. 11 filings, 143 facts, 19 topics.
version: "1.0.0"
---
```

This means any system that reads Anthropic-format skills can discover Origin Skills. The `name`, `description`, and content body follow the same progressive disclosure pattern:

| Level | What Loads | Token Cost | Origin Addition |
|-------|-----------|------------|-----------------|
| Metadata | name + description | ~50 tokens | Same as Anthropic |
| Full instructions | SKILL.md body | ~2000 tokens | Includes data inventory, topic table, access methods |
| Linked files | Data + scripts | Varies | profile.json, facts.json, filings.json, analyze.py |

## Signing Architecture

### Principles

1. **The server signs, not a wallet.** Origin's server (`origin.rootz.global`) is the publisher. The server key is the authority. No TEE ceremony, no wallet transaction, no gas cost. This is a data publishing operation, not a financial operation.

2. **Every file is individually hashed.** An agent that only reads `facts.json` can verify that one file without downloading the whole skill.

3. **The manifest collects all hashes and gets one signature.** One verification call confirms the entire skill.

4. **Verification is live.** Hashes prove integrity (the file hasn't changed). The Origin server proves currency (this is still the latest version) and authenticity (Origin actually published this).

5. **On-chain is future, not required.** The manifest hash COULD go on Polygon for permanent proof. But the server signature is sufficient today and scales to 8K companies without gas costs.

### What Gets Signed

```
                           ┌─────────────────────────┐
                           │   Origin Server Key      │
                           │   (HMAC-SHA256 or ECDSA) │
                           └────────────┬────────────┘
                                        │
                                   signs │
                                        ▼
                    ┌───────────────────────────────────┐
                    │         manifest.json              │
                    │                                    │
                    │  skill: "origin-AAPL"              │
                    │  version: "1.0.0"                  │
                    │  generated: "2026-04-13T..."       │
                    │  publisher: "origin.rootz.global"  │
                    │  files: {                          │
                    │    "SKILL.md":    sha384("..."),   │◄── individually hashed
                    │    "LICENSE":     sha384("..."),   │◄── individually hashed
                    │    "profile.json": sha384("..."),  │◄── individually hashed
                    │    "identity.json": sha384("..."), │◄── individually hashed
                    │    "filings.json": sha384("..."),  │◄── individually hashed
                    │    "facts.json":  sha384("..."),   │◄── individually hashed
                    │    "analyze.py":  sha384("..."),   │◄── individually hashed
                    │  }                                 │
                    │  skill_hash: sha256(files)         │◄── hash of all file hashes
                    │  signature: sign(skill_hash)       │◄── server signature
                    │  verify: "/api/verify-skill/AAPL"  │
                    └───────────────────────────────────┘
```

### The Signing Process (Step by Step)

#### Step 1: Generate Skill Data

The Origin server generates skill files from its database. This happens:
- On a cron schedule (e.g., daily after market close, after harvest runs)
- On demand when a company's data changes (new filing, new transcript)
- On first request for a company that doesn't have a skill yet

```
server runs: generateSkill("AAPL")

  → queries database for company profile, filings, facts, identity
  → writes profile.json, filings.json, facts.json, identity.json
  → writes SKILL.md with current data inventory
  → writes LICENSE (same for all skills)
  → writes analyze.py (same template, ticker substituted)
```

#### Step 2: Hash Every File

Each file is hashed independently using SHA-384 (matching Origin's existing hash chain algorithm for PDFs and transcripts).

```javascript
const crypto = require('crypto');
const fs = require('fs');

function hashFile(filepath) {
  const content = fs.readFileSync(filepath);
  return crypto.createHash('sha384').update(content).digest('hex');
}

const files = {};
for (const filename of skillFiles) {
  files[filename] = hashFile(path.join(skillDir, filename));
}
```

**Why SHA-384?** Origin already uses SHA-384 for PDF hashes, transcript extraction hashes, and SSL identity snapshot hashes. Using the same algorithm means the hash chain is continuous:

```
SEC Filing PDF ──SHA-384──► hash in filings.json ──SHA-384──► hash in manifest.json
```

No algorithm boundary. One chain.

#### Step 3: Compute Skill Hash

The skill hash is a SHA-256 hash of the stringified file hash object. This single hash represents the entire skill at a point in time.

```javascript
const skillHash = crypto.createHash('sha256')
  .update(JSON.stringify(files))  // deterministic: keys sorted
  .digest('hex');
```

**Why SHA-256 here?** The skill hash is what gets signed and verified. SHA-256 matches the Origin leaf hash algorithm used in API responses and the verification chain (`/api/verify/{leaf}`). This makes skill verification use the same endpoint and chain infrastructure as data verification.

#### Step 4: Server Signs the Skill Hash

The Origin server signs the skill hash using its server key. The signature format is:

```
sign_message = "origin-skill:{ticker}:v{version}:{skill_hash}"
```

Example:
```
origin-skill:AAPL:v1.0.0:60c282a5df55cc965833021544b69f95833189838914f636addf3e1003f32206
```

**Signing method (Phase 1 — HMAC):**

```javascript
const serverKey = process.env.ORIGIN_SIGNING_KEY;  // same key used for verify receipts

const signature = crypto.createHmac('sha256', serverKey)
  .update(signMessage)
  .digest('hex');
```

HMAC is appropriate because:
- Verification goes through Origin's server (not peer-to-peer)
- The server that signs is the server that verifies — symmetric is fine
- No gas cost, no wallet needed, scales to 8K companies instantly
- Same key already used for `/api/verify/{leaf}` receipt signatures

**Signing method (Phase 2 — ECDSA, future):**

When we want on-chain or peer-to-peer verification:

```javascript
const { Wallet } = require('ethers');
const serverWallet = new Wallet(process.env.ORIGIN_SIGNING_KEY);
const signature = await serverWallet.signMessage(signMessage);
// signature is recoverable: ecrecover(signMessage, signature) === serverWallet.address
```

This enables:
- Putting the manifest hash + signature on Polygon
- Third-party verification without calling Origin
- Proving Origin signed it even if Origin goes offline

#### Step 5: Write manifest.json

```json
{
  "skill": "origin-AAPL",
  "version": "1.0.0",
  "ticker": "AAPL",
  "generated": "2026-04-13T11:33:56.701Z",
  "publisher": {
    "name": "Origin SEC Registry",
    "domain": "origin.rootz.global",
    "mcp": "https://origin.rootz.global/mcp",
    "registry": "io.github.skswave/origin-sec-registry"
  },
  "hash_algorithm": "SHA-384",
  "files": {
    "SKILL.md": "aab490ff3add...",
    "LICENSE": "17e1fc2ecfb6...",
    "profile.json": "dad3ebf722cf...",
    "identity.json": "f9d46b24f590...",
    "filings.json": "98c5a9a21d95...",
    "facts.json": "a42fc659befc...",
    "analyze.py": "ebe651ac6d3f..."
  },
  "skill_hash": "60c282a5df55cc965833021544b69f95833189838914f636addf3e1003f32206",
  "sign_message": "origin-skill:AAPL:v1.0.0:60c282a5df55cc965833021544b69f95833189838914f636addf3e1003f32206",
  "signature": "a7c3f2e1d4b5...the server's HMAC signature...8e9f0a1b2c3d",
  "verify": "https://origin.rootz.global/api/verify-skill/AAPL/1.0.0"
}
```

#### Step 6: Push to Git

The signed skill folder is committed and pushed to `skswave/origin-data`:

```bash
cd origin-data/skills/AAPL
git add .
git commit -m "AAPL skill v1.0.0 — 11 filings, 143 facts, signed"
git push
```

The git commit hash provides an additional layer: anyone can verify the files haven't changed since the commit. But git is distribution, not authority — the Origin signature is authority.

## Verification Flow

### How an Agent Verifies a Skill

An AI agent discovers an Origin Skill (from GitHub, from a repo clone, from a tool search). Here's how it verifies:

```
Agent reads SKILL.md
  → sees verify URL in frontmatter
  → reads manifest.json
  → has: skill_hash, signature, version

Agent verifies locally (optional, offline):
  → hashes each file with SHA-384
  → compares to manifest.files
  → recomputes skill_hash from file hashes
  → confirms manifest is internally consistent
  Result: "Files match the manifest" (integrity)

Agent verifies remotely (required for commercial use):
  → calls: GET https://origin.rootz.global/api/verify-skill/AAPL/1.0.0
  → sends: skill_hash in request
  → server checks:
      1. Is this skill_hash known? (did we generate it?)
      2. Is this the latest version? (or is there a newer one?)
      3. Is the signature valid? (HMAC matches?)
  → server returns:
      {
        "verified": true,
        "skill": "origin-AAPL",
        "version": "1.0.0",
        "is_latest": true,           // or false + latest_version
        "generated": "2026-04-13T...",
        "coverage": {
          "filings": 11,
          "facts": 143,
          "topics": 19,
          "last_filing": "Q1 FY2026"
        },
        "receipt": {
          "nonce": "vrf_...",        // chain into verification identity system
          "timestamp": "...",
          "signature": "..."
        }
      }
  Result: "Origin confirms this is authentic and current" (authenticity + currency)
```

### The Three Levels of Trust

| Level | What It Proves | How | Cost |
|-------|---------------|-----|------|
| **Integrity** | Files haven't been tampered with | Hash files locally, compare to manifest | Free, offline |
| **Authenticity** | Origin actually published this | Call verify-skill endpoint, check signature | Free, online |
| **Currency** | This is the latest version | Verify-skill returns is_latest + latest_version | Free, online |

An unverified skill is still useful — the data is real, extracted from SEC filings. But the agent cannot prove it. Verified data is citable. That's the commerce trigger.

### Integration with Existing Verification Chain

The skill verification endpoint (`/api/verify-skill/{ticker}/{version}`) returns a verification receipt with a nonce, just like `/api/verify/{leaf}`. This means:

- A skill verification counts as a verification in the agent's chain
- An agent that verifies AAPL data via API and then verifies the AAPL skill builds a continuous chain
- The chain proves research depth: "I didn't just read the data — I verified the source package"

## Server Implementation

### New Endpoint: `/api/verify-skill/:ticker/:version`

```javascript
app.get('/api/verify-skill/:ticker/:version', (req, res) => {
  const { ticker, version } = req.params;
  const clientHash = req.query.skill_hash;

  // Look up the skill in the skills registry
  const skill = db.prepare(
    'SELECT * FROM origin_skills WHERE ticker = ? AND version = ?'
  ).get(ticker.toUpperCase(), version);

  if (!skill) {
    return res.status(404).json({
      verified: false,
      error: `No skill found for ${ticker} v${version}`,
      available: `/api/verify-skill/${ticker}` // list versions
    });
  }

  // Verify the hash if provided
  let hashMatch = null;
  if (clientHash) {
    hashMatch = clientHash === skill.skill_hash;
  }

  // Check if this is the latest version
  const latest = db.prepare(
    'SELECT version FROM origin_skills WHERE ticker = ? ORDER BY generated DESC LIMIT 1'
  ).get(ticker.toUpperCase());

  // Issue verification receipt (same pattern as /api/verify/{leaf})
  const nonce = 'vrf_' + randomBytes(12).toString('hex');
  const timestamp = new Date().toISOString();
  const prevNonce = req.query.prev_nonce || null;

  const receiptSig = createHash('sha256')
    .update(skill.skill_hash)
    .update(nonce)
    .update(prevNonce || '')
    .update(timestamp)
    .update(sigKey)
    .digest('hex');

  // Store in verification chain
  storeVerification(nonce, prevNonce, skill.skill_hash, ticker, ...);

  res.json({
    verified: true,
    skill: skill.skill_name,
    ticker: ticker.toUpperCase(),
    version: skill.version,
    is_latest: latest.version === version,
    latest_version: latest.version,
    generated: skill.generated,
    hash_match: hashMatch,
    coverage: JSON.parse(skill.coverage_json),
    receipt: {
      nonce,
      parent_nonce: prevNonce,
      timestamp,
      signature: receiptSig,
    },
    _note: hashMatch === false
      ? 'WARNING: Your local skill hash does not match. Files may have been modified. Re-download from GitHub or Origin.'
      : hashMatch === true
        ? 'Skill hash verified. Files are authentic and unmodified.'
        : 'Provide ?skill_hash= to verify file integrity.',
  });
});
```

### New Table: `origin_skills`

```sql
CREATE TABLE IF NOT EXISTS origin_skills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticker TEXT NOT NULL,
  skill_name TEXT NOT NULL,          -- "origin-AAPL"
  version TEXT NOT NULL,             -- "1.0.0"
  generated TEXT NOT NULL,           -- ISO timestamp
  skill_hash TEXT NOT NULL,          -- SHA-256 of file hashes
  sign_message TEXT NOT NULL,        -- the signed string
  signature TEXT NOT NULL,           -- HMAC signature
  coverage_json TEXT,                -- {filings: 11, facts: 143, ...}
  file_hashes_json TEXT,             -- full file hash map
  pushed_to_git INTEGER DEFAULT 0,   -- 1 after git push
  on_chain INTEGER DEFAULT 0,        -- 1 after Polygon publish (future)
  chain_tx_hash TEXT,                -- Polygon tx hash (future)
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(ticker, version)
);

CREATE INDEX idx_origin_skills_ticker ON origin_skills(ticker);
```

### New Cron: `generate-skills.js`

Runs after the daily harvest/sync cycle:

```javascript
// For each company with sufficient data, generate or update skill
async function generateSkills() {
  const companies = db.prepare(`
    SELECT DISTINCT t.ticker, c.name, c.cik,
      COUNT(DISTINCT t.id) as transcript_count,
      (SELECT COUNT(*) FROM transcript_facts WHERE ticker = t.ticker) as fact_count
    FROM transcripts t
    JOIN companies c ON c.ticker = t.ticker
    WHERE t.extraction_status = 'extracted'
    GROUP BY t.ticker
    HAVING transcript_count >= 1
    ORDER BY t.ticker
  `).all();

  for (const company of companies) {
    await generateSkillForCompany(company);
  }
}
```

**Scheduling:** After `harvest-orchestrator.js` completes, and after `github-sync.js` exports data. The skill generation reads the same database, so it gets the freshest data.

```
Daily pipeline:
  06:00 UTC  harvest-detect.js     (find what changed)
  06:05 UTC  harvest-orchestrator  (fetch + parse)
  06:15 UTC  github-sync.js        (export to origin-data repo)
  06:30 UTC  generate-skills.js    (build + sign + commit skills)
```

## Git Distribution

### Per-Company Access (Not Whole Repo)

An agent should be able to fetch a single company's skill without cloning the entire repo. GitHub supports this natively:

```
# Raw file access (no git clone needed)
https://raw.githubusercontent.com/skswave/origin-data/main/skills/AAPL/SKILL.md
https://raw.githubusercontent.com/skswave/origin-data/main/skills/AAPL/manifest.json
https://raw.githubusercontent.com/skswave/origin-data/main/skills/AAPL/facts.json

# GitHub API (structured, rate-limited)
https://api.github.com/repos/skswave/origin-data/contents/skills/AAPL

# Sparse checkout (git, only one folder)
git clone --filter=blob:none --sparse https://github.com/skswave/origin-data.git
cd origin-data
git sparse-checkout set skills/AAPL
```

An agent using GitHub Copilot or any GitHub-integrated tool can read individual files directly. No full clone required.

### Skills Index

A master index at `skills/index.json` lists all available skills:

```json
{
  "generated": "2026-04-13T...",
  "publisher": "origin.rootz.global",
  "skill_count": 122,
  "skills": [
    {
      "ticker": "AAPL",
      "name": "Apple Inc.",
      "version": "1.0.0",
      "filings": 11,
      "facts": 143,
      "topics": 19,
      "last_updated": "2026-04-13",
      "skill_hash": "60c282a5...",
      "path": "skills/AAPL/"
    },
    ...
  ]
}
```

## Licensing Model

### The License (Same for Every Skill)

```
Origin Data License v1.0

Data is open. Verification is the product.

READ: Free. Cache, reference, analyze — no restrictions.
COMMERCIAL USE: Requires active verification through Origin.
VERIFY: origin.rootz.global/api/verify-skill/{ticker}/{version}
```

This is the same model as:
- **Let's Encrypt** — certificates free, trust chain is the product
- **npm** — packages free, registry is the product
- **Red Hat** — code open, support/certification is the product

The data being open maximizes distribution. Every AI agent, every Copilot user, every RAG pipeline can find and use Origin data. The verification requirement for commercial use creates the commerce trigger without restricting access.

### How Verification Drives Revenue

From the Agent Commerce Journey (DESIGN-agent-commerce-journey.md):

```
Agent reads AAPL skill from GitHub (free)
  → analyze.py stamps output as [UNVERIFIED]
  → agent tells user: "Data is from Origin but unverified"

Agent calls verify-skill endpoint (free)
  → output becomes [ORIGIN VERIFIED — nonce:vrf_...]
  → agent tells user: "Verified against Origin SEC Registry"
  → verification enters the nonce chain
  → at 10 verifications: "Upgrade to Pro for searchable inquiry archive"

Commercial agent hits rate limit (100 req/hr free)
  → needs Pro tier for 10K req/hr
  → agent tells user: "I need a Pro API key for this analysis volume"
  → $49/mo subscription
```

## Version Numbering

Skills use semantic versioning tied to data changes:

| Change | Version Bump | Example |
|--------|-------------|---------|
| New filing added | Minor (x.Y.0) | 1.0.0 → 1.1.0 |
| Facts re-extracted (same filings) | Patch (x.y.Z) | 1.1.0 → 1.1.1 |
| Schema change (new fields, format) | Major (X.0.0) | 1.1.1 → 2.0.0 |
| Profile/identity refreshed | Patch | 1.1.0 → 1.1.1 |

The version appears in:
- SKILL.md frontmatter (`version: "1.1.0"`)
- manifest.json (`"version": "1.1.0"`)
- sign_message (`origin-skill:AAPL:v1.1.0:{hash}`)
- verify endpoint (`/api/verify-skill/AAPL/1.1.0`)

Each version gets its own manifest with its own signature. Old versions remain verifiable — the server keeps all versions in the `origin_skills` table. An agent with a stale skill can verify it and learn a newer version exists.

## Future: On-Chain Manifest

When the volume and value justify it, manifest hashes go on Polygon:

```
origin_skills table                    Polygon
┌─────────────────────┐               ┌──────────────────────┐
│ AAPL v1.0.0         │               │ SkillRegistry.sol    │
│ skill_hash: 60c2... │──── publish ──│ publish(ticker,      │
│ signature: a7c3...  │               │   version,           │
│ on_chain: 1         │               │   skillHash,         │
│ chain_tx_hash: 0x.. │◄── confirm ───│   signature)         │
└─────────────────────┘               │                      │
                                      │ verify(ticker,       │
                                      │   version,           │
                                      │   skillHash) → bool  │
                                      └──────────────────────┘
```

This enables:
- Verification without Origin being online
- Third-party auditors can verify directly
- Permanent proof of publication date
- Smart contracts that depend on skill data (e.g., DeFi using earnings data)

Cost: ~$0.01 per publish on Polygon. At 8K companies × 4 versions/year = 32K publishes = ~$320/year. Trivial.

But this is Phase 2. The server signature works today.

## Relationship to Existing Origin Systems

### How Skills Connect to Everything Else

```
                              ┌─────────────────────────────────────┐
                              │        Origin Server                 │
                              │        origin.rootz.global           │
                              │                                      │
   SEC EDGAR ────────────────►│  Harvest: scrape + parse + extract  │
                              │         │                            │
                              │         ▼                            │
                              │  Database: 8K companies, facts,     │
                              │  transcripts, quotes                 │
                              │         │                            │
                              │    ┌────┴────────┬──────────┐       │
                              │    ▼             ▼          ▼       │
                              │  API           MCP       Skills     │
                              │  /api/co...    10 tools   Generator │
                              │    │             │          │       │
                              │    │             │     ┌────┘       │
                              │    ▼             ▼     ▼            │
                              │  Verify      Verify   Sign + Store  │
                              │  /api/verify  chain   /api/verify-  │
                              │  /{leaf}      nonces  skill/{t}/{v} │
                              └──────┬──────────┬──────────┬────────┘
                                     │          │          │
                              ┌──────┘     ┌────┘     ┌────┘
                              ▼            ▼          ▼
                           Direct       MCP        GitHub
                           API call     Registry   skswave/origin-data
                              │            │          │
                              └────────────┴──────────┘
                                          │
                                     AI Agent
                                (Claude, GPT, Copilot, etc.)
```

### Existing systems this builds on:
- **Harvest pipeline** → provides the data for skills
- **Verification chain** (`/api/verify/{leaf}`) → skill verify uses same nonce system
- **GitHub sync** (`github-sync.js`) → skills go in the same repo
- **Origin leaf** (in every API response) → skills reference the same chain
- **Agent commerce journey** → skills are Stage 1 (discovery) optimized for git distribution
- **License model** → same as origin-data repo LICENSE.md

### What this adds:
- **`generate-skills.js`** — new cron script in `src/`
- **`/api/verify-skill/:ticker/:version`** — new endpoint in `server.js`
- **`origin_skills` table** — new table in `db.js`
- **`origin-skills/` directory** — output folder, committed to origin-data repo

## Implementation Checklist

### Phase 1: AAPL Proof of Concept (done)
- [x] SKILL.md with Anthropic-compatible frontmatter
- [x] LICENSE with verification requirement
- [x] profile.json from SEC extraction
- [x] identity.json from SSL snapshot
- [x] filings.json with SHA-384 hashes per PDF
- [x] facts.json with 143 facts across 19 topics
- [x] analyze.py with live Origin API verification
- [x] manifest.json with file hashes (signature: null — unsigned)
- [x] Tested: verify chain works (chain_length: 2 confirmed)
- [x] Tested: VERIFIED/UNVERIFIED tagging in output

### Phase 2: Server Signing
- [ ] Add ORIGIN_SIGNING_KEY to server environment
- [ ] Implement `signSkill(ticker, version, fileHashes)` in server
- [ ] Add `origin_skills` table to `db.js`
- [ ] Add `/api/verify-skill/:ticker/:version` endpoint to `server.js`
- [ ] Update `generate-skills.js` to sign manifests
- [ ] Test: generate → sign → verify round-trip

### Phase 3: Multi-Company Generation
- [ ] Template skill files (SKILL.md, LICENSE, analyze.py)
- [ ] `generate-skills.js` cron for all companies with transcripts
- [ ] `skills/index.json` master index
- [ ] Add to daily pipeline after github-sync
- [ ] Test: 122 companies generated and signed

### Phase 4: Git Distribution
- [ ] Add `skills/` folder to origin-data repo
- [ ] Update origin-data README with skills discovery
- [ ] Per-company raw file access confirmed working
- [ ] Sparse checkout instructions in SKILL.md

### Phase 5: On-Chain (Future)
- [ ] SkillRegistry.sol contract
- [ ] `publishToChain(ticker, version, skillHash, signature)` in server
- [ ] Polygon verification without server dependency
- [ ] Economic analysis: gas cost vs value at scale

## Appendix: The Anthropic Cookbook Connection

This design was triggered by a link to `github.com/anthropics/anthropic-cookbook` (Apr 13 2026). Key observations:

1. **Anthropic's Cookbook has 38K stars and 85 notebooks.** None are discoverable by AI without a human pasting a URL. No `.well-known/ai`. No MCP server. No structured index.

2. **The Cookbook includes financial skills** (`analyzing-financial-statements`, `creating-financial-models`) with calculation code but NO DATA. They know how to calculate P/E ratios but don't know Apple's P/E ratio.

3. **The Cookbook's skill format** (SKILL.md with YAML frontmatter + helper scripts in a folder) is the right packaging for Origin's data. We adopted their format, not invented our own.

4. **The irony is the pitch:** "Anthropic's own cookbook can't be found by their own AI. Origin already solved this problem for SEC data. Skills extend it to any knowledge domain."

5. **Skills are folders.** Origin data is structured files. The merge is natural. What Anthropic left empty (data), Origin fills. What Origin lacked (portable packaging), the Cookbook provided.

## Appendix: Sign Message Format Specification

The sign message is a deterministic string that uniquely identifies a signed skill:

```
Format:  origin-skill:{TICKER}:v{VERSION}:{SKILL_HASH}
Example: origin-skill:AAPL:v1.0.0:60c282a5df55cc965833021544b69f95833189838914f636addf3e1003f32206

Where:
  TICKER     = uppercase ticker symbol (e.g., AAPL, NVDA, MSFT)
  VERSION    = semantic version (e.g., 1.0.0, 1.1.0, 2.0.0)
  SKILL_HASH = SHA-256 hex digest of JSON.stringify(files)
               where files is an object mapping filename → SHA-384 hash
               with keys in alphabetical order

The signature is:
  Phase 1: HMAC-SHA256(sign_message, ORIGIN_SIGNING_KEY)
  Phase 2: ECDSA secp256k1 personal_sign(sign_message, server_wallet_key)
```

This format is:
- **Human readable** — you can see what was signed
- **Deterministic** — same files always produce the same sign_message
- **Versioned** — different versions have different sign_messages even with the same data
- **Verifiable** — reproduce the skill_hash from files, reconstruct the sign_message, check the signature

---

*Design document created Apr 13 2026. Based on conversation between Steven Sprague and Claude analyzing the Anthropic Cookbook skill pattern and its application to Origin SEC Registry data distribution.*

*Related documents:*
- *DESIGN-verification-identity.md — verification as identity construction*
- *DESIGN-github-data-repo.md — GitHub as data distribution channel*
- *DESIGN-agent-commerce-journey.md — agent self-upgrade commerce model*
- *DESIGN-ir-subscription-model.md — IR site harvesting and subscription tiers*
- *TERMS-origin-data-service.md — service terms and licensing*
