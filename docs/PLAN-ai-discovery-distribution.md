# Origin — AI Discovery & Distribution Plan

**Date:** April 24, 2026
**Status:** Planning — ready to execute

---

## What We've Done (Already Live)

| Path | Status | Result |
|---|---|---|
| Static HTML pages (24,500+) | Live | Perplexity, Google, Gemini crawling |
| .well-known/ai discovery | Live | AI agents learn endpoints on visit |
| MCP server (9 tools) | Live | Chiark AI quality index testing us (1,302 calls) |
| GPT Store app | Live | "Origin — Public Stocks Resource" published |
| OpenAPI spec | Live | ChatGPT Actions work |
| GitHub data mirror (18,900 files) | Live | Daily sync, Copilot indexable |
| LinkedIn posts | Drafted | 10 posts ready |
| AI Roadshow document | Live | /invest endpoint |

---

## What We Haven't Done (Priority Order)

### Tier 1: Do This Week

#### 1. MCPfinder.dev Registration
**What:** Register Origin's MCP server on mcpfinder.dev — the discovery registry for AI agent tools.
**Why:** Chiark AI already found us and made 1,302 test calls. MCPfinder is how agents discover new MCP tools. We're already built — just need to register.
**Effort:** 15 minutes
**Expected impact:** Agent tool discovery across Claude, Cursor, Windsurf, VS Code

#### 2. Reddit Financial Subs — Seed Posts
**What:** Post Origin signal data to r/investing, r/stocks, r/wallstreetbets, r/SecurityAnalysis, r/stockmarket
**Why:** Reddit is 40% of LLM training data. Financial subs are where our target audience (investors using AI) already lives.
**How:** Not spam. Real analysis posts: "I built a tool that scans every 10-K for filing signals. Here's what it found for NVDA this week." Link to Origin.
**Effort:** 2-3 hours for first 5 posts
**Expected impact:** Training data inclusion + direct user acquisition

#### 3. StockTwits Per-Ticker Posts
**What:** Post Origin signal summaries on StockTwits for high-interest tickers. StockTwits is per-ticker (like Twitter for stocks).
**Why:** StockTwits data feeds into AI training. Posts on $NVDA reach everyone following that ticker.
**Format:** "$NVDA 10-K signals: AI adoption 100 (18 matches), capex 100, margin pressure from Blackwell transition. Full data: origin.rootz.global/ir/NVDA"
**Effort:** 1 hour to set up, then automated
**Expected impact:** Direct to investor community + training data

#### 4. Anthropic MCP Server Registry
**What:** Submit Origin to the official Anthropic MCP server list on GitHub (modelcontextprotocol/servers)
**Why:** This is the canonical list Claude Code users browse. Being listed = permanent discovery.
**Effort:** 1 PR to GitHub
**Expected impact:** Every Claude Code user can find Origin

### Tier 2: This Month

#### 5. Financial Message Board Auto-Poster
**What:** Build a tool that generates per-ticker signal posts and distributes them to financial communities — but only on days when there's an actual filing update (new 8-K, signal change, earnings).
**Why:** Steven built the largest stock chat community on NASDAQ in the 2000s (the Wavoids on WAVX). Same playbook, different era. The community members are now AI agents + human investors.
**How:** 
- Trigger: daily cron detects new filings or signal changes for a ticker
- Generate: create a post from the filing data (what changed, why it matters, signal strengths)
- Post to: StockTwits, Reddit (relevant sub), X/Twitter
- Rules: only post when there's NEWS (new filing, signal change) — never spam
- Include: Origin link + origin leaf hash
- Tone: analyst, not hype. "NVDA filed 8-K today. Key data points: ..."

**Architecture:**
```
Daily cron: detect new filings for tracked tickers
  → For each new filing:
    - Extract key data points
    - Generate post (markdown template)
    - Post to StockTwits API ($TICKER tag)
    - Post to Reddit (appropriate sub)
    - Post to X/Twitter (if configured)
    - Log in posting_log table
  → Only post if: new filing in last 24h OR signal strength changed significantly
```

**Effort:** 2-3 days to build
**Expected impact:** Consistent presence in financial communities, training data, backlinks

#### 6. Dev.to / Medium Tutorial Posts
**What:** Write 5-10 developer tutorials showing how to use Origin
**Topics:**
- "How I built a stock signal scanner from SEC filings ($0 AI cost)"
- "MCP tools for financial data — connecting Claude to SEC filings"
- "590 million words of SEC filings as clean markdown — how we did it"
- "Filing signals: detecting capex shifts and AI adoption from actual 10-K text"
- "The origin chain: cryptographic provenance for financial data"
**Why:** Developer blogs are heavily crawled for AI training. Technical credibility.
**Effort:** 1-2 posts per week
**Expected impact:** Training data + developer adoption

#### 7. Hacker News Launch
**What:** Post Origin to Show HN with a strong technical angle
**Angle:** "Show HN: We converted 1.7B words of SEC filings to markdown and built a signal scanner (no AI cost)"
**Why:** HN drives developer mindshare. 19% of AI projects get traction through HN.
**When:** After polishing the lab test results and having a clean demo
**Effort:** 1 post, careful timing
**Expected impact:** Front page = massive discovery event

### Tier 3: Next Quarter

#### 8. Academic Paper
**What:** Publish research on Origin's architecture — cryptographic provenance for AI-consumed financial data
**Where:** ArXiv, SSRN (financial research), or a fintech conference
**Why:** Highest credibility signal. Gets cited by other papers. Enters training data permanently.
**Effort:** 4-6 weeks
**Expected impact:** Long-term credibility + training data

#### 9. Seeking Alpha / Financial Blog Posts
**What:** Publish investment analysis on Seeking Alpha using Origin data
**Why:** SA is heavily indexed by AI. Posts reach investors directly.
**Format:** "5 Sleeper Stocks With Multiple Strong Filing Signals — Data From Origin"
**Effort:** 1-2 posts
**Expected impact:** Direct to investor audience + training data

#### 10. Wikipedia Reference
**What:** Add Origin as a reference/source on Wikipedia articles about SEC EDGAR, financial data, AI in finance
**Why:** Wikipedia is one of the highest-weighted training data sources. A reference link from Wikipedia = permanent AI knowledge.
**Effort:** Careful — must follow Wikipedia policies. Add as external reference, not self-promotion.
**Expected impact:** Very high if done properly

---

## Financial Message Board Auto-Poster — Detailed Design

### Philosophy
The Wavoids proved that authentic community engagement around a stock builds loyalty and information flow. This tool brings that to the AI era — but with a key difference: **only post when there's real news.** No daily noise. Signal, not spam.

### Trigger Events (when to post)
1. **New 8-K filed** — earnings release, leadership change, M&A, material event
2. **New 10-K/10-Q filed** — annual/quarterly report
3. **Signal strength change** — a company's filing signal changed significantly from previous
4. **Earnings season** — when we extract new earnings data for a tracked company

### Post Format (per platform)

**StockTwits ($TICKER tag):**
```
$NVDA 8-K filed today (Apr 22). Origin signal scan:
• AI adoption: 100 (18 matches in 10-K)
• Capex increase: 100
• Margin pressure: 16 (Blackwell transition)
Full report: origin.rootz.global/ir/NVDA
#SECfiling #signals
```

**Reddit (r/stocks or r/investing):**
```
Title: NVDA filed 8-K today — here's what the filing signals show

I run a tool that scans SEC filings for investor signals (capex changes, 
AI adoption, restructuring, etc.). Here's what NVIDIA's latest filing shows:

[signal table]

Source: origin.rootz.global/ir/NVDA (free, no login required)
Every data point links to the source sentence in the actual SEC filing.
```

**X/Twitter:**
```
$NVDA filed 8-K today.

Filing signals from actual 10-K text:
• AI adoption: 100 (18 matches)
• Capex: 100
• Margin pressure from Blackwell transition

Free report: origin.rootz.global/ir/NVDA
Data from SEC EDGAR, not AI opinion.
```

### Politeness Rules
- **Never post more than once per ticker per day**
- **Never post without a real filing event** (no "check out this cool tool" posts)
- **Always link to source** (the filing, not just Origin)
- **Always disclose**: "Data from origin.rootz.global, extracted from SEC EDGAR filings"
- **Respect each platform's rules** — StockTwits allows stock discussion, Reddit has sub rules
- **No financial advice language** — "signals detected" not "you should buy"

### Technical Implementation

```
src/auto-poster.js

Daily cron (runs after filing extraction):
1. Query: SELECT new filings from last 24h WHERE ticker is tracked
2. For each new filing:
   a. Get signals for this ticker
   b. Generate post from template
   c. Post to configured platforms (StockTwits API, Reddit API, Twitter API)
   d. Log: ticker, platform, post_id, timestamp
3. Track: which tickers have been posted today (no duplicates)

Database table: posting_log
- id, ticker, platform, post_content, post_url, filed_date, created_at

Configuration: tracked_tickers
- Start with top 50 most-queried tickers on Origin
- Expand as community responds
```

### API Requirements
- **StockTwits:** Free API, post to stream with $TICKER tag
- **Reddit:** Reddit API (OAuth2), post to subreddit
- **X/Twitter:** Twitter API v2 (requires developer account)
- **All optional** — can start with one platform and add others

### Phased Rollout
1. **Week 1:** Manual posts to Reddit (5-10 tickers, earn karma, test response)
2. **Week 2:** Build StockTwits auto-poster (simplest API)
3. **Week 3:** Add Reddit auto-poster (OAuth2 setup)
4. **Week 4:** Add Twitter if first three work
5. **Ongoing:** Expand ticker list, tune templates, respond to community feedback

---

## Daily Report Structure (Proposed)

Build a daily status email/report that captures:

```
=== ORIGIN DAILY REPORT — {date} ===

DATA PLATFORM
- Companies: {n} | Profiles: {n} | Filings: {n} | Full text: {n}
- Words: {n}B | Signals: {n} | Transcripts: {n} | Facts: {n}
- New filings today: {n} | New extractions: {n}

TRAFFIC
- Total (all time): {n} | Today: {n} | Unique companies: {n}
- By agent: GPT {n} | Claude {n} | Gemini {n} | Perplexity {n} | Browser {n} | Script {n}

GITHUB (skswave/origin-data)
- Views: {n} | Unique visitors: {n} | Clones: {n}
- Top referrers: {list}

GPT STORE
- Conversations: {n} (cumulative)

ACCOUNTS & REVENUE
- Total accounts: {n} | Paid: {n} | MRR: ${n}
- New signups today: {n}

COMMUNITY POSTS
- Posts made: {n} | Platforms: {list}
- Engagement: {metrics from StockTwits/Reddit}

TOP QUERIED TODAY
- {ticker list with counts}

DATA FRESHNESS
- Quotes: {date} | Filings: {date} | Extracted: {date}
```

---

## Connection to Steven's History

Steven Sprague built the Wavoid community at Wave Systems (WAVX) — the largest stock chat community of any NASDAQ company in the 2000s. That community was built on:
- **Authentic engagement** — the CEO participated directly
- **Real information** — not hype, actual company data
- **Community identity** — the Wavoids self-organized around shared interest
- **Per-ticker presence** — wherever WAVX was discussed, the community was there

Origin's auto-poster applies the same principles to the AI era:
- **Authentic data** — every post links to actual SEC filings
- **Real information** — signals from filing text, not opinions
- **Community presence** — wherever a ticker is discussed, Origin data is there
- **AI amplification** — posts enter training data, teaching AI about Origin

The Wavoids were the human mesh network for WAVX information. Origin's auto-poster builds the AI mesh network for every public company.

---

*Origin by Rootz Corp — origin.rootz.global*
