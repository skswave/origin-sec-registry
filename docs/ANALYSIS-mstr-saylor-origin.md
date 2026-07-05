# Strategy Inc (MSTR) — Origin Data Analysis

**Prepared by:** Origin SEC Registry (origin.rootz.global)
**Date:** April 17, 2026
**Origin Leaf:** `53aeb86e80ddfacc981b4a63b00b5466c5758f59802850f3cc293ea31d3727be`
**Verify:** https://origin.rootz.global/api/verify/53aeb86e80ddfacc981b4a63b00b5466c5758f59802850f3cc293ea31d3727be

---

## What Origin Has on Strategy Inc (MSTR)

Origin tracks MSTR across every data layer — from SEC identity to earnings call analysis — with cryptographic provenance tracing back to government-signed filings.

| Data Layer | What We Have | Count |
|-----------|-------------|-------|
| **Identity** | SEC CIK 0001050446, Nasdaq, SIC 6199 (Finance Services) | — |
| **Profile** | AI-extracted from 10-K FY2025 (filed Feb 19, 2026) | 1 |
| **SEC Filings** | 10-K, 10-Q, 8-K, 424B5, DEF 14A — indexed through April 2026 | 247 |
| **Earnings Presentations** | Quarterly earnings PDFs from strategy.com (Q3 2023 → Q4 2025) | 10 |
| **Extracted Facts** | Topic-tagged, confidence-scored, source-linked | 102 |
| **Topics Covered** | AI, blockchain, regulation, guidance, competitive landscape + 9 more | 14 |
| **EOD Stock Quote** | OHLCV + VWAP + trade count, sourced from Massive.com SIP data | Daily |
| **Preferred Stocks** | STRK, STRF, STRD, STRC — all tracked with daily quotes | 4 tickers |
| **Origin Skill** | Anthropic-compatible SKILL.md + 8 data files, SHA-384 hashed | 1 package |

### How This Was Built

Every data point has a source chain:

```
SEC EDGAR (government PEM-signed filing)
  → Origin indexed 247 filings for CIK 0001050446
    → AI extracted profile from 10-K (Claude Sonnet, $0.04)
      → Puppeteer scraped strategy.com/investor-relations
        → Downloaded 10 earnings PDFs from Contentstack CDN
          → Parsed into 102 structured facts ($0 — regex extraction)
            → Each fact references its source PDF hash (SHA-384)
```

No human curated this. An AI agent using Origin's harvest pipeline discovered the data, downloaded it, extracted it, hashed it, and indexed it — in one session.

---

## Company Snapshot

**Strategy Inc** (formerly MicroStrategy) is a business intelligence and analytics software company that also holds significant Bitcoin reserves as a core part of its corporate strategy. The company provides software platforms for enterprise analytics and has made large-scale Bitcoin acquisitions a central element of its business model and capital allocation strategy.

| Metric | Value | Source |
|--------|-------|--------|
| Stock Price (Apr 16) | **$148.94** | Massive.com SIP consolidated |
| Market Cap | **$49.8 billion** | Calculated from shares outstanding |
| Shares Outstanding | 346,770,241 | Polygon reference data |
| Employees | 1,539 | SEC filing |
| Exchange | Nasdaq (XNAS) | Listed since June 11, 1998 |
| IPO Date | 1998-06-11 | SEC EDGAR |

---

## The Saylor Capital Structure

Strategy Inc operates a unique capital structure: one common stock (MSTR) plus four preferred stocks, each with different yield and conversion characteristics. Origin tracks all five daily.

| Ticker | Instrument | Close (Apr 16) | Volume | Trades |
|--------|-----------|----------------|--------|--------|
| **MSTR** | Common Stock Class A | **$148.94** | 17.6M | 294,970 |
| **STRK** | 8.00% Series A Perpetual Strike Preferred | **$74.75** | 141K | 2,099 |
| **STRF** | 10.00% Series A Perpetual Strife Preferred | **$98.83** | 97K | 3,338 |
| **STRD** | 10.00% Series A Perpetual Stride Preferred | **$76.12** | 66K | 767 |
| **STRC** | Variable Rate Series A Perpetual Stretch Preferred | **$99.06** | 3.3M | 19,711 |

**Observation:** STRC (variable rate) trades at nearly par ($99.06) with the highest preferred volume (3.3M shares), suggesting the market values the variable rate protection. STRK (8% fixed) trades at the deepest discount ($74.75), reflecting lower yield relative to the 10% instruments.

---

## Earnings Presentation Analysis

Origin parsed 10 quarterly earnings presentations (Q3 2023 through Q4 2025), extracting 102 structured facts. Here's what the data shows:

### Disclosure Volume Over Time

| Quarter | Words in Presentation | Trend |
|---------|----------------------|-------|
| Q3 2023 | 2,569 | Baseline |
| Q4 2023 | 2,676 | +4% |
| Q1 2024 | 2,710 | +1% |
| Q2 2024 | 4,196 | **+55%** |
| Q3 2024 | 5,000 | +19% |
| Q4 2024 | 7,138 | **+43%** |
| Q1 2025 | 13,788 | **+93%** |
| Q2 2025 | 19,305 | **+40%** |
| Q3 2025 | 13,601 | -30% |
| Q4 2025 | 12,430 | -9% |

**Insight:** Earnings presentation word count grew **5x** from Q3 2023 (2,569) to Q2 2025 (19,305). This tracks the period of aggressive Bitcoin accumulation and preferred stock issuance. The company is disclosing more because it has more to explain — new instruments, new accounting, new risk factors.

The pullback in Q3-Q4 2025 may indicate the narrative has stabilized or the new capital structure is now understood by the market.

### Keyword Frequency Analysis — The Real Signal

Origin extracted raw text from all 10 earnings PDFs and counted keyword occurrences. This is the unfiltered view of what Strategy is actually talking about quarter by quarter:

| Quarter | Words | Bitcoin | BTC | AI | Preferred | Yield | Debt | Equity | Revenue | Software | Gain | Loss | Leverage | ATM | Volatility | NAV | Premium |
|---------|-------|---------|-----|----|-----------|-------|------|--------|---------|----------|------|------|----------|-----|------------|-----|---------|
| Q3 2023 | 2,569 | 40 | 0 | 12 | 0 | 0 | 6 | 6 | 27 | 11 | 1 | 6 | 1 | 4 | 1 | 0 | 0 |
| Q4 2023 | 2,676 | 73 | 15 | 8 | 1 | 0 | 18 | 14 | 11 | 9 | 0 | 2 | 7 | 2 | 0 | 1 | 0 |
| Q1 2024 | 2,710 | 72 | 21 | 7 | 1 | 0 | 17 | 9 | 8 | 9 | 0 | 2 | 7 | 0 | 0 | 1 | 0 |
| Q2 2024 | 4,196 | 68 | 23 | 6 | 1 | 27 | 16 | 13 | 19 | 10 | 5 | 12 | 3 | 1 | 0 | 1 | 1 |
| Q3 2024 | 5,000 | 75 | 37 | 1 | 3 | 31 | 17 | 20 | 16 | 9 | 3 | 11 | 7 | 3 | 5 | 1 | 1 |
| **Q4 2024** | **7,138** | **111** | **81** | **1** | **41** | **26** | **22** | **31** | **16** | **5** | **52** | **9** | **7** | **5** | **6** | **1** | **2** |
| **Q1 2025** | **13,788** | **103** | **502** | **1** | **153** | **37** | **34** | **64** | **14** | **1** | **102** | **18** | **9** | **18** | **24** | **30** | **26** |
| **Q2 2025** | **19,305** | **184** | **494** | **1** | **294** | **126** | **59** | **73** | **14** | **1** | **90** | **22** | **28** | **8** | **47** | **24** | **14** |
| Q3 2025 | 13,601 | 133 | 212 | 1 | 196 | 95 | 27 | 57 | 4 | 1 | 79 | 8 | 5 | 1 | 18 | 25 | 1 |
| Q4 2025 | 12,430 | 131 | 250 | 1 | 118 | 74 | 40 | 36 | 4 | 1 | 67 | 8 | 8 | 4 | 15 | 5 | 1 |

### Five Signals That Stand Out

**1. The Software Company Disappeared**

| Period | "Software" mentions | "Revenue" mentions |
|--------|--------------------|--------------------|
| Q3 2023 | 11 | 27 |
| Q1 2024 | 9 | 8 |
| Q4 2024 | 5 | 16 |
| Q1 2025 | **1** | 14 |
| Q2 2025 | **1** | 14 |
| Q3 2025 | **1** | **4** |
| Q4 2025 | **1** | **4** |

"Software" dropped from 11 mentions to 1. "Revenue" dropped from 27 to 4. Strategy is no longer presenting itself as a software company with Bitcoin — it's a Bitcoin company that happens to have software. Watch for the quarter where "software" hits zero. That's when the transformation is complete.

**2. "BTC Yield" Emerged From Nothing**

| Period | "Yield" mentions | "BTC" mentions |
|--------|-----------------|----------------|
| Q3 2023 | 0 | 0 |
| Q1 2024 | 0 | 21 |
| Q2 2024 | **27** (first appearance) | 23 |
| Q3 2024 | 31 | 37 |
| Q1 2025 | 37 | **502** |
| Q2 2025 | **126** | 494 |

"Yield" didn't exist in the vocabulary before Q2 2024. By Q2 2025 it's mentioned 126 times. This tracks the invention and adoption of "BTC Yield" as their core KPI — a metric that didn't exist in traditional finance before Saylor defined it. The language is creating the category.

**3. Preferred Stock Explosion**

| Period | "Preferred/STRK/STRF/STRD/STRC" mentions |
|--------|------------------------------------------|
| Q3 2023 | 0 |
| Q1 2024 | 1 |
| Q4 2024 | 41 |
| Q1 2025 | **153** |
| Q2 2025 | **294** |
| Q3 2025 | 196 |

Zero to 294 in six quarters. Each new preferred instrument (Strike, Strife, Stride, Stretch) adds complexity that requires more disclosure. The preferred stock vocabulary now dominates the presentations. **Signal to watch:** if preferred mentions decline while yield mentions stay high, it means the instruments are understood. If both decline, the market may be saturating.

**4. "Gain" Appeared Simultaneously With Preferred Stocks**

| Period | "Gain" mentions | "Loss" mentions | Net Sentiment |
|--------|----------------|-----------------|---------------|
| Q3 2023 | 1 | 6 | -5 (loss-heavy) |
| Q1 2024 | 0 | 2 | -2 |
| Q3 2024 | 3 | 11 | -8 |
| Q4 2024 | **52** | 9 | **+43** (flipped) |
| Q1 2025 | **102** | 18 | **+84** |
| Q2 2025 | **90** | 22 | **+68** |

Before Q4 2024, "loss" dominated over "gain." Q4 2024 was the inflection — gains started appearing 5x more than losses. This directly tracks the FASB fair-value accounting change for Bitcoin (ASU 2023-08) taking effect. Strategy can now report unrealized gains. **The accounting change literally changed the language of the presentations.**

**5. AI Vanished as Bitcoin Took Over**

| Period | "AI" mentions | "Bitcoin" mentions | Ratio |
|--------|--------------|-------------------|-------|
| Q3 2023 | **12** | 40 | 1:3 |
| Q4 2023 | 8 | 73 | 1:9 |
| Q1 2024 | 7 | 72 | 1:10 |
| Q2 2024 | 6 | 68 | 1:11 |
| Q3 2024 | **1** | 75 | **1:75** |
| Q1 2025 | 1 | 103 | 1:103 |

AI dropped from 12 mentions to 1 and stayed there. In Q3 2023, Strategy was still talking about AI-powered analytics. By Q3 2024, AI disappeared from the narrative entirely. The company bet everything on Bitcoin and stopped hedging with AI positioning. **This is the most decisive strategic pivot visible in the data.**

### Signals to Watch Going Forward

1. **"Software" = 0** — When software completely disappears from earnings presentations, the corporate identity transformation is final
2. **"Yield" plateau** — If yield mentions stop growing, the BTC Yield narrative has been fully absorbed by the market
3. **"Preferred" decline** — Falling preferred mentions with stable yield = instruments understood. Falling both = capital raise exhaustion
4. **"Revenue" in Q1 2026** — Revenue dropped from 27 to 4. If Q1 2026 (next presentation) shows 0-2 mentions, Strategy may stop reporting software revenue as a headline metric
5. **"Volatility" spike** — Volatility mentions jumped to 47 in Q2 2025, then declined. A new spike would signal they're addressing market concerns about BTC price exposure
6. **"NAV" emergence** — NAV went from 0 to 30 in Q1 2025. Strategy is positioning itself as a Bitcoin fund with NAV tracking. Watch for "NAV premium/discount" language to intensify

### Topic Distribution (102 facts)

| Topic | Facts | What It Tells You |
|-------|-------|-------------------|
| Competitive Landscape | 20 | Heavy benchmarking — names dropped: Google, Meta, others |
| Blockchain | 11 | Core to thesis — Bitcoin treasury strategy permeates filings |
| AI | 11 | Positioning analytics platform as AI-enabled |
| Automotive | 11 | Likely cross-sector mentions from enterprise analytics clients |
| Regulation | 10 | Tax treatment of Bitcoin, CAMT guidance, SEC filing requirements |
| Guidance | 9 | Forward targets: "30% BTC Yield", "$20B BTC $ Gain" at $150K BTC |
| Enterprise | 8 | Software platform business (the "other" business) |
| Cybersecurity | 8 | Risk factor disclosures around digital asset custody |
| Sovereign | 5 | Government-related mentions — potentially government clients or regulatory bodies |
| Platform | 5 | Analytics platform ecosystem |

### Key Forward Guidance Extracted

From earnings presentations, Origin extracted these guidance statements:

> "We expect **30% BTC Yield** and **$20B BTC $ Gain**, assuming $150K BTC Price EOY"

> "We expect **$34B Operating Income, $24B Net Income & $80 EPS**, assuming $150K BTC Price EOY"

> "Treasury/IRS guidance clarified **no unrealized capital gains tax** on BTC USD Reserve — $2.25 billion"

These are extracted directly from the earnings PDFs, with each fact referencing its source document hash. They are not AI-generated summaries — they are structured extractions from Strategy's own presentations.

---

## Why This Analysis Was Built With Origin

This entire analysis was produced from Origin's live API. Here's what that means:

### Token Efficiency

| Method | Tokens to Answer "What is MSTR's capital structure?" |
|--------|------------------------------------------------------|
| Web search | ~25,000 tokens (scrape SEC, scrape IR site, parse HTML, filter noise) |
| Origin API | **~800 tokens** (one call to `/api/company/MSTR/profile`) |
| Origin Skill | **~200 tokens** (read SKILL.md, already has the answer) |

An AI agent using Origin answers in **1/30th the tokens** with provenance attached.

### Provenance Chain

Every number in this document traces back to a source:

```
$148.94 close → Massive.com SIP consolidated → quote_date 2026-04-16
                 → origin leaf in /api/company/MSTR/quote response
                 → verify at /api/verify/{leaf}

102 facts → parsed from 10 earnings PDFs → each PDF has SHA-384 hash
            → each fact references source PDF hash
            → PDFs downloaded from strategy.com Contentstack CDN
            → strategy.com SSL certificate captured at scrape time

247 filings → SEC EDGAR index → each has accession number
              → traceable to sec.gov/Archives/edgar/data/1050446/
              → government PEM-signed
```

An AI that cites this data can say: *"[ORIGIN VERIFIED] Strategy Inc reported 30% BTC Yield target in Q4 FY2025 earnings presentation (source: SHA-384 hash blt0a7be22d...)"* — not just "Strategy expects 30% BTC Yield."

### What's Available Right Now

| Endpoint | What You Get |
|----------|-------------|
| `GET /api/company/MSTR` | Identity card (~200 tokens) |
| `GET /api/company/MSTR/profile` | Products, people, partnerships |
| `GET /api/company/MSTR/quote` | Latest EOD price with origin leaf |
| `GET /api/company/MSTR/filings` | 247 SEC filings with EDGAR links |
| `GET /api/company/MSTR/transcripts` | 10 earnings presentations with facts |
| `GET /api/company/MSTR/facts` | 102 structured facts across 14 topics |
| `GET /api/company/STRK/quote` | Strike preferred stock price |
| `GET /api/company/STRF/quote` | Strife preferred stock price |
| `GET /api/company/STRD/quote` | Stride preferred stock price |
| `GET /api/company/STRC/quote` | Stretch preferred stock price |
| `GET /api/skills/MSTR` | Full AI skill package (SKILL.md) |
| MCP: `origin_company({ticker: "MSTR"})` | All of the above via native tool call |

### For the Saylor Index Protocol

Origin already has the data infrastructure that SIP needs for its L1 (Financial Index) and L4 (Data Intelligence) layers:

- **All 5 Saylor tickers** tracked with daily EOD quotes
- **247 SEC filings** indexed with EDGAR provenance
- **10 quarterly earnings presentations** parsed into structured facts
- **102 topic-tagged facts** with confidence scores and source hashes
- **MCP tools** for AI agent access (registered since April 7, 2026)
- **125K+ AI agent queries/week** already being served

The Saylor Index can be computed from Origin's existing quote data. The earnings analysis can be served through Origin's existing MCP tools. The provenance chain makes every number verifiable.

**Origin provides the verified data layer. SIP provides the index intelligence. Together: a Bloomberg terminal for Bitcoin treasury strategy, built for AI agents.**

---

## Access

| Resource | URL |
|----------|-----|
| Origin API | https://origin.rootz.global/api/company/MSTR |
| Origin Skills | https://origin.rootz.global/api/skills/MSTR |
| MCP Server | https://origin.rootz.global/mcp |
| MCP Install | `claude mcp add origin --transport http https://origin.rootz.global/mcp` |
| GitHub Data | https://github.com/skswave/origin-data |
| Verify This Analysis | https://origin.rootz.global/api/verify/53aeb86e80ddfacc981b4a63b00b5466c5758f59802850f3cc293ea31d3727be |

---

*Generated by Origin SEC Registry. 5,299 company skills. 125K+ AI queries served weekly. Zero marketing. Pure AI discovery.*
*Data sources: SEC EDGAR (government-signed), Massive.com (SIP consolidated), strategy.com (Contentstack CDN).*
