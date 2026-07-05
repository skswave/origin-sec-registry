# Origin — Revenue Model & Pricing

**Date:** April 9, 2026 (updated from April 8 draft)
**Status:** Ready to price — infrastructure is built

---

## What We Actually Have

| Asset | Count | Notes |
|---|---|---|
| Companies indexed | 8,062 | Full SEC EDGAR coverage |
| AI-extracted profiles | 4,989 | 62% coverage, people, products, partnerships |
| SEC filings indexed | 1.19M | Every type — 10-K, 10-Q, 8-K, DEF 14A, S-1, 6-K |
| Full text filings (markdown) | 16,452 | Latest 10-K + 10-Q + 8-K per company, origin-signed |
| Words extracted from filings | 590M | Clean markdown, XBRL stripped, searchable |
| Searchable facts | 112,973 | Topics, metrics, products, competitive mentions |
| Filing signals | 18,238 | 8 signal types extracted from actual 10-K text |
| Earnings transcripts | 1,529 | PDF anchor + structured extraction |
| Stock quotes | 247 tickers | Daily EOD (OHLCV), origin-chained |
| IR sites scanned | 235 | Difficulty classified, platform identified |
| Static HTML pages | 8,086+ | Company profiles, Perplexity/Google-indexable |
| API endpoints | 40+ | REST + MCP (10 tools), free tier + paid tiers |
| Weekly AI agent queries | 126,000+ | GPT, Gemini, Claude, Perplexity — zero marketing |

---

## Three Revenue Lines

### 1. IR for AI Program — $500-2,000/month per company

**Customer:** Investor Relations teams at public companies (~4,000 addressable)

**What they get that nobody else offers:**

| Feature | Free (scanner) | IR for AI ($500/mo) | IR for AI Pro ($2,000/mo) |
|---|---|---|---|
| AI Readiness Grade | Yes | Yes | Yes |
| AI Visibility Score | Yes (C+/D/F) | Target: A | Target: A+ |
| Cost comparison (tokens/time) | Yes | Yes | Yes |
| .well-known/ai setup | No | We create + host | We create + host |
| DNS/DKIM verification | No | Guided setup | Full management |
| Daily IR site scanning | No | Yes (24h SLA) | Yes (same-day SLA) |
| Filing alerts (new 8-K/10-K) | No | Within 24 hours | Within 4 hours |
| Transcript auto-capture | No | Yes | Yes |
| AI Traffic Reports | Teaser only | Monthly report | Real-time dashboard |
| Agent breakdown (GPT/Claude/etc) | No | Yes | Yes |
| Topic analysis | No | Basic | Full with trends |
| Peer comparison | No | vs 5 peers | vs sector |
| Competitive intelligence | No | No | Yes — who mentions you |
| Custom signal tracking | No | No | Yes — custom patterns |
| Origin chain anchoring | Basic | Full | Full + on-chain option |

**Why they pay:** No one else can tell them what AI knows about their company. We sit between every AI agent and their investor data. The traffic analytics are uniquely ours.

**The pitch:** "Your IR site gets a D- for AI visibility. 85% of Fortune 500 companies can't be read by AI agents. We fix that in a day, then show you who's reading your data."

**Conversion flow:**
1. They find `/ir/NVDA` via search or our outreach
2. See their grade (probably D or F)
3. See the cost comparison — what it takes to research them today vs with Origin
4. See the "IR for AI Program" CTA
5. Submit onboarding form
6. We set up .well-known/ai, verify domain
7. They see real traffic data → subscribe

---

### 2. Signal Analytics — $99-499/month

**Customer:** Research analysts, quant funds, AI builders, fintech developers

**What they get:**

| Feature | Free API | Signal Starter ($99/mo) | Signal Pro ($499/mo) |
|---|---|---|---|
| Company profiles (200 tokens) | 100 req/hr | 1,000 req/hr | 10,000 req/hr |
| Filing index | Yes | Yes | Yes |
| Full 10-K/Q/8-K text | 10 req/hr | 500 req/hr | Unlimited |
| Signal search | 10 req/hr | 500 req/hr | Unlimited |
| Sleeper detection | Basic | Full with filtering | Full + custom signals |
| Cross-company comparison | No | Yes | Yes |
| Sector aggregation | No | Yes | Yes |
| Historical signals (3yr) | No | Latest only | Full history |
| Signal alerts (new filings) | No | Daily digest | Real-time webhook |
| Bulk export | No | CSV | CSV + JSON + API |
| MCP integration | Yes (7 tools) | Yes | Yes + custom tools |
| Origin chain in responses | Yes | Yes | Yes |

**Why they pay:** 590 million words of actual SEC filing text, pre-scanned for 8 signal types, searchable via API. No one else has this as structured, signed, AI-readable data. Bloomberg charges $24K/year per seat. We're 1/20th the price for data that Bloomberg doesn't even offer (filing signals, AI traffic, full text markdown).

**The pitch:** "We read every 10-K so AI doesn't have to. 16,000 filings, 590 million words, 18,000 signals — all searchable via API. Every result links to the source sentence in the original SEC filing."

---

### 3. Enterprise / Platform — Custom pricing

**Customer:** AI platforms, financial data vendors, institutional investors

**What they get:**
- Full data pipeline access
- Bulk filing download (all 16K+ filings as markdown)
- Custom signal definitions
- White-label embedding
- On-chain identity contracts
- Dedicated infrastructure
- SLA with uptime guarantees

**Price range:** $5,000-25,000/month depending on scope

---

## Infrastructure Costs

| Item | Monthly Cost |
|---|---|
| Oracle Cloud server (96GB disk) | $0 (free tier) |
| Domain (rootz.global) | ~$2 |
| SSL (Let's Encrypt) | $0 |
| Massive.com stock quotes | $0 (free tier, 5 req/min) |
| SEC EDGAR data | $0 (public, rate-limited) |
| AI extraction (Claude Sonnet for profiles) | ~$30/month |
| Total infrastructure | **~$32/month** |

Margin is essentially 100% after the first subscriber covers infrastructure.

---

## Revenue Projections

### Conservative (Year 1)

| Product | Customers | Avg Price | Monthly | Annual |
|---|---|---|---|---|
| IR for AI | 10 companies | $750/mo | $7,500 | $90,000 |
| Signal Analytics | 25 users | $150/mo | $3,750 | $45,000 |
| Enterprise | 1 platform | $10,000/mo | $10,000 | $120,000 |
| **Total** | | | **$21,250** | **$255,000** |

### Growth (Year 2)

| Product | Customers | Avg Price | Monthly | Annual |
|---|---|---|---|---|
| IR for AI | 50 companies | $1,000/mo | $50,000 | $600,000 |
| Signal Analytics | 200 users | $200/mo | $40,000 | $480,000 |
| Enterprise | 3 platforms | $15,000/mo | $45,000 | $540,000 |
| **Total** | | | **$135,000** | **$1,620,000** |

---

## Competitive Landscape

| Competitor | What they do | What they don't do | Our advantage |
|---|---|---|---|
| Bloomberg | Everything, $24K/yr/seat | AI-native delivery, origin chain | 1/20th price, AI-first |
| Q4 / Nasdaq IR | IR platforms for companies | AI traffic analytics | We show who's reading |
| AlphaSense | AI search on filings | Origin chain, signal detection | We're transparent + signed |
| Koyfin / Tikr | Financial data for investors | Full text filings, signals | We have the actual words |
| SEC EDGAR | Source data | Readable format | We make it AI-readable |

**Our moat:**
1. Only service with AI traffic analytics for IR teams
2. Only service that signs every response with origin chain
3. 590M words of clean filing text — no one else has this as markdown
4. 18K signals extracted from actual text, not AI interpretation
5. Transparent methodology — every signal links to the source sentence
6. Free tier drives the flywheel — AI agents learn the pattern

---

## What to Build Next (to close sales)

### Immediate (this week)
- [ ] Stripe integration for self-serve subscription
- [ ] API key generation tied to subscription tier
- [ ] Rate limiting by tier (free / starter / pro)
- [ ] Subscriber dashboard at `/ir/{TICKER}/dashboard`

### Next 30 days
- [ ] Monthly AI traffic PDF report generation
- [ ] Signal alerts — email digest when new filings match patterns
- [ ] Historical signal comparison (this quarter vs last quarter)
- [ ] Sector-level signal aggregation

### 90 days
- [ ] .well-known/ai generator for subscriber companies
- [ ] DKIM verification flow
- [ ] Custom signal definitions (subscriber creates their own patterns)
- [ ] On-chain identity contracts for enterprise tier

---

## The One-Liner

**"We make SEC filings readable by AI, then show companies who's reading them."**

Free data drives AI traffic. AI traffic drives analytics. Analytics sell subscriptions. Subscriptions fund more data. The flywheel.
