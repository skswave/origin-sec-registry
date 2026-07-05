# Origin / SEC AI Registry -- Session Recovery

**Use this file to bootstrap a new Claude Code session.**
**Paste the prompt below into a fresh session, or open this file and say "read this and recover context."**

---

## PROMPT -- paste into new session

I need to recover context for the Origin SEC AI Registry project. All previous session JSONL files were deleted by Claude Code (160 sessions, 60K messages lost -- see anthropics/claude-code#48782). But the work survives in local files and the Rootz archive database.

### What is Origin?

Origin (origin.rootz.global) is a public registry of AI-readable company profiles extracted from SEC EDGAR filings. It is the first product application of the Rootz "data with origin" model. Think of it as "a Bloomberg terminal for AI, not for a human" (Steven Sprague, Apr 6 2026).

**Core thesis:** AI models waste 10,000-50,000 tokens scraping noisy web pages for company data. Origin answers the same questions in 200 tokens with cryptographic provenance tracing back to government-signed SEC filings.

**The Trojan Horse:** AI comes for verified company profiles, learns what signed data looks like (PEM = wallet signature), learns what provenance means, learns data wallets exist (SEC filing = Note in a Secret), and leaves knowing Rootz provides the operating system for this pattern. The content teaches the skill. The skill sells the platform.

**"Keep the Chain Alive"** is the deepest design principle: `leaf = hash(content + parent_hash + timestamp)`. Every response carries an origin leaf. When AI cites this data, it should include the leaf as parent, creating an unbroken chain from its output back through Origin to the SEC government signature.

### Read these files FIRST (in this order)

1. **AI_CONTEXT.md** (20KB, comprehensive current state):
   `sec-registry/AI_CONTEXT.md` -- Architecture, all API endpoints, harvest system, MCP tools, Stripe/auth, server deployment, data authority rules, npm scripts. Read the full file.

2. **CLAUDE.md** (4KB, build instructions):
   `sec-registry/CLAUDE.md` -- Quick start, deploy commands, key rules, multi-session coordination.

3. **Design docs in `sec-registry/docs/`:**
   - `DESIGN-agent-commerce-journey.md` (17KB) -- 7-stage agent customer journey, x402 micropayments, sovereign archive
   - `DESIGN-origin-skills.md` (31KB) -- Per-company AI skill packages, server-signed, git-distributed
   - `DESIGN-ir-subscription-model.md` (8KB) -- IR tier pricing ($500-$2,500/mo by market cap)
   - `DESIGN-github-data-repo.md` (10KB) -- GitHub mirror architecture, validation commerce
   - `DESIGN-verification-identity.md` (10KB) -- Verification identity system
   - `TERMS-origin-data-service.md` (11KB) -- Terms of service
   - `RESEARCH-ai-data-discovery-gap.md` (48KB) -- Deep research on AI data discovery failures

4. **Sales and marketing docs in `sec-registry/docs/`:**
   - `ORIGIN-SALES-DECK.md` -- Investor/customer sales deck
   - `ORIGIN-AI-ROADSHOW.md` -- AI Roadshow concept
   - `PITCH-one-pager.md` -- One-page pitch
   - `TARGET-LIST-ir-campaign.md` -- IR outreach target companies
   - `OUTREACH-email-templates.md` -- Email templates for IR teams
   - `LINKEDIN-10-posts.md` -- LinkedIn content
   - `PR-strategy.md` -- PR strategy
   - `VIDEO-script-60sec.md` -- 60-second video script
   - 3 blog posts: `BLOG-saas-replacement-therapy.md`, `BLOG-github-experiment.md`, `BLOG-how-ai-reads-filings.md`

### Key directories

```
sec-registry/                       # Project root
  AI_CONTEXT.md                     # Comprehensive context file (read first)
  CLAUDE.md                         # Build instructions
  README.md                         # Public-facing README (also on GitHub)
  package.json                      # @rootz/sec-registry, Node.js ES modules
  server.json                       # MCP registry manifest (io.github.skswave/origin-sec-registry)
  wellknown-ai.json                 # .well-known/ai discovery document
  origin-data-readme.md             # README template for GitHub data mirror
  publish-blog.js                   # Blog publishing to WordPress
  wiki-payload-blog.json            # Wikipedia payload for blog content
  extract-overnight.sh              # Batch extraction script for server
  overnight-build.sh                # Overnight build script
  .env                              # API keys (ANTHROPIC, MASSIVE, STRIPE, JWT -- NEVER commit)
  
  src/                              # 42 source files, ~1MB total
    server.js         (310KB)       # Express API + HTML + MCP + auth + Stripe (~5200 lines, the monolith)
    db.js             (40KB)        # SQLite schema (23+ tables incl harvest)
    mcp-server.js     (29KB)        # Standalone stdio MCP server (10 tools)
    puller.js         (12KB)        # SEC EDGAR data puller (8 req/sec rate limit)
    extractor.js      (20KB)        # AI extraction pipeline (Claude Sonnet, ~$0.04/co)
    transcript-parser.js (47KB)     # PDF -> speakers + facts + topics ($0 cost)
    ir-downloader.js  (30KB)        # Puppeteer scraper for IR sites
    ir-deep-scraper.js (11KB)       # Deep navigation into IR subpages
    ir-page-extractor.js (13KB)     # IR page content extraction
    ir-scraper.js     (14KB)        # Lightweight IR scrape (identity only)
    ir-manual-sites.js (9KB)        # Manual IR URL overrides (104 companies)
    fortune500-builder.js (15KB)    # Auto-discovers IR sites from URL patterns
    quote-puller.js   (13KB)        # Massive.com EOD quotes (247 tickers, 5 req/min)
    earnings-calendar.js (16KB)     # Earnings date tracking and prediction
    harvest-recipes.js (20KB)       # Recipe management + learning + consolidation
    harvest-detect.js  (11KB)       # 4 change detectors (SEC, earnings, content, routine)
    harvest-orchestrator.js (13KB)  # Cron entry point, queue processor
    discover-all.js   (8KB)         # Full-scale IR site discovery (5,300+ target)
    github-exporter.js (21KB)       # SQLite -> JSON -> git push to skswave/origin-data
    static-builder.js (26KB)        # HTML page generator for crawlers
    filing-fact-extractor.js (10KB) # Extract facts from filings ($0)
    filing-puller.js  (29KB)        # Detailed filing content puller
    filing-signals.js (16KB)        # Filing change signals
    filing-quality.js (7KB)         # Filing quality metrics
    stripe-config.js  (10KB)        # Stripe products, prices, webhooks
    auth.js           (12KB)        # Magic links, JWT, API keys, rate limits
    email.js          (3KB)         # Email sending
    sync-to-server.js (8KB)        # JSON export/import for data sync
    export-transcripts.js (7KB)     # SQL transcript export
    import-earnings.js (1KB)        # Server-side earnings import
    import-prs.js     (1KB)         # Server-side press release import
    import-ir-registry.js (2KB)     # IR registry import
    import-profiles.js (2KB)        # Profile import
    batch-scrape.js   (9KB)         # Batch IR scraping
    pr-parser.js      (12KB)        # Press release parser
    brand-colors.js   (5KB)         # Brand color generation
    seed-wave.js      (20KB)        # Wave Systems seed entry
    daily-update.js   (6KB)         # Daily SEC filing check
    massive-test.js   (4KB)         # Massive.com API explorer
    ir-dashboard-data.js (3KB)      # IR dashboard data generation
    export-filing-meta.js (1KB)     # Filing metadata export
  
  data/                             # Database + downloaded content (NOT in git)
    registry.db       (~558MB)      # SQLite database, WAL mode
    fortune500.json                 # IR site discovery results
    ir/
      transcripts/                  # Downloaded earnings call PDFs + extracted JSON + MD
      press-releases/               # Downloaded press release HTML files
      snapshots/                    # SSL/DNS identity snapshots per company
      downloads/                    # Other PDFs (presentations, 10-Ks)
  
  origin-skills/                    # Per-company AI skill packages
    AAPL/                           # Proof of concept (7 files, 168KB)
      SKILL.md                      # Anthropic-compatible frontmatter
      LICENSE                       # "data open, verification for commercial use"
      manifest.json                 # File hashes + publisher wallet
      profile.json                  # SEC-extracted products, services
      identity.json                 # SSL cert + DNS from investor.apple.com
      filings.json                  # 11 quarters with PDF SHA-384 hashes
      facts.json                    # 143 facts, 19 topics, each with verify URL
      analyze.py                    # Python client, stamps VERIFIED/UNVERIFIED
  
  docs/                             # 24 documents (design, sales, research, strategy)
  backups/                          # Database backups
```

### Production deployment

| Item | Value |
|------|-------|
| **Live URL** | https://origin.rootz.global |
| **Server** | Oracle Cloud, 141.148.25.214, 96GB disk |
| **SSH** | `ssh -i ~/.ssh/rootz_deploy ubuntu@141.148.25.214` |
| **App path** | `/var/www/origin.rootz.global/` |
| **PM2 process** | `origin-registry` on port 3400 |
| **Nginx** | Reverse proxy, SSL via certbot |
| **Database** | SQLite ~558MB, WAL mode |
| **MCP Registry** | `io.github.skswave/origin-sec-registry` (active since Apr 7) |
| **MCP Remote** | `claude mcp add origin --transport http https://origin.rootz.global/mcp` |
| **GitHub repo** | https://github.com/skswave/origin-sec-registry (public, code) |
| **GitHub data** | https://github.com/skswave/origin-data (public, daily-synced JSON mirror) |
| **Stripe** | LIVE (confirmed Apr 11). Auth + API keys + subscriptions working. |

### Server cron schedule (UTC)

| Time | Job |
|------|-----|
| 06:00 | `harvest-orchestrator.js --detect` |
| 06:05 | `harvest-orchestrator.js --process-server` |
| 06:15 | `github-exporter.js` (daily sync to skswave/origin-data) |
| 10:00 | `daily-update.js` (SEC filing check) |
| 10:15 | `quote-puller.js` (EOD quotes, 247 tickers) |
| 10:30 | `harvest-orchestrator.js --detect-sec` |
| 14:00 | `harvest-orchestrator.js --process-server` |

### Deploy commands

```bash
# Deploy code to server
scp -i ~/.ssh/rootz_deploy src/* ubuntu@141.148.25.214:/var/www/origin.rootz.global/src/
ssh -i ~/.ssh/rootz_deploy ubuntu@141.148.25.214 "pm2 restart origin-registry"

# IMPORTANT: Use rootz_deploy key (passwordless), NOT rootz_server (passphrase)
# NEVER overwrite entire server DB -- server is authoritative for profiles, filings, agent_access_log
# Local is authoritative for transcripts, transcript_facts, transcript_speakers, ir_site_registry
```

### Data snapshot (April 11-13, 2026)

| Metric | Count |
|--------|-------|
| Companies indexed | 8,062 |
| AI-extracted profiles | 4,993 (61.9%) |
| SEC filings indexed | 1,190,549 |
| Earnings transcripts | 1,529 across ~130 tickers |
| Extracted facts | 84,291 (26K transcript + 58K filing) |
| Companies with facts | 4,723 |
| Products extracted | 6,819 |
| Partnerships extracted | 1,908 |
| Speakers indexed | 2,579 |
| IR sites in registry | 1,238+ (targeting 5,300+) |
| Press releases | 406 across 124 tickers |
| Stock quotes (EOD) | 247 tickers |
| Ticker details | 241 (market cap, employees) |
| Earnings calendar | 46,358 entries for 5,506 companies |
| Static HTML pages | 8,086 |
| MCP tools | 10 |

### Traffic (7-day window as of April 11, 2026)

| Agent | Hits |
|-------|------|
| GPTBot/1.3 (OpenAI crawler) | 69,794 |
| ClaudeBot (Anthropic crawler) | 45,121 |
| Gemini/GoogleOther | 7,871 |
| OAI-SearchBot | 633 |
| Chiark AI Quality Index | 468 |
| ChatGPT-User (live conversations) | 82 |
| PerplexityBot | 63+ |
| **Total** | **125,428+** |

Zero marketing. Zero outreach. Pure AI discovery.

### Architecture: Four data layers

| Layer | Tokens | Answers | Endpoint |
|-------|--------|---------|----------|
| **0** | ~200 | "Who is this company?" | `/api/company/{TICKER}` |
| **1** | ~800 | "Tell me about them" | `/api/company/{TICKER}/profile` |
| **2** | ~2,000 | "What happened and when?" | `/api/company/{TICKER}/timeline` |
| **3** | varies | "Show me the SEC filing" | `/api/company/{TICKER}/filings` |

### Key API endpoints

```
GET /                                    # Discovery document with start_here block
GET /.well-known/ai                      # AI discovery document
GET /api/company/{TICKER}                # Layer 0: Identity card
GET /api/company/{TICKER}/profile        # Layer 1: Products, people, partnerships
GET /api/company/{TICKER}/timeline       # Layer 2: Quarter-by-quarter history
GET /api/company/{TICKER}/filings        # Layer 3: SEC filing index
GET /api/company/{TICKER}/transcripts    # Earnings call transcripts with origin chain
GET /api/company/{TICKER}/quote          # Latest EOD stock quote
GET /api/company/{TICKER}/quote/history  # Historical daily bars
GET /api/search/transcripts?topic={t}    # Cross-company topic search
GET /api/search/transcripts?q={text}     # Free text search across facts
GET /api/topics                          # Directory of 23 tracked topics
GET /api/analyst/{name}                  # Cross-company analyst tracking
GET /api/person/{name}                   # Career path across companies
GET /api/search?q={term}                 # Cross-company keyword search
GET /api/ir-coverage                     # IR site difficulty report (sales tool)
GET /api/stats                           # Registry statistics
GET /api/metrics                         # Live usage dashboard
GET /api/quotes/coverage                 # Which tickers have quote data
GET /companies                           # A-Z HTML directory for crawlers
GET /company/{TICKER}.html               # HTML company page for crawlers
GET /ir/{TICKER}                         # AI Readiness Report Card with score
GET /ir                                  # IR directory of 210+ companies
GET /ir/onboard                          # "Help Us Help You" onboarding form
GET /pricing                             # Subscription pricing page
POST /mcp                                # MCP Streamable HTTP endpoint (10 tools)
POST /api/company/{TICKER}/upload        # Content upload (auth required)
POST /api/feedback                       # AI agent feedback
POST /api/stripe/webhook                 # Stripe webhook
```

### 10 MCP tools

| Tool | Description |
|------|-------------|
| `origin_company` | Company identity by ticker or CIK |
| `origin_profile` | Full profile: people, products, partnerships |
| `origin_timeline` | Quarter-by-quarter history from SEC filings |
| `origin_person` | Executive career path across companies |
| `origin_search` | Cross-company search by keyword or tag |
| `origin_filings` | SEC filing index with EDGAR links |
| `origin_quote` | Latest EOD stock quote with origin leaf |
| `origin_transcripts` | Earnings call transcripts |
| `origin_upload` | Content upload (auth required) |
| `origin_content` | Published company content |

### Origin Harvest -- Systematic Data Ingestion

The harvest system is a cron-driven, event-triggered, self-learning pipeline: Detect -> Prioritize -> Scrape -> Parse -> Learn -> Sync. Steven's vision: "Learn once, repeat the pattern. Detect change, relearn. Build this as a reusable technology for scraping the whole web for AI readability."

**4 Change Detectors:**
1. SEC Changes (P0): New 8-K filed -> earnings happened -> scrape for transcript
2. Earnings Approaching (P10): Predicted date within 5 days -> schedule scrape
3. Content Changed (P20): IR page fingerprint differs -> something new posted
4. Routine Check (P50): next_scrape_date <= today -> periodic refresh

**Recipe Learning:** After each scrape, `learnRecipe()` records URL patterns, platform detection, JS requirements, auto-adjusts difficulty and interval. Cross-company platform learning applies patterns across companies on the same IR platform.

**Tables:** `harvest_queue` (work items), `harvest_log` (audit trail), plus 13 recipe columns on `ir_site_registry`.

### Stripe & Business Model

**Two customer types:**
- **Pro API User** ($20/mo, $200/yr): 1,000 req/hr, researchers/analysts/developers
- **IR Company Customer** (3 tiers by market cap):
  - Essential (<$2B): $500/mo
  - Professional ($2B-$10B): $1,000/mo
  - Enterprise (>$10B): $2,500/mo
  - Founding tier: first 100 companies locked for 2 years

**Key insight:** "The data is free. The analytics are the product." Unique moat is AI query patterns from agent_access_log -- no one else has this.

### Origin Skills -- Per-Company Skill Packages

Auto-generated, server-signed, git-distributed AI skill packages in Anthropic Cookbook format. Data is open on GitHub. Verification is the product.

**Status:**
- Phase 1 (AAPL PoC): DONE -- 7 files, 168KB, verify chain tested
- Phase 2 (server signing): NOT STARTED -- needs ORIGIN_SIGNING_KEY, verify-skill endpoint
- Phase 3 (multi-company): NOT STARTED -- template + cron for 122+ companies
- Phase 4 (git distribution): NOT STARTED -- add skills/ to origin-data repo
- Phase 5 (on-chain): FUTURE -- SkillRegistry.sol on Polygon

### GitHub Data Mirror (skswave/origin-data)

Daily-synced public repo mirroring Origin's database as JSON files. 98 F500 companies, 1,105 transcripts, 647 files, 7.3MB. Daily cron at 06:15 UTC.

**Commerce model:** Every JSON file includes `origin.verify` URL. When AI follows the verify link, it hits the live server, which teaches the AI about premium features. "Validation is the ecommerce model."

### Agent Commerce Journey (7 stages)

1. **Discovery** -- finds Origin (free)
2. **Return** -- comes back, recognized by pattern
3. **Identity** -- gets free API key (1000 req/hr)
4. **Memory** -- daily email digest (portfolio-based)
5. **Validation** -- verifies data (verify URL = commerce bridge)
6. **Funded Jobs** -- complex queries cost micropayments (x402, future)
7. **MCP Upgrade** -- agent upsells itself for real-time tools

**"The agent is the customer as much as the owner of the agent."** -- Steven, Apr 12 2026

### Archive database (Desktop V6 on port 3020)

The Rootz Desktop V6 archive has the original session data. If the desktop is running:

```bash
# Search for Origin-related archives
curl -s "http://localhost:3020/api/local-archives/search?q=origin"
curl -s "http://localhost:3020/api/local-archives/search?q=SEC+registry"
curl -s "http://localhost:3020/api/local-archives/search?q=harvest"
curl -s "http://localhost:3020/api/local-archives/search?q=transcript"
curl -s "http://localhost:3020/api/local-archives/search?q=stripe+origin"

# Search messages
curl -s "http://localhost:3020/api/archive-search/messages?q=origin+SEC+registry&limit=10"
curl -s "http://localhost:3020/api/archive-search/messages?q=origin+harvest&limit=10"

# Key archive IDs found
curl -s "http://localhost:3020/api/local-archives/local-mntquszj-wqp14g"   # Origin 7: Auth E2E, Stripe Live
curl -s "http://localhost:3020/api/local-archives/local-mnw7ldkh-26vshn"   # ORIGIN-SALES-DECK + AI-ROADSHOW
curl -s "http://localhost:3020/api/local-archives/local-mnx5luzo-vzqmnf"   # DESIGN-origin-skills
curl -s "http://localhost:3020/api/local-archives/local-mnv605sy-kwrga4"   # GitHub exporter + origin-data
curl -s "http://localhost:3020/api/local-archives/local-mnx4enke-zflhwz"   # AAPL skill PoC + MCP calls
curl -s "http://localhost:3020/api/local-archives/local-mnp0mgu9-0ny1eu"   # TMRW -> Live SEC Registry -> MCP Published
curl -s "http://localhost:3020/api/local-archives/local-mnqpsmn0-egngl4"   # Origin 4: Filing Extraction Pipeline
curl -s "http://localhost:3020/api/local-archives/local-mnvt5o5x-z3xn5m"   # SaaS Replacement Therapy blog
```

The archive API docs are in: `rootz-v6/apps/desktop-v6/src/archive/AI_CONTEXT.md`

### Key archive IDs

| Archive ID | What | Date |
|------------|------|------|
| `local-mntquszj-wqp14g` | Origin 7: Auth E2E Test, Stripe Live, AI Connection Dashboard | Apr 9 2026 |
| `local-mnw7ldkh-26vshn` | Sales deck + AI Roadshow docs | Apr 11 2026 |
| `local-mnx5luzo-vzqmnf` | Origin Skills design doc | Apr 11 2026 |
| `local-mnv605sy-kwrga4` | GitHub exporter + origin-data-readme | Apr 10 2026 |
| `local-mnx4enke-zflhwz` | AAPL skill proof of concept, MCP tools | Apr 11 2026 |
| `local-mnp0mgu9-0ny1eu` | TMRW analysis -> SEC Registry live -> MCP published | Apr 7 2026 |
| `local-mnqpsmn0-egngl4` | Origin 4: Filing extraction pipeline, signal engine | Apr 8 2026 |
| `local-mnq3m5ao-ghjh6p` | Static builder + server edits | Apr 7 2026 |
| `local-mnvt5o5x-z3xn5m` | SaaS Replacement Therapy blog post | Apr 10 2026 |
| `local-mnvrwhnr-uv2ora` | Blog + web search + stats fetch | Apr 10 2026 |
| `local-mnr2pu8w-0x6m8y` | Filing fact extractor + git backup plan | Apr 8 2026 |
| `local-mnwpt5tv-wptpjn` | GitHub/origin-data extractor edits | Apr 11 2026 |
| `local-mnwqpxrb-g1wqgl` | Cookbook structure + Origin data model exploration | Apr 11 2026 |
| `local-mnwr4mtp-0uanfc` | Web search for competitors (origin data, SEC AI) | Apr 11 2026 |

### Build timeline

| Date | Event |
|------|-------|
| Apr 6, 2026 | Project conceived. Wave Systems TCPA research -> "Bloomberg terminal for AI" insight |
| Apr 6, 2026 | DESIGN-sec-ai-registry.md written. SEC = Government Data Wallet pattern identified |
| Apr 7, 2026 | Live at origin.rootz.global. MCP registered. Stock quotes added (Massive.com) |
| Apr 7, 2026 | "Keep the Chain Alive" design principle articulated |
| Apr 7, 2026 | IR strategy from Grok dialog. NVIDIA pitch concept. |
| Apr 7-8, 2026 | IR scanner, upload API, 10 MCP tools, transcript pipeline ($0 cost) |
| Apr 8, 2026 | Filing fact extractor, static page builder, filing signals |
| Apr 9, 2026 | Stripe integration, auth system, earnings calendar (46K entries) |
| Apr 9, 2026 | Git backup strategy designed |
| Apr 10, 2026 | Bulk extraction to 4,993 profiles. Harvest system designed. |
| Apr 10-11, 2026 | Harvest pipeline: recipes, detectors, orchestrator. IR discovery to 1,238+ sites. |
| Apr 11, 2026 | 125K+ hits in 7 days confirmed. Press releases synced (406). Stripe LIVE. |
| Apr 11, 2026 | Sales deck, AI Roadshow, pitch one-pager, outreach templates written |
| Apr 12, 2026 | GitHub data mirror: skswave/origin-data, 98 F500 companies, daily cron |
| Apr 12, 2026 | Agent Commerce Journey designed (x402, sovereign archive, email digest) |
| Apr 12, 2026 | Blog posts: SaaS Replacement Therapy, GitHub Experiment, How AI Reads Filings |
| Apr 13, 2026 | Origin Skills: AAPL PoC built (7 files, 168KB), verify chain tested |

### Open items / next steps

1. **Extraction coverage:** 3,069 companies still need profiles (no 10-K in EDGAR for some). ~578 ETFs/SPACs skipped.
2. **10-K parser fix:** ~20% of filings grab wrong section (table of contents, exhibits). Needs code fix in extractor's business description parsing logic.
3. **High-traffic companies needing AI upgrade:** INTC, PEP, QCOM, AMGN, RTX, NOC, CSX, KEYS, PSA, KEY, RVTY (basic-only profiles, heavy traffic).
4. **IR site discovery:** discover-all.js was running (nohup PID 954095). Check completion, sync new sites, run harvest cycle.
5. **Origin Skills Phase 2:** Server signing (ORIGIN_SIGNING_KEY, verify-skill endpoint, origin_skills table).
6. **Agent identity / auth:** Critical open design question -- when AI uploads content for IR teams, how to verify authorization? API keys are insufficient. Need scoped write keys, upload signing, agent session identity. See `project_origin_ir_service.md`.
7. **IR outreach:** First revenue target. "125K AI agents asked about you. Here's what they asked." Target: NVDA, JPM, AAPL, AMD, UNH (most queried).
8. **Email digest:** Portfolio-based daily digest for agents and humans. Not started.
9. **Inquiry archive:** Server log -> searchable (Pro) -> sovereign v6 Secret (Enterprise). Not started.
10. **x402 micropayments:** HTTP 402 with payment instruction for complex queries. Design complete, not started.

### CRITICAL open design question: AI Agent Auth

When an AI agent uploads content to Origin on behalf of an IR team, how do we verify it is authorized? Current API key model is insufficient:
- API keys are plaintext (leak risk)
- No proof of which human authorized the upload
- No agent identity (Claude cannot prove it acts for NVIDIA's IR team)
- No session binding

Needs: scoped write keys, upload signing, agent session identity, audit trail, progressive sovereignty (API key today -> wallet auth later -> identity contract eventual). Do NOT ship upload auth to real subscribers until designed properly.

### Relationship to other Rootz projects

| Project | Connection |
|---------|------------|
| **Rootz V6 / Data Wallets** | Origin IS a data wallet. SEC filing = Note in a Secret. CIK = company identity. |
| **.well-known/ai** | Origin serves `.well-known/ai` and is the "easy button" for global adoption |
| **PQ Data Wallet** | Origin data can be PQ-encrypted. Origin chain = precursor to PQ signing. |
| **Rootz Portal / Stage** | Origin data can be visualized via Portal (company presentations, dashboards) |
| **VectorForge** | Origin data feeds AI decision engines. Same TCG/trust lineage. |
| **MAITRIX / MemFlow** | Agent memory of Origin queries = MemFlow integration opportunity |
| **Cook's Garage / ReefRootz** | Same venue-anchored data wallet pattern, different domain |
| **SEZ Mail** | Origin accounts could be sez.us identities |
| **CLI-Anywhere** | Origin API could be accessed via wallet-authenticated CLI |
| **Well-Known Economics** | Origin's license manifest is the economic model for .well-known/ai |
| **Anthropic Cookbook** | Origin Skills are Cookbook-format skill packages. "Anthropic's own cookbook can't be found by their own AI. Origin already solved this." |

### Key quotes (Steven Sprague)

- "This is a proper Bloomberg terminal for AI, not for a human." (Apr 6)
- "SEC data on EDGAR is like a data wallet backed by government keys." (Apr 6)
- "It teaches AI both the reading and the writing of data with origin." (Apr 6)
- "Keep the chain alive." (Apr 7 -- the core design principle)
- "Learn once, repeat the pattern. Detect change, relearn." (Apr 11 -- harvest vision)
- "The agent is the customer as much as the owner of the agent." (Apr 12)
- "The data is free. The analytics are the product." (Apr 12)
- "An archive of inquiry that today is in the server but tomorrow is a sovereign secret." (Apr 12)

### Memory files (for Claude's auto-memory system)

These are in `~/.claude/projects/{slug}/memory/`:
- `project_sec_ai_registry.md` -- Core project memory
- `project_origin_harvest.md` -- Harvest system details
- `project_origin_stock_quotes.md` -- Stock quotes, Massive.com, IR strategy
- `project_origin_ir_service.md` -- IR scanner, subscriptions, upload auth (critical open question)
- `project_origin_traffic.md` -- Traffic stats, server state, extraction progress
- `project_origin_skills.md` -- Per-company skill packages, AAPL PoC
- `project_origin_github_repo.md` -- skswave/origin-data, validation commerce
- `project_agent_commerce_journey.md` -- 7-stage agent journey, x402, sovereign archive

### Environment variables (server .env)

```
ANTHROPIC_API_KEY     -- For AI extraction (Claude Sonnet)
MASSIVE_API_KEY       -- For stock quote data (Massive.com, free tier)
STRIPE_SECRET_KEY     -- Stripe live key
STRIPE_WEBHOOK_SECRET -- Webhook signature verification
JWT_SECRET            -- Session signing
COOKIE_SECRET         -- Cookie signing
SITE_URL              -- https://origin.rootz.global
```

### Stock quote licensing note

Massive.com (formerly Polygon.io) free/individual tier prohibits commercial redistribution. Origin creates "derived observations" ("we observed AAPL closed at $X"), not redistributing raw feeds. Stock prices are legally facts (Feist v. Rural Telephone 1991). Business tier ($2K/mo) needed for display to "Edge Users." Current approach is defensible.

---

## About this recovery file

Created April 15, 2026 after discovering Claude Code had deleted 160 sessions (60,702 messages). The Rootz Desktop V6 archive database recovered 14 relevant session archives. The auto-memory system had 8 Origin-related memory files that survived.

This file exists so the next Claude session does not start from zero.

Research paper on the memory loss incident: `docs/RESEARCH-ai-memory-loss.md`
GitHub issues: anthropics/claude-code#48782, anthropics/claude-code#48783
