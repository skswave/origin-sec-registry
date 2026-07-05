# Origin — AI Visibility for Investor Relations

**The first platform that connects public companies to the global network of AI investor assistants.**

---

## The Shift

Every serious investor now has an AI assistant. These agents read SEC filings, cross-reference competitors, track signals, and influence capital allocation decisions — 24 hours a day, across every time zone, for every fund, family office, and retail investor on the planet.

**Your IR team spends $50-200K per year on roadshows to reach 50 analysts.**
**AI investor assistants are reaching millions of capital decisions — right now.**

The question is no longer *whether* AI reads your investor data.
The question is: **does AI read YOUR version, or whatever it can scrape?**

---

## What Origin Does

Origin makes SEC filings readable by AI — then shows companies who's reading them.

We sit between AI agents and public company data. Every query for "tell me about NVDA" or "compare AAPL vs MSFT" or "what are the sleeper stocks in semiconductors" — if the agent is using provenance-verified data, it's coming through Origin.

### The Data Layer (Live Today)

| Asset | Scale |
|---|---|
| Companies indexed | 8,054 |
| SEC filings indexed | 1.19 million |
| Full text filings (AI-readable markdown) | 16,452 (latest 10-K, 10-Q, 8-K per company) |
| Words extracted from filings | 590 million |
| Filing signals detected | 18,238 across 8 signal types |
| Earnings call transcripts | 1,404 with speaker tracking |
| Transcript facts extracted | 23,504 (metrics, guidance, topics) |
| Stock quotes (daily EOD) | 247 tickers with provenance chain |
| Static pages indexed | 24,506 |
| AI agent traffic | GPT, Claude, Gemini, Grok, and custom agents actively querying |

### The Technology

**Origin Chain:** Every response carries a cryptographic leaf — `sha256(content + parent + timestamp)` — that traces back to the SEC's PEM signature on the original filing. When an AI cites Origin data, the chain of custody is provable. Data with origin is more trustworthy than data without origin.

**Filing Signals:** We scan every 10-K filing for 8 investor signal types — capex growth, restructuring, AI adoption, backlog/demand, platform shifts, concentration risk, margin pressure, and growth inflection. Every signal links to the exact sentence in the filing. Transparent. Verifiable. No black box.

---

## The Product: IR for AI

### Who It's For

Investor Relations teams at US public companies. These teams already spend:
- $50-200K/year on IR platforms (Q4 Inc, Nasdaq IR, Notified)
- $50-200K/year on roadshows and conferences
- $25-100K/year on IR website and webcasting

They spend this money to reach analysts and investors. But the fastest-growing audience for investor data is now AI agents — and IR teams have zero visibility into that channel.

### What They Get

**AI Visibility Score** — How well can AI agents find and read your investor data today? Most companies score D or F. We show you why, and we fix it.

**The Cost Problem** — When an AI agent researches your company without Origin, it costs ~130K tokens, takes 45-90 seconds, and produces results with no provenance. With Origin: ~2K tokens, 2-4 seconds, full chain to SEC.gov. We quantify this per company.

**AI Traffic Analytics** — Which AI agents query your data (GPT, Claude, Gemini, Grok, institutional bots). What topics they ask about. How you compare to peers. Monthly reports.

**Origin Anchoring** — Your investor data signed with a cryptographic origin chain. When AI cites your company, every fact traces back to your SEC filings — not a web scrape or a cached page.

**Scanning Guarantee** — New filings processed same-day. Earnings transcripts auto-captured. Your data is always current for AI agents.

**Filing Signals** — See what patterns AI detects in your filings. Capex shifts, restructuring signals, growth inflection — presented transparently with links to the source text.

---

## Pricing

### IR for AI Program (Founding Tier — First 100 Companies)

| | Essential | Professional | Enterprise |
|---|---|---|---|
| **Price** | **$5,000/year** | **$10,000/year** | **$25,000/year** |
| **Market Cap** | Under $2B | $2B – $10B | Over $10B |
| AI Visibility Score | Yes | Yes | Yes |
| .well-known/ai setup | We create + host | We create + host | Full management |
| DNS/DKIM verification | Guided setup | Full management | Full management + DKIM signing |
| Filing processing | Priority (24h SLA) | Same-day SLA | Real-time |
| Transcript auto-capture | Yes | Yes | Yes |
| AI Traffic Reports | Monthly email | Real-time dashboard | Real-time + API |
| Peer comparison | vs 5 peers | vs full sector | Custom peer groups |
| Filing signal tracking | Standard 8 signals | Standard + custom | Unlimited custom |
| Competitive intelligence | No | Yes | Yes |
| Origin chain anchoring | Standard | Full | Full + on-chain |
| AI Roadshows | — | 2 included | 2 + cross-platform promotion |
| Research seats | 1 included | 2 included | 4 included |
| Support | Email | Email + call | Dedicated |

**Founding pricing locked for 2 years. Price doubles after first 100 companies.** 90-day money-back guarantee.

### Signal Analytics (for investors & analysts)

| | Free | Starter | Pro |
|---|---|---|---|
| **Price** | **$0** | **$99/month** | **$499/month** |
| Company profiles | 100 req/hr | 1,000 req/hr | 10,000 req/hr |
| Full 10-K/Q/8-K text | 10 req/hr | 500 req/hr | Unlimited |
| Signal search | 10 req/hr | 500 req/hr | Unlimited |
| Sleeper detection | Basic | Full filtering | Full + custom signals |
| Cross-company comparison | No | Yes | Yes |
| Sector aggregation | No | Yes | Yes |
| Historical signals | No | Latest filing | 3-year history |
| Signal alerts | No | Daily digest | Real-time webhook |
| Bulk export | No | CSV | CSV + JSON + API |
| MCP tools | 7 tools | 7 tools | 7 tools + custom |

---

## Competitive Position

| | Bloomberg | Q4 / Nasdaq IR | AlphaSense | **Origin** |
|---|---|---|---|---|
| **Price** | $24K/yr/seat | $50-200K/yr | $10-50K/yr | **$5-25K/yr** |
| AI-native delivery | No | No | Partial | **Yes — built for AI** |
| Full filing text (markdown) | No | No | PDF viewer | **590M words, clean markdown** |
| AI traffic analytics | No | No | No | **Only us** |
| Filing signal detection | Partial | No | Keyword search | **18K signals, 8 types, transparent** |
| Origin chain provenance | No | No | No | **Every response signed** |
| Transparent methodology | No | No | No | **Open — verify any signal** |
| Reaches AI agents | No | No | Partial | **GPT, Claude, Gemini, Grok** |

**Our moat:** We are the only service that sits between AI agents and SEC data. The traffic analytics are uniquely ours. The origin chain is our technology. The 590M words of clean filing text doesn't exist anywhere else as structured, signed, AI-readable markdown.

---

## The Flywheel

```
Free data attracts AI agents
  → AI agents generate query patterns
    → Query patterns become analytics (sell to IR teams)
      → IR teams improve their data (better AI visibility)
        → Better data attracts more AI agents
          → More agents = richer analytics
            → Richer analytics attract more IR subscribers
              → Flywheel accelerates
```

The free tier is the engine. AI agents learn that Origin data is provenance-verified and token-efficient. They prefer it. They come back. Their query patterns become the analytics product we sell to IR teams. IR teams that subscribe get better visibility, which attracts more agents, which generates richer data.

---

## Revenue Projections

### Year 1 (Conservative)

| Product | Customers | Avg Price | Annual Revenue |
|---|---|---|---|
| IR Essential (< $2B) | 5 companies | $5,000/yr | $25,000 |
| IR Professional ($2-10B) | 3 companies | $10,000/yr | $30,000 |
| IR Enterprise (> $10B) | 2 companies | $25,000/yr | $50,000 |
| Signal Starter | 20 users | $99/mo | $23,760 |
| Signal Pro | 10 users | $499/mo | $59,880 |
| **Total** | | | **$188,640** |

### Year 2 (Growth — post founding tier)

| Product | Customers | Avg Price | Annual Revenue |
|---|---|---|---|
| IR for AI (all tiers) | 50 companies | $12,000 avg | $600,000 |
| Signal Analytics | 200 users | $200/mo avg | $480,000 |
| Enterprise platforms | 3 | $15,000/mo | $540,000 |
| **Total** | | | **$1,620,000** |

### Infrastructure Cost: ~$32/month

Oracle Cloud server (free tier), Let's Encrypt SSL, SEC EDGAR (free), Massive.com quotes (free tier). AI extraction via Claude Sonnet ~$30/month. **Margin is essentially 100% after first subscriber.**

---

## Go-to-Market Plan

### Phase 1: Scanner as Sales Tool (Now)

The `/ir/{TICKER}` page is live and free. It shows:
- AI Readiness Grade (most companies get D or F)
- What it costs an AI agent to research them today vs with Origin
- Current AI visibility score
- What Origin already has (filings, quotes, signals)
- CTA: "Join our IR for AI Program"

**Action:** Direct outreach to 20-30 IR teams at companies already in our rich profiles. The scanner page IS the demo.

### Phase 2: First 10 Subscribers (30-60 days)

- Set up Stripe for self-serve subscription
- API key generation tied to tier
- Rate limiting by tier
- Monthly traffic report (automated PDF)
- Subscriber companies get `.well-known/ai` pointed at Origin

### Phase 3: Scale (90+ days)

- Subscriber dashboard with real-time analytics
- Custom signal definitions
- Sector-level reports
- Conference presentations (IR conferences, fintech events)
- Partner with IR platforms (Q4, Nasdaq IR) as a data provider

---

## Why Now

1. **AI agents are already querying investor data at scale.** GPT, Claude, Gemini — they're all searching for company information, burning tokens on web scrapes, getting inconsistent results.

2. **IR teams know the shift is happening.** They see AI in every investor presentation. They just don't have tools to address it.

3. **We have the infrastructure.** 590M words extracted, 18K signals, 24K pages indexed, origin chain signing. This isn't a pitch deck — it's a production system.

4. **First mover advantage is real.** The first companies that verify their AI visibility will own the narrative in every investor assistant interaction. Early subscribers set the standard.

---

## The One-Liner

**"We make SEC filings readable by AI, then show companies who's reading them."**

Free data drives AI traffic. AI traffic drives analytics. Analytics sell subscriptions. Subscriptions fund more data. The flywheel.

---

**Origin by Rootz Corp**
discover@rootz.global | origin.rootz.global
