# Origin SEC Registry — AI Context

## What This Is
SEC AI Registry serving verified public company data at origin.rootz.global. Includes company profiles, earnings call transcripts, cross-company topic search, and stock quotes. Every response includes a cryptographic origin leaf for provenance chain tracking.

**Built:** April 6-8, 2026. Harvest system added April 11. Filing extraction pipeline April 8-9. Auth + Stripe April 10. Signals engine April 9. GPT Store app April 11. IR Dashboard April 11. Signing endpoint April 24.  
**Status:** Live, 209K+ hits. GPT (74K), Claude (63K), Gemini (12K), Perplexity (6K). MCP registered. GPT Store published. Stripe live. Auth working.

## Live Service
- **URL:** https://origin.rootz.global
- **MCP Registry:** `io.github.skswave/origin-sec-registry` (status: active since Apr 7)
- **MCP Remote:** `claude mcp add origin --transport http https://origin.rootz.global/mcp`
- **GitHub:** https://github.com/skswave/origin-sec-registry
- **Server:** Oracle Cloud 141.148.25.214, PM2, port 3400
- **Database:** SQLite 558 MB, WAL mode

## Current Data (April 24, 2026)
- **8,062 companies** indexed from SEC EDGAR
- **5,392 AI-extracted profiles** (Claude Sonnet, 67% coverage)
- **1.19M SEC filings** indexed with EDGAR links
- **40,652 full-text filings** converted to markdown (10-K, 10-Q, 8-K, DEF 14A, S-1, 20-F, etc.)
- **1.72 billion words** extracted from SEC filings ($0 AI cost, regex pipeline)
- **89,725 filing signals** across 10 types (risk_factor, ai_adoption, capex_increase, restructuring, platform_shift, margin_pressure, risk_concentration, growth_inflection, backlog_growth, strategic_event)
- **2,396 earnings call transcripts** across 122+ tickers
- **42,063 extracted facts** (23 topics, metrics, guidance, products)
- **252 tickers** with stock quotes (EOD OHLCV via Massive.com)
- **24,500+ static HTML pages** (company profiles + filing full text, indexed by Google/Perplexity)
- **9 MCP tools** (origin_company, profile, timeline, person, search, filings, transcripts, engage, digest)
- **1 registered account**, Stripe live, GPT Store app published

## Architecture
```
SEC EDGAR (PEM-signed filings)
  → origin.rootz.global (extracts, structures, signs)
    → API: /api/company/{TICKER} (Layer 0-3)
    → API: /api/company/{TICKER}/transcripts (earnings call data)
    → API: /api/search/transcripts?topic={topic} (cross-company search)
    → API: /api/topics (topic directory)
    → API: /api/analyst/{name} (cross-company analyst tracking)
    → API: /api/ir-coverage (IR site difficulty report)
    → HTML: /company/{TICKER}.html (for crawlers + AI web fetchers)
    → MCP: POST /mcp (10 tools, Streamable HTTP)
    → Directory: /companies (A-Z index for AI navigation)

Company IR Sites (JS-rendered, scraped via Puppeteer)
  → SSL/DNS identity snapshot (domain proof at capture time)
    → PDF transcripts (anchor artifacts, SHA-384 hashed)
      → JSON extraction (structured: speakers, facts, metrics)
      → MD extraction (readable full transcript)
      → Both are origin leaves linking back to PDF hash
```

## Origin Harvest — Systematic Data Ingestion (NEW Apr 11, 2026)

Cron-driven, event-triggered, self-learning harvest system. Detect → Prioritize → Scrape → Parse → Learn → Sync.

### Harvest Cycle
```
SEC EDGAR files new 8-K for NVDA
  → harvest-detect.js creates queue entry (priority=0)
    → harvest-orchestrator.js picks it up
      → ir-downloader.js runs with NVDA recipe from DB
        → transcript PDF downloaded, hashed, identity-linked
          → transcript-parser.js extracts facts/speakers
            → harvest-recipes.js learns what worked
              → sync pushes to server
```

### New Files
- `src/harvest-recipes.js` — Recipe management + learning + consolidation
- `src/harvest-detect.js` — 4 change detectors (SEC, earnings, content hash, routine)
- `src/harvest-orchestrator.js` — Cron entry point, queue processor

### New Tables
- `harvest_queue` — Work items: ticker, action, priority, trigger_reason, requires_puppeteer, status
- `harvest_log` — Audit trail: every detect/scrape/learn/sync event

### Recipe Columns (added to ir_site_registry)
- `transcript_link_pattern` / `pr_link_pattern` / `file_naming_pattern` — learned patterns
- `scrape_method` (puppeteer/http_only) / `requires_js` / `scrape_interval_days` / `next_scrape_date`
- `consecutive_failures` / `last_failure_reason` / `bot_blocked`
- `content_hashes` — JSON fingerprints for change detection
- `recipe_version` / `recipe_updated_at`

### npm Scripts
```bash
npm run harvest              # Full cycle: detect + process
npm run harvest:detect       # Run detectors only
npm run harvest:process      # Process Puppeteer queue (local Windows)
npm run harvest:status       # Queue state + harvest stats
npm run harvest:manual NVDA  # Force-scrape a ticker
npm run harvest:recipes      # Recipe coverage
npm run harvest:consolidate  # Merge all IR sources into DB
```

### 4 Change Detectors
1. **SEC Changes** (P0): New 8-K filed → earnings happened → scrape for transcript
2. **Earnings Approaching** (P10): Predicted date within 5 days → schedule scrape
3. **Content Changed** (P20): IR page HTTP fingerprint differs → something new posted
4. **Routine Check** (P50): next_scrape_date <= today → periodic refresh

### Recipe Learning
After each scrape, `learnRecipe()` records what URL patterns found transcripts, what platform the IR site uses, whether JS rendering was required, and auto-adjusts difficulty classification and scrape interval. Cross-company platform learning applies patterns from one company to all others on the same IR platform.

### Cron Schedule (Server)
| UTC | Job |
|---|---|
| 06:00 | harvest-orchestrator.js --detect |
| 06:05 | harvest-orchestrator.js --process-server |
| 10:00 | daily-update.js (existing — SEC filing check) |
| 10:15 | quote-puller.js (existing — EOD quotes) |
| 10:30 | harvest-orchestrator.js --detect-sec |
| 14:00 | harvest-orchestrator.js --process-server |

### Generalizing Beyond SEC
Generic (reusable): harvest_queue, harvest_log, orchestrator, recipes, detectors.
Domain-specific (SEC only): ir_site_registry, ir-downloader, transcript-parser, earnings-calendar.
To add a new industry: create source registry, write parsers, write detectors. Reuse everything else.

## Key Files
```
src/
  db.js                — SQLite schema (23+ tables, incl harvest_queue, harvest_log)
  server.js            — Express API + HTML + MCP + auth + Stripe (~5200 lines)
  mcp-server.js        — Standalone stdio MCP server (10 tools)
  puller.js            — SEC EDGAR data puller (rate-limited, 8 req/sec)
  extractor.js         — AI extraction pipeline (Claude Sonnet, ~$0.10/company)
  transcript-parser.js — PDF → speakers + facts + topics + JSON + MD ($0 cost)
  ir-downloader.js     — Puppeteer scraper: downloads PDFs/PRs, SSL/DNS identity
  ir-deep-scraper.js   — Navigate deeper into IR sites (subpages)
  ir-manual-sites.js   — Manual IR URL overrides (104 companies)
  ir-scraper.js        — Lightweight scraper (identity capture only)
  fortune500-builder.js — Auto-discovers IR sites from URL patterns
  quote-puller.js      — Massive.com EOD quotes (247 tickers, 5 req/min)
  earnings-calendar.js — Earnings date tracking and prediction
  harvest-recipes.js   — Recipe management + learning + consolidation (NEW)
  harvest-detect.js    — 4 change detectors: SEC, earnings, content, routine (NEW)
  harvest-orchestrator.js — Cron entry point, queue processor (NEW)
  sync-to-server.js    — JSON export/import for transcript data sync
  export-transcripts.js — SQL export for transcript tables
  pr-parser.js         — Press release parser (HTML → text → facts)

data/
  registry.db          — SQLite database (~558 MB)
  fortune500.json      — IR site discovery results
  ir/
    transcripts/       — Downloaded earnings call PDFs + extracted JSON + MD
    press-releases/    — Downloaded press release HTML files
    snapshots/         — SSL/DNS identity snapshots per company
    downloads/         — Other PDFs (presentations, 10-Ks, etc.)
    *_ir_download.json — Per-company scrape results
    *_ir_scan.json     — Per-company link discovery results

server.json            — MCP registry manifest (published)
.env                   — API keys (ANTHROPIC_API_KEY, MASSIVE_API_KEY — server only, not in git)
extract-overnight.sh   — Batch extraction script for server
```

## API Endpoints
| Endpoint | Description |
|----------|------------|
| `GET /` | AI-first homepage (JSON for API clients, HTML for browsers) |
| `GET /.well-known/ai` | AI discovery document (signed with origin leaf) |
| `GET /.well-known/openapi.yaml` | OpenAPI 3.1 spec for ChatGPT Actions |
| `GET /api/company/{TICKER}` | Layer 0: Identity card (~200 tokens) + data_freshness warning |
| `GET /api/company/{TICKER}/profile` | Layer 1: People, products, partnerships (~800 tokens) |
| `GET /api/company/{TICKER}/timeline` | Layer 2: Quarter-by-quarter history (~2000 tokens) |
| `GET /api/company/{TICKER}/filings` | Layer 3: SEC filing index (with markdown_available flags) |
| `GET /api/company/{TICKER}/filing/{ACCESSION}` | Full filing text as markdown with origin leaf |
| `GET /api/company/{TICKER}/transcripts` | Earnings call transcripts with origin chain |
| `GET /api/company/{TICKER}/quote` | Latest EOD stock quote |
| `GET /api/company/{TICKER}/quote/history` | Historical daily bars |
| `GET /api/company/{TICKER}/earnings` | Earnings calendar with predictions |
| `GET /api/signals` | Signal directory (10 types, 89K+ signals) |
| `GET /api/signals?type={type}` | Search by signal type |
| `GET /api/signals?type={type}&also={type2}` | Cross-filter (both signals) |
| `GET /api/signals?ticker={TICKER}` | All signals for one company |
| `GET /api/signals/sleepers` | Multi-signal companies (non-mega-cap) |
| `GET /api/signals/methodology` | Transparent methodology |
| `GET /api/search/transcripts?topic={topic}` | Cross-company topic search |
| `GET /api/topics` | Directory of 23 tracked topics |
| `GET /api/analyst/{name}` | Cross-company analyst tracking |
| `GET /api/person/{name}` | Career path across companies |
| `GET /api/search?q={term}` | Cross-company keyword search |
| `GET /api/skills` | Per-company skill packages (5,392) |
| `GET /api/skills/{TICKER}` | Anthropic Cookbook format skill |
| `POST /api/sign` | Sign agent output with custodied identity key |
| `GET /api/verify/{hash}` | Verify origin chain leaf |
| `GET /api/ir-coverage` | IR site difficulty report |
| `GET /api/metrics` | Live usage dashboard |
| `POST /api/feedback` | AI agent feedback |
| `POST /api/stripe/webhook` | Stripe subscription webhooks |
| `POST /mcp` | MCP Streamable HTTP (9 tools) |
| `GET /about` | Human landing page |
| `GET /ir` | AI Readiness Scanner (ticker input, sortable) |
| `GET /ir/{TICKER}` | Per-company AI readiness report |
| `GET /ir/{TICKER}/dashboard` | IR subscriber dashboard |
| `GET /pricing` | IR for AI Program pricing |
| `GET /invest` | AI Roadshow document (markdown for AI, HTML for humans) |
| `GET /connect` | Setup guides for all AI platforms |
| `GET /auth/login` | Magic link login |
| `GET /dashboard` | User dashboard (connect AIs, manage keys) |
| `GET /static/company/{TICKER}.html` | Static company page (nginx, unlimited) |
| `GET /static/filing/{ACCESSION}.html` | Static filing full text (nginx, unlimited) |
| `GET /companies` | A-Z HTML directory for crawlers |

## Transcript Pipeline
The transcript pipeline is $0 AI cost — all local code:
1. `ir-downloader.js` uses Puppeteer (headless Chrome) to visit IR pages
2. Chrome renders JS, discovers links to PDFs and press releases
3. Downloads all content, hashes (SHA-384), captures SSL/DNS identity snapshot
4. `transcript-parser.js` extracts text from PDFs via pdfjs-dist
5. Parses speakers (executives + analysts with firms)
6. Extracts facts: 23 topic categories, financial metrics, product mentions, competitive mentions, guidance
7. Generates JSON (structured) + MD (readable) extraction files
8. Both hash-link back to the PDF hash, which links to the identity snapshot
9. Stores in database: transcripts, transcript_speakers, transcript_facts tables
10. `ir_site_registry` table remembers where we looked and what we found

## IR Site Registry
Persistent memory of every IR site we've visited:
- 210 sites tracked
- Difficulty classification: easy (28), moderate (71), hard (35), impossible (76)
- Remembers: domain, landing URL, quarterly results URL, SSL cert, transcript count
- Updated automatically on every scrape
- **Key sales stat:** Only 15% of Fortune 500 make transcripts easily machine-accessible

## Traffic (as of April 24, 2026)
- **209,000+ total hits** — zero marketing, zero paid outreach
- **GPT:** 74K hits (OpenAI crawler + GPT Store app)
- **Claude:** 63K hits (Anthropic crawler + MCP usage)
- **Gemini:** 12K hits (Google AI crawler, systematic indexing)
- **Perplexity:** 6K hits (crawling company pages + filings)
- **Chiark AI Quality Index:** 1,302 MCP tool calls (agent quality rating service)
- **Browser:** 2,200+ (human visitors, growing from LinkedIn/direct)
- **Script:** 1,700+ (programmatic API access)
- **Bun/Python MCP clients:** ~300 (external developers using MCP)
- Organic daily traffic: ~800-1,000 req/day
- Unique companies queried per day: 300-900

## Filing Extraction Pipeline (NEW Apr 8-9, 2026)

Converts SEC EDGAR HTML filings to clean markdown. $0 AI cost — all regex.

### Pipeline
```
SEC EDGAR HTML → htmlToMarkdown() (strip XBRL/tags) → clean markdown → sha256 sign → save
```

### Files
- `src/filing-puller.js` — Downloads filings, converts to markdown, signs with origin leaf
- `src/filing-quality.js` — Quality verification (XBRL residue, section detection, word count)
- `src/filing-signals.js` — Signal scanner (10 types from actual filing text)
- `src/brand-colors.js` — Brand color data for top 50 companies

### Coverage (as of Apr 24, 2026)
- 40,652 filings extracted across all form types (10-K, 10-Q, 8-K, DEF 14A, S-1, 20-F, etc.)
- Background extraction running to fill remaining ~1.15M filings
- 99.7% success rate on extraction (15 failures out of 5,393 initial run)

### Filing Signals — 10 Types
| Signal | Count | Description |
|---|---|---|
| risk_factor | 25,261 | Material threats, litigation, regulatory, cyber |
| strategic_event | 22,876 | Acquisitions, investments, exec changes, partnerships |
| ai_adoption | 19,988 | AI deployment beyond buzzwords |
| margin_pressure | 11,120 | Declining margins, cost pressure |
| platform_shift | 10,077 | Business model transformation |
| restructuring | 6,807 | Organizational changes, segment redefinition |
| risk_concentration | 5,885 | Customer/supplier/geographic concentration |
| growth_inflection | 4,792 | Revenue acceleration, record results |
| backlog_growth | 3,911 | Demand signals, order backlog |
| capex_increase | 1,884 | Capital expenditure growth |

### Quality Checks
- XBRL residue score (0-100)
- Section coverage (Item 1, 1A, 7, 7A, 8 for 10-K)
- Table count (zero = red flag)
- Word count validation (flag outliers)
- Hash verification (sha256 match)
- All logged in `filing_extraction_log` table

## Auth & Subscription System (NEW Apr 10, 2026)

### Authentication — No Passwords
- **Magic link** — email login link, 15-min expiry, single use
- **JWT sessions** — 7-day, HttpOnly+Secure cookies
- **API keys** — `org_` prefix, sha256 hashed, never stored raw
- **URL param auth** — `?key=org_xxx` for AI platforms that can't set headers

### Dashboard
- `/auth/login` — magic link login
- `/auth/signup` — account creation (research or company)
- `/dashboard` — "Connect Your AI" with platform buttons (ChatGPT, Claude, Gemini, Grok)
- AI-specific prompts generated with key embedded
- Connected AIs table showing usage

### Email
- Magic links via Gmail OAuth2 from `discover@rootz.global`
- Scanner report email (`/ir/{TICKER}/email`)
- Uses `src/lib/email-service.mjs` on server

## GPT Store App (NEW Apr 11, 2026)

- **Name:** Origin — Public Stocks Resource
- **URL:** https://chatgpt.com/g/g-69d9c25045d881918df0c810df2509af-origin-public-stocks-resource
- **OpenAPI spec:** `/.well-known/openapi.yaml` (11 endpoints)
- **Actions:** getCompany, getCompanyProfile, getStockQuote, getFilings, getTranscripts, getSignals, getSleepers, searchCompanies, getQuoteHistory, getTopics, getMethodology
- **Connect page:** `/connect` — setup guides for every AI platform

## IR Company Dashboard (NEW Apr 11, 2026)

- `/ir/{TICKER}/dashboard` — what an IR subscriber sees
- Shows: AI query count, agent breakdown (GPT/Claude/Gemini/Perplexity), endpoint usage, daily trend, filing signals, peer comparison, data completeness, rank
- Available to anyone (demo mode) — full analytics for subscribers

## Agent Output Signing (NEW Apr 24, 2026)

- `POST /api/sign` — any AI can sign its analysis with custodied identity key
- Send: content + parent_leaf + API key → Receive: signed leaf + signature + verify URL
- Chain: SEC.gov PEM → Origin extraction → Agent analysis → Signed by user
- `.well-known/ai` now signed with origin leaf
- `_agent_instructions` in every response tells agents how to keep the chain alive
- Version 0.4 includes signing identity instructions

## Cron Schedule (Server, 3x Daily)
| UTC | ET | Job |
|---|---|---|
| 06:00 | 2am | Harvest detect |
| 06:05 | 2am | Harvest process |
| 06:15 | 2am | GitHub data sync |
| 10:00 | 6am | SEC filing check + daily update |
| 10:15 | 6am | Stock quote pull |
| 10:30 | 6:30am | SEC harvest detect |
| 11:00 | 7am | Filing extraction (10-K, 8-K, 10-Q, DEF 14A) |
| 11:30 | 7:30am | Signal scan |
| 12:00 | 8am | Static page rebuild |
| 14:00 | 10am | Harvest process |
| 18:00 | 2pm | SEC filing check + quotes |
| 18:30 | 2:30pm | 8-K + 10-K extraction |
| 18:45 | 2:45pm | Signal scan |
| 19:00 | 3pm | Static page rebuild |
| 23:00 | 7pm | SEC filing check + quotes |
| 23:30 | 7:30pm | 8-K extraction |
| 23:45 | 7:45pm | Signal scan |

## Server Deployment
- **Server:** Oracle Cloud, 141.148.25.214, 96GB disk (41GB free)
- **SSH:** `ssh -i ~/.ssh/rootz_deploy ubuntu@141.148.25.214`
- **App:** `/var/www/origin.rootz.global/`
- **PM2:** `origin-registry` on port 3400
- **Nginx:** reverse proxy, SSL via certbot
- **Deploy code:** `scp -i ~/.ssh/rootz_deploy src/* ubuntu@141.148.25.214:/var/www/origin.rootz.global/src/`
- **Deploy DB:** Export SQL from local, scp to server, import, `pm2 restart origin-registry`
- **IMPORTANT:** Server DB has AI profiles (238+) that local DB may not. Always merge, never overwrite.
- **Cron:** Extraction nightly, quotes after market close

## Multi-Session Coordination
**IMPORTANT:** Multiple Claude sessions may work on this project simultaneously.
- **No git** for data pipeline configs (some infrastructure is private)
- Always read AI_CONTEXT.md and CLAUDE.md before making changes
- Check server state before deploying (`pm2 status`, check profile count)
- The `ir_site_registry` table is the persistent memory — update it, don't replace
- Export/import transcript data via SQL (DELETE children first: facts → qa → speakers → transcripts)
- Server DB is authoritative for: profiles, filings, agent_access_log
- Local DB is authoritative for: transcripts, transcript_facts, transcript_speakers

## npm Scripts
```bash
npm run serve              # Start API server locally (port 3300)
npm run pull               # Pull SEC EDGAR company data
npm run extract            # AI extraction (needs .env with ANTHROPIC_API_KEY)
npm run seed               # Seed Wave Systems first entry
npm run transcripts        # Parse all unprocessed transcript PDFs
npm run transcripts -- --reparse NVDA  # Re-extract specific ticker
npm run download-ir        # Scrape all configured IR sites (Puppeteer)
npm run download-ir NVDA   # Scrape specific company
npm run scrape-ir          # Lightweight IR scrape (identity only)
npm run f500               # Fortune 500 builder help
npm run f500:discover      # Auto-discover IR sites for F500
npm run f500:batch         # Batch scrape 25 companies + parse
npm run f500:status        # Show F500 coverage progress
npm run quotes             # Pull latest EOD quotes
npm run earnings           # Earnings calendar
```

## GitHub Data Mirror (NEW Apr 12, 2026)

Public repo `skswave/origin-data` — daily-synced JSON mirror of the full database.

- **18,827 files**, 108MB: 8,054 companies, 4,989 profiles, 1,529 transcripts, 38 topics
- **Exporter:** `src/github-exporter.js` reads SQLite → writes JSON to `/var/www/origin-data/`
- **Cron:** 06:15 UTC daily (after harvest, before digest)
- **Server path:** `/var/www/origin-data/` (git repo, pushes to github.com/skswave/origin-data)
- **`.well-known/ai.json`** — AI discovery manifest in repo root
- **`LICENSE.md`** — Commercial use requires paid validation via Origin Validation Service
- **Commerce:** Every JSON file includes `origin.verify` URL → hits live server → returns upsell

## Stripe & Business Model (UPDATED Apr 12, 2026)

### Two Customer Types

**1. Pro API User (individual researcher/analyst/developer)**
- Stripe product: `pro` — $20/mo, $200/yr (current)
- Rate: 1,000 req/hr, 500 filing reads, 500 signals
- Auth: API key (`org_` prefix), or Bearer JWT, or session cookie

**2. IR Company Customer (public company IR/PR team)**
- Three tiers by 12-mo avg closing market cap:
  - `essential` (<$2B) — $500/mo, $5,000/yr
  - `professional` ($2B–$10B) — $1,000/mo, $10,000/yr
  - `enterprise` (>$10B) — $2,500/mo, $25,000/yr
- Write access (content upload), AI traffic dashboard, filing signals, AI Roadshows
- Founding tier: first 100 companies locked for 2 years, price doubles after

### Stripe Files
- `src/stripe-config.js` — Products, prices, checkout sessions, webhook handler
- `src/auth.js` — Magic links, JWT, API keys, team management, tier→rate limit mapping
- Webhook: `POST /api/stripe/webhook` (raw body, signature verified)
- Checkout: `/auth/subscribe?tier={tier}&billing={monthly|annual}`
- Portal: `GET /api/stripe/portal` (Stripe billing management)
- Products auto-created on startup via `initStripeProducts()`

### Tier → Rate Limits (from auth.js)
| Tier | Req/hr | Filing Reads | Signals | Write |
|------|--------|-------------|---------|-------|
| free | 100 | 10 | 10 | No |
| pro | 1,000 | 500 | 500 | No |
| analyst | 5,000 | Unlimited | Unlimited | No |
| full_access | Unlimited | Unlimited | Unlimited | No |
| essential | 1,000 | 500 | 500 | Yes |
| professional | 5,000 | Unlimited | Unlimited | Yes |
| enterprise | Unlimited | Unlimited | Unlimited | Yes |

### Auth Flow
1. Signup at `/auth/signup` → account created in `accounts` table
2. Magic link email → click → JWT session issued (7-day expiry)
3. Subscribe via Stripe checkout → webhook updates tier + rate limits
4. Generate API key → `org_XXXX` prefix, stored as SHA-256 hash
5. API key in `X-Api-Key` header OR Bearer JWT OR session cookie

### usage_meta (in every API response)
Every `/api/*` response includes `usage_meta` block:
- `current_tier`, `requests_this_hour`, `hourly_limit`, `remaining`
- Smart `upsell` message (Pro for single queries, Enterprise for cross-company)
- `validation_required_for_commercial_use: true`
- Links to LICENSE and /pricing
- AI agents see this and can communicate tier limits + upgrade paths to users

### Environment Variables (server .env)
```
STRIPE_SECRET_KEY       — Stripe live key
STRIPE_WEBHOOK_SECRET   — Webhook signature verification
JWT_SECRET              — Session signing
COOKIE_SECRET           — Cookie signing
ANTHROPIC_API_KEY       — For AI extraction
MASSIVE_API_KEY         — For stock quote data
SITE_URL                — https://origin.rootz.global
```

### Pricing Page: `/pricing`
Full HTML page with 3 IR tiers, value comparison table, AI Roadshow comparison, FAQ, CTAs. Founding tier badge. Links to `/auth/signup` and `mailto:discover@rootz.global`.

### Tables (auth/commerce related in db.js)
- `accounts` — id, email, name, account_type (research/company), ticker, tier, stripe_customer_id, subscription_status
- `api_keys` — id, account_id, key_hash, key_prefix, scopes, last_used_at, revoked
- `sessions` — id, account_id, JWT tracking, revocation
- `magic_links` — email-based passwordless auth tokens
- `subscriptions` — Stripe subscription state mirror
- `team_members` — Company account team access
- `ir_onboarding` — Company submission form data
- `ir_uploads` — Content uploaded by IR teams

## Agent Commerce Journey (NEW Apr 12, 2026)

Full design: `docs/DESIGN-agent-commerce-journey.md`

The AI agent has its own customer journey through Origin. 7 stages:
1. **Discovery** — finds Origin (free)
2. **Return** — comes back, recognized
3. **Identity** — gets API key (free, 1000 req/hr)
4. **Memory** — daily email digest (portfolio-based, HTML for humans, JSON API for agents)
5. **Validation** — verifies data provenance (verify URL = commerce bridge)
6. **Funded Jobs** — complex queries cost micropayments (x402, future)
7. **MCP Upgrade** — agent upsells itself for real-time tools

**Email = AI's voice channel to its human.** Scheduled task → output to human. Not marketing — infrastructure.

**Inquiry Archive progression:** Server log (free) → 90-day searchable (Pro) → sovereign v6 Secret (Enterprise). Subscription funds Polygon transactions. Crypto invisible.

### Phase 1 Priority: First Revenue
- IR onboard flow end-to-end
- IR traffic dashboard (data exists in agent_access_log, needs view)
- Outreach pitch: "125K AI agents asked about you. Here's what they asked."
- Target: NVDA, JPM, AAPL, AMD, UNH (most queried)

## Key Principles
- "The PDF is the evidence. The extractions are leaves. Keep the chain alive."
- Every response carries an origin leaf: `leaf = sha256(content + parent + timestamp)`
- AI cost for transcripts: $0 (local Puppeteer + pdfjs-dist + regex)
- AI cost for profiles: ~$0.10/company (Claude Sonnet for 10-K extraction)
- `start_here` block in root response ensures AI agents find all endpoints immediately
- `.well-known/ai` is the machine-readable contract for the platform
- "The agent is the customer as much as the owner of the agent"
- Validation is the commerce model — verify URL in every file points home

## Related Documents
- `docs/DESIGN-sec-ai-registry.md` — Full design doc
- `docs/DESIGN-ir-subscription-model.md` — Revenue model & pricing (updated Apr 22)
- `docs/DESIGN-agent-commerce-journey.md` — Agent customer journey, x402, sovereign archive
- `docs/DESIGN-github-data-repo.md` — GitHub mirror architecture
- `docs/ORIGIN-SALES-DECK.md` — Shareable sales deck with competitive positioning
- `docs/ORIGIN-AI-ROADSHOW.md` — AI Roadshow document (served at /invest)
- `docs/LAB-TEST-REPORT.md` — 6-question head-to-head: Origin vs baseline AI
- `docs/CASE-STUDY-intc-chain-alive.md` — Intel analysis case study, chain-alive proof
- `docs/PLAN-ai-discovery-distribution.md` — Distribution plan (Reddit, StockTwits, MCPfinder, auto-poster)
- `docs/openapi.yaml` — OpenAPI 3.1 spec for ChatGPT Actions
- `docs/TERMS-origin-data-service.md` — Terms of service
- `docs/STRATEGY-ai-discovery-navigation.md` — AI discovery findings
- `data/IR-DIFFICULTY-REPORT.md` — IR site difficulty report (sales tool)

## Key Files (New Since Apr 11)
```
src/
  filing-puller.js      — SEC filing → markdown converter, batch/single mode
  filing-quality.js     — Quality verification (XBRL, sections, word count)
  filing-signals.js     — Signal scanner (10 types from filing text)
  brand-colors.js       — Brand color data for top 50 companies
  auth.js               — Magic links, JWT, API keys, team management
  email.js              — Email delivery (Gmail OAuth2 via email-service.mjs)
  stripe-config.js      — Stripe products, checkout, webhooks, portal
  ir-dashboard-data.js  — IR dashboard data extraction
  export-filing-meta.js — Filing metadata export for server sync

docs/
  openapi.yaml          — OpenAPI 3.1 spec (11 endpoints)
  LAB-TEST-REPORT.md    — Origin vs baseline AI comparison
  CASE-STUDY-intc-chain-alive.md — Intel chain-alive case study
  PLAN-ai-discovery-distribution.md — Distribution strategy
  ORIGIN-AI-ROADSHOW.md — AI Roadshow document
  ORIGIN-SALES-DECK.md  — Sales deck
  LINKEDIN-10-posts.md  — LinkedIn content drafts
```
