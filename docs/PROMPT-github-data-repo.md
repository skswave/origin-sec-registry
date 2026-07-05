# Prompt for Next Session: Origin GitHub Data Repo

Read AI_CONTEXT.md and CLAUDE.md in sec-registry. Read memory for project_sec_ai_registry and project_origin_traffic. Read docs/DESIGN-github-data-repo.md for the full architecture.

## Context

origin.rootz.global is live with 8,054 companies, 4,993 profiles, 84,291 facts, 1,529 transcripts. Getting 125K+ AI agent hits (GPT 70K, Claude 45K, Gemini 8K). But Microsoft Copilot CANNOT access any of it because Copilot can only read GitHub — not arbitrary websites.

We discovered this in a real conversation where Copilot admitted it can read entire GitHub repos but cannot fetch a single URL from origin.rootz.global. Evidence at docs/EVIDENCE-copilot-discovery-failure.md.

**The strategy:** Create a public GitHub repo `skswave/origin-data` that mirrors Origin's static data as JSON files. Daily sync from the server. This gives Copilot (and every GitHub-connected tool) full access to structured SEC company data — for free.

## What to Build

### 1. Create the repo `skswave/origin-data`

Use the GitHub CLI or API to create the public repo.

### 2. Build `src/github-exporter.js` on the server

Script that exports data from SQLite to JSON files organized by directory:

```
origin-data/
  README.md              ← AI discovery document (see design doc)
  companies/             ← 8,054 files, one per ticker
    AAPL.json
    NVDA.json
    ...
  profiles/              ← 1,167+ files (AI-extracted with products/people)
    AAPL.json
    NVDA.json
    ...
  transcripts/           ← organized by ticker
    NVDA/
      Q4_FY2026.json
      Q3_FY2026.json
    AAPL/
      ...
  facts/
    by-topic/            ← 23 topic files
      ai.json
      blockchain.json
      trusted_computing.json
      ...
    by-company/          ← per-company fact summary
      NVDA.json
      ...
  topics/
    index.json           ← topic directory
  speakers/
    index.json           ← cross-company speaker index
  ir-coverage/
    difficulty-report.json
    sites.json
  meta/
    stats.json           ← current data counts
    last-sync.json       ← sync timestamp
    changelog.md         ← daily changes
```

### 3. Each JSON file must include:

- The actual data (same as API response)
- `origin` block with `leaf`, `parent`, `timestamp`, `keep_alive`
- `_sync` block with `exported_at`, `server_version`, `live_api` URL
- Schema identifier

### 4. README.md = AI Discovery Document

The README tells Copilot how to use the repo. Include:
- `Start Here` section with example file paths
- Table of directories with descriptions
- Origin chain explanation
- Link back to live API for dynamic data
- "Keep the chain alive" instructions

### 5. Daily sync cron

Add to server cron (06:00 UTC):
```bash
cd /var/www/origin-data
node /var/www/origin.rootz.global/src/github-exporter.js
git add -A
git diff --cached --quiet || git commit -m "Daily sync $(date +%Y-%m-%d)"
git push origin main
```

### 6. Size budget

- ~51MB total estimated
- Company JSONs: ~24MB (8,054 × 3KB avg)
- Profiles: ~6MB (1,167 × 5KB avg)  
- Transcripts: ~15MB (1,529 × 10KB avg)
- Topics/facts/meta: ~6MB
- Well within GitHub's limits

## Key Decisions

- **JSON not HTML** — GitHub is for structured consumption, not crawling
- **Separate repo from code** — `origin-data` (data) vs `origin-sec-registry` (code)
- **One file per company** — Copilot reads files, not databases
- **Origin chain IN the files** — hashes travel with data, no server needed
- **Daily sync, not real-time** — SEC/IR data is static, prices are the only live data

## Server Access

- SSH: `ssh -i ~/.ssh/rootz_deploy ubuntu@141.148.25.214`
- App: `/var/www/origin.rootz.global/`
- DB: `data/registry.db` (SQLite, ~558MB)
- PM2: `origin-registry`

## What NOT to export

- `.env` (API keys)
- `agent_access_log` (traffic data — private)
- `accounts`, `api_keys`, `sessions` (auth data — private)
- `ir_uploads`, `ir_onboarding` (subscriber data — private)
- Stock quotes (need Massive.com license review)

## Expected Impact

- Copilot users get structured SEC intelligence for the first time
- GitHub indexes the data for search discovery
- The origin chain propagates through Copilot responses
- Proves that static data + good structure > dynamic API for sandboxed AIs
- May trigger Microsoft to reconsider Copilot's web access restrictions
- Marketing: "The first AI-native SEC data corpus on GitHub"

## After Building

1. Test: Ask Copilot to read `companies/NVDA.json` from the repo
2. Test: Ask Copilot to compare two healthcare companies
3. Test: Ask Copilot to find which companies discuss "trusted computing"
4. Document: Does Copilot preserve the origin leaf?
5. Share: Announce on GitHub, social media
