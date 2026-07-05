# Origin SEC Registry — Git & Backup Strategy

## Current Problem
- ONE copy of the database on ONE Oracle Cloud instance
- Code deployed via scp, no version control on server
- Multiple Claude sessions making direct changes
- No disaster recovery plan
- Mix of public code and private infrastructure data

## Git Repository Architecture

### Repo 1: `origin-sec-registry` (PUBLIC — already exists on GitHub)
**Purpose:** Open source platform code that others can run
**What goes in:**
- `src/server.js` — Express API
- `src/db.js` — Schema
- `src/mcp-server.js` — MCP server
- `src/puller.js` — SEC EDGAR puller
- `src/extractor.js` — AI extraction pipeline
- `src/transcript-parser.js` — Transcript fact extraction
- `src/pr-parser.js` — Press release parser
- `src/filing-fact-extractor.js` — Filing fact extraction
- `server.json` — MCP registry manifest
- `AI_CONTEXT.md`, `CLAUDE.md`, `README.md`
- `package.json` (without API keys)
- `docs/` — Design docs, strategy docs

**What does NOT go in:**
- `.env` (API keys)
- `data/` (database, raw filings, transcripts, press releases)
- `src/ir-manual-sites.js` (private IR URL intelligence)
- `src/ir-deep-scraper.js` (scraping strategy)
- `data/fortune500.json` (discovery results)
- `backups/`

### Repo 2: `origin-server-config` (PRIVATE)
**Purpose:** Server deployment configs, IR intelligence, operational data
**What goes in:**
- `src/ir-manual-sites.js` — Manual IR URL overrides (competitive intelligence)
- `src/ir-downloader.js` — Puppeteer scraper configs
- `src/ir-deep-scraper.js` — Deep scraping logic
- `src/fortune500-builder.js` — F500 ticker list + discovery
- `src/earnings-calendar.js` — Earnings tracking
- `src/quote-puller.js` — Stock quote pipeline
- `nginx/origin.conf` — Nginx configuration
- `pm2/ecosystem.config.js` — PM2 deployment config
- `cron/` — Cron job configurations
- `data/fortune500.json` — IR discovery results
- `data/ir-difficulty-report.json` — IR difficulty intelligence
- `data/IR-DIFFICULTY-REPORT.md` — Sales document
- `.env.example` — Template for API keys (not actual keys)

**What does NOT go in:**
- `.env` (actual API keys — never in any repo)
- `data/registry.db` (too large for git, use backup system)
- `data/raw/` (10-K filing text)
- `data/ir/transcripts/` (downloaded PDFs)
- `data/ir/press-releases/` (downloaded HTML)
- `backups/`

## Backup Architecture

### Tier 1: Daily Database Backup (IMPLEMENTED)
- Cron job at 4am UTC: `backup.sh`
- Uses `better-sqlite3` `.backup()` method (safe with WAL mode)
- Compresses with gzip (~50% compression on SQLite)
- Keeps 7 daily backups, rotates older
- Location: `/var/www/origin.rootz.global/data/backups/`

### Tier 2: Off-Server Backup (IMPLEMENT THIS WEEK)
- Daily rsync or scp of compressed backup to local machine
- OneDrive syncs local → cloud automatically
- Path: `sec-registry/backups/registry-YYYYMMDD.db.gz`
- This gives: Server → Local → OneDrive (3 copies)

### Tier 3: Oracle Object Storage (IMPLEMENT THIS MONTH)
- Oracle Cloud includes free Object Storage
- Upload daily backup via Oracle CLI: `oci os object put`
- Keeps 30 days of backups in cloud storage
- Survives instance termination

### What each backup contains
| Data | In DB | In backup | Recovery time |
|------|-------|-----------|---------------|
| 8,062 companies | ✓ | ✓ | Instant |
| 1,019+ AI profiles | ✓ | ✓ | Instant |
| 30K+ facts | ✓ | ✓ | Instant |
| 1.19M filings index | ✓ | ✓ | Instant |
| Agent access log | ✓ | ✓ | Instant |
| IR site registry | ✓ | ✓ | Instant |
| Raw 10-K text files | NOT in DB | NOT backed up | Re-download from SEC (~hours) |
| Transcript PDFs | NOT in DB | NOT backed up | Re-scrape IR sites (~hours) |
| Press release HTML | NOT in DB | NOT backed up | Re-scrape IR sites (~hours) |

### Disaster Recovery Procedure
1. Spin up new Oracle Cloud instance (or any VPS)
2. Install Node.js 20+, Nginx, PM2, certbot
3. Clone public repo: `git clone https://github.com/skswave/origin-sec-registry`
4. Clone private repo: `git clone [private-url] origin-server-config`
5. Copy private files into project: `cp origin-server-config/src/* src/`
6. Restore latest backup: `cp registry-YYYYMMDD.db data/registry.db`
7. Set up `.env` with API keys
8. `npm install && pm2 start src/server.js --name origin-registry`
9. Configure Nginx + certbot for SSL
10. Update DNS: `origin.rootz.global` → new IP
11. Total recovery time: ~30 minutes if backup is current

## Server Git Workflow
```bash
# On server — initialize git for tracking changes
cd /var/www/origin.rootz.global
git init
git remote add origin [private-repo-url]

# .gitignore on server
cat > .gitignore << 'EOF'
.env
data/registry.db
data/registry.db-wal
data/registry.db-shm
data/raw/
data/ir/
data/backups/
data/logs/
data/static/
node_modules/
*.log
EOF

# Commit and push server state
git add -A
git commit -m "Server state snapshot"
git push origin main
```

## Security Hardening Priority (from audit)
1. **P0 — Now:** Enable rate limiting, fix XSS escaping, fix upload auth, daily backups ✓
2. **P1 — This week:** Add helmet middleware, rotate exposed tokens, input validation
3. **P2 — This month:** Deterministic origin leaves, verification endpoint, Nginx hardening
4. **P3 — Before scaling:** Async DB, log pruning, static HTML pre-rendering
