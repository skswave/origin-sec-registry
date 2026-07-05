# Origin SEC Registry — Build Instructions

## Quick Start
```bash
cd sec-registry
npm install
node src/seed-wave.js          # Create Wave Systems first entry
node src/puller.js sample      # Pull 25 sample companies
node src/puller.js all         # Pull all 8,000+ companies
node src/extractor.js --top25  # Extract Fortune 500 profiles (needs .env with ANTHROPIC_API_KEY)
node src/server.js             # Start API server (port 3300 default)
```

## Transcript Pipeline (local, $0 AI cost)
```bash
npm run download-ir NVDA       # Scrape NVIDIA IR site (Puppeteer + Chrome)
npm run download-ir            # Scrape all configured companies
npm run transcripts            # Parse all unprocessed PDFs into facts/speakers/topics
npm run transcripts NVDA       # Parse specific ticker
npm run transcripts -- --reparse NVDA  # Re-extract existing
```

## Fortune 500 Builder
```bash
npm run f500:discover          # Auto-discover IR sites (~5 min)
npm run f500:batch             # Scrape next 25 + parse
npm run f500:status            # Coverage report
```

## Deploy to Server
```bash
# Deploy code
scp -i ~/.ssh/rootz_deploy src/* ubuntu@141.148.25.214:/var/www/origin.rootz.global/src/
ssh -i ~/.ssh/rootz_deploy ubuntu@141.148.25.214 "pm2 restart origin-registry"

# Deploy transcript data (export from local, import on server)
# IMPORTANT: Server DB has AI profiles that local may not — NEVER overwrite entire DB
# Always export/import specific tables via SQL
```

## Key Rules
- SSH key: always use `rootz_deploy` (passwordless), NOT `rootz_server` (passphrase)
- Stop PM2 before overwriting database: `pm2 stop origin-registry` then scp then `pm2 start`
- SEC rate limit: 10 req/sec max, we use 8 req/sec
- API keys: in `.env` file, never in git or chat
- Serve HTML to AI web fetchers (claudebot, gptbot), JSON to API clients (curl, scripts)

## Multi-Session Coordination
**Multiple Claude sessions may work on this project simultaneously.**

### Before making changes:
1. Read `AI_CONTEXT.md` for current state
2. Read this file for build rules
3. Check server state: `ssh ... "pm2 status origin-registry"`
4. Check server profile count before deploying

### Data authority:
- **Server is authoritative for:** AI profiles (companies.summary), filings, agent_access_log
- **Local is authoritative for:** transcripts, transcript_facts, transcript_speakers, ir_site_registry
- **Never overwrite the server DB** — always merge via SQL export/import

### Deploy transcript data to server:
```bash
# 1. Export from local
node --input-type=module -e "... export SQL ..."

# 2. Upload
scp -i ~/.ssh/rootz_deploy data/transcript-export.sql ubuntu@141.148.25.214:/var/www/origin.rootz.global/data/

# 3. Import on server (DELETE children first to avoid FK errors)
ssh ... "node -e '
  db.exec(\"DELETE FROM transcript_facts; DELETE FROM transcript_qa; DELETE FROM transcript_speakers; DELETE FROM transcripts;\");
  // then import SQL
'"

# 4. Restart
ssh ... "pm2 restart origin-registry"
```

### What NOT to do:
- Don't `scp data/registry.db` to server (overwrites profiles + access log)
- Don't run extractor.js locally (server has the API key and richer DB)
- Don't delete ir_site_registry entries (it's the persistent IR memory)
- Don't push .env, data/registry.db, or data/ir/ to git

### What's private (don't commit to git):
- `.env` (API keys)
- `data/registry.db` (full database)
- `data/ir/` (downloaded transcripts, press releases, identity snapshots)
- `data/fortune500.json` (IR discovery results)
- `src/ir-manual-sites.js` (manual IR URL overrides)

### What's public (safe to commit):
- `src/server.js`, `src/db.js`, `src/mcp-server.js` (core platform)
- `src/puller.js`, `src/extractor.js` (SEC pipeline)
- `src/transcript-parser.js` (fact extraction)
- `AI_CONTEXT.md`, `CLAUDE.md`, `README.md`
- `server.json` (MCP registry manifest)

## Filing Extraction
```bash
node src/filing-puller.js NVDA                    # Pull latest 10-K for one ticker
node src/filing-puller.js NVDA --8k               # Pull latest 8-K
node src/filing-puller.js --batch 50 --form 8-K   # Batch extract 8-Ks
node src/filing-puller.js --all --batch-size 100   # All form types sequentially
node src/filing-puller.js --quality-check 25       # Quality audit
node src/filing-puller.js --verify                 # Verify stored filings
node src/filing-puller.js --status                 # Coverage stats
```

## Signal Scanning
```bash
node src/filing-signals.js --scan                  # Scan all filings for signals
node src/filing-signals.js --search capex_increase # Search by signal type
node src/filing-signals.js --sleepers              # Multi-signal companies
node src/filing-signals.js --company NVDA          # Signals for one company
```

## Auth & Stripe
```bash
# Auth routes: /auth/login, /auth/signup, /auth/verify, /auth/logout
# Dashboard: /dashboard (connect AIs, manage keys)
# Stripe: /dashboard/subscribe, /api/stripe/webhook, /api/stripe/portal
# Signing: POST /api/sign (content + parent_leaf + API key → signed leaf)
```

## Deploy to Server
```bash
# Deploy code
scp -i ~/.ssh/rootz_deploy src/* ubuntu@141.148.25.214:/var/www/origin.rootz.global/src/
ssh -i ~/.ssh/rootz_deploy ubuntu@141.148.25.214 "pm2 restart origin-registry --update-env"

# Rebuild static pages
ssh ... "cd /var/www/origin.rootz.global && node src/static-builder.js --all"

# Check status
ssh ... "pm2 logs origin-registry --lines 10 --nostream"
```

## MCP Testing
```bash
# Local stdio test
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | node src/mcp-server.js

# Remote HTTP test
curl -X POST https://origin.rootz.global/mcp -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"origin_company","arguments":{"ticker":"AAPL"}}}'
```

## Signing Test
```bash
curl -X POST https://origin.rootz.global/api/sign \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: YOUR_KEY" \
  -d '{"content":"Analysis text here","parent_leaf":"origin_leaf_from_api"}'
```
