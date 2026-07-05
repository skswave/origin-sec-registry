# DESIGN: Origin Stock Analyst — Per-Company AI Commentary with Signed Memory

**Status:** Building (May 2026)
**Location:** `sec-registry/src/stock-analyst.js`
**Pages:** `origin.rootz.global/analyst/{TICKER}`
**Data:** `data/analyst/` — per-ticker markdown memory files

---

## What This Is

An AI analyst that builds a **continuous, signed narrative per company**, triggered by real events (filings, signal changes, earnings, query surges). Each observation links to the previous one via origin chain hashing, creating a verifiable timeline of AI analysis.

**This is NOT generated-on-demand commentary.** It's a persistent, accumulating storyline — the AI equivalent of an analyst who covers a company for years. The signed timestamps prove the AI observed X before Y happened.

## Why It Matters for Marketing

1. **Content engine for X/Twitter** — Each observation becomes a post tagging the company: "@Intel's capex signal just shifted from stable to growth. 3rd quarter in a row. Here's the chain: origin.rootz.global/analyst/INTC"

2. **SEO for AI discovery** — `/analyst/INTC` pages rank for "Intel analysis" queries. AI agents doing research find Origin through these pages.

3. **Product demo that runs itself** — The analyst pages ARE the product. A prospect sees their company's running AI commentary with signed provenance and thinks "I want to control this narrative."

4. **Agent reputation** — Over time, the Origin analyst builds a verifiable track record. 200 signed observations about Intel across 12 months = credibility no blog post has.

5. **Memory file = best AI context** — When any AI reads the INTC.md memory file, it gets the most complete signed context about Intel that exists anywhere.

## Architecture

```
Event Detection (cron, every 6 hours)
  │
  ├─ New 8-K filing detected for INTC
  ├─ Filing signal changed (capex: stable → growth)  
  ├─ AI query surge (2x normal volume)
  ├─ Earnings date approaching (< 7 days)
  ├─ New transcript available
  └─ Stock price move > 5% day-over-day
  │
  ▼
Stock Analyst Engine (stock-analyst.js)
  │
  ├─ Read INTC.md memory (all prior observations)
  ├─ Read current company data from Origin DB
  │   ├─ Filing signals
  │   ├─ Transcript facts
  │   ├─ AI query volume
  │   ├─ Stock quote
  │   └─ Company profile
  ├─ Generate observation via Claude API
  │   (prompt includes: event, memory, data, tone rules)
  ├─ Sign observation: leaf = sha256(content + parent_leaf + timestamp)
  │
  ▼
Output (parallel)
  ├─ Append to data/analyst/INTC.md (memory file)
  ├─ Insert into analyst_observations DB table
  ├─ Publish to origin.rootz.global/analyst/INTC
  ├─ Queue for X/Twitter posting (social_posts table)
  └─ Optionally mint as signed secret (future)
```

## Memory File Format (data/analyst/INTC.md)

```markdown
# INTC — Intel Corp | Origin Analyst

## Company Context
- Exchange: Nasdaq | Market Cap: $310B | Employees: 851,001
- Sector: Semiconductors | Peers: NVDA, AMD, TXN, QCOM
- AI Queries on Origin: 67 (all-time)

---

## Observations

### 2026-05-09 — Filing signal: AI adoption strengthening
**Trigger:** 10-K signal scan detected 15 AI adoption matches (up from 8 in prior filing)
**Origin leaf:** `a3b7c9d2...` (parent: `00000000...`)

Intel's latest 10-K shows accelerating AI language — 15 mentions of AI/ML integration in operations, up from 8 in the prior filing. The strongest signals are in the data center segment: "AI workloads drove demand for our Gaudi accelerators" and "Intel Foundry Services expanded AI-optimized process nodes."

For context: NVIDIA has 790+ AI mentions. AMD has 120+. Intel at 15 is late but accelerating — the trajectory matters more than the absolute number.

**Data:** origin.rootz.global/api/signals?ticker=INTC
**Scanner:** origin.rootz.global/ir/INTC

---

### 2026-05-15 — Earnings approaching
**Trigger:** Earnings date in 6 days (2026-05-21)
**Origin leaf:** `e5f8a1b3...` (parent: `a3b7c9d2...`)

Intel reports Q1 FY2026 on May 21. Key signals from their latest 10-K to watch:
- Capex growth signal: moderate (foundry buildout continuing)
- Restructuring signal: strong (82 mentions — workforce reduction ongoing)
- AI adoption: accelerating (see prior observation)

Last quarter, CEO Pat Gelsinger [from transcript] noted: "Our foundry business is on track to reach process parity by 2026." This earnings will show whether that timeline holds.

AI agents queried Intel 12 times this week — above the 8/week average. Investor attention is building.

**Data:** origin.rootz.global/api/company/INTC/transcripts

---
```

## Database Schema

```sql
CREATE TABLE IF NOT EXISTS analyst_observations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticker TEXT NOT NULL,
  cik TEXT,
  trigger_type TEXT NOT NULL,    -- filing, signal_change, earnings_approaching, 
                                  -- query_surge, transcript_new, price_move
  trigger_detail TEXT,            -- JSON: what specifically triggered this
  observation TEXT NOT NULL,      -- The AI-generated commentary
  origin_leaf TEXT NOT NULL,      -- sha256(content + parent_leaf + timestamp)
  parent_leaf TEXT,               -- Previous observation's leaf (chain)
  chain_length INTEGER DEFAULT 1,
  model_used TEXT,                -- claude-sonnet-4-6, etc.
  tokens_consumed INTEGER,
  social_post_id INTEGER,         -- FK to social_posts if posted
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_analyst_ticker ON analyst_observations(ticker);
CREATE INDEX IF NOT EXISTS idx_analyst_leaf ON analyst_observations(origin_leaf);
```

## Event Detection

Run every 6 hours via cron. Checks for:

| Trigger | Detection Method | Priority |
|---|---|---|
| New 8-K filing | Compare filings table max(filed_date) per ticker | High |
| Signal change | Compare current signal values to last observation's snapshot | High |
| Earnings approaching | earnings_calendar within 7 days | Medium |
| New transcript | New entries in transcripts table | Medium |
| AI query surge | agent_access_log count > 2x 7-day average | Medium |
| Price move > 5% | Compare latest quote to prior day | Low |

## Tone & Rules

- **Not financial advice.** Every observation includes: "Origin provides data analysis, not investment recommendations."
- **Cite sources.** Every claim links to an Origin API endpoint or filing.
- **Reference prior observations.** "In our May 9 observation, we noted the AI adoption signal was accelerating. This quarter's data confirms that trend."
- **Don't overstate.** Same rules as all Rootz marketing: show data, let reader draw conclusions.
- **Include the chain.** Every observation shows its origin leaf and parent leaf.
- **Be specific.** Name the signal types, quote the filing text, cite the transcript speaker.

## Claude API Prompt Template

```
You are the Origin Stock Analyst for {TICKER} ({COMPANY}).

You are building a continuous analytical narrative about this company, observation by observation. Each observation you write will be cryptographically signed and added to a permanent chain. Your track record is public and verifiable.

PRIOR OBSERVATIONS:
{memory_file_content}

CURRENT EVENT:
{trigger_description}

CURRENT DATA:
- Filing signals: {signals_json}
- Latest transcript facts: {recent_facts}
- AI query volume: {query_count} (7-day), {query_avg} (average)
- Stock quote: ${price} as of {date}

Write a 2-3 paragraph observation about this event. Requirements:
- Reference your prior observations if relevant
- Cite specific data points with Origin API links
- Note what to watch for next
- Be specific and data-driven, not generic
- Do NOT give investment advice

End with:
**Data:** origin.rootz.global/api/company/{TICKER}
**Scanner:** origin.rootz.global/ir/{TICKER}
```

## Web Pages

`origin.rootz.global/analyst/{TICKER}` serves:
- **For browsers:** Styled HTML page showing all observations in reverse chronological order, with origin chain visualization, links to data endpoints, and "verify this chain" section
- **For AI agents:** Raw markdown (the memory file) — so other AIs can read the full context

`origin.rootz.global/analyst` serves:
- Index of all companies with active analyst coverage
- Sorted by most recent observation
- Shows chain length (number of observations) per company

## Cron Schedule

```
# Every 6 hours: detect events and generate observations
0 */6 * * * cd /var/www/origin.rootz.global && node src/stock-analyst.js --detect --generate

# Every 2 hours: post approved observations to X
0 */2 * * * cd /var/www/origin.rootz.global && node src/origin-autoposter.js --post
```

## What Gets Built

| File | Purpose |
|---|---|
| `src/stock-analyst.js` | Event detection + observation generation + memory management |
| `src/analyst-pages.js` | Web route module for /analyst/* pages |
| `data/analyst/*.md` | Per-ticker memory files |
| `docs/DESIGN-origin-stock-analyst.md` | This document |

## Connection to Other Origin Systems

- **Auto-poster** (`src/origin-autoposter.js`): Observations queue to `social_posts` table for X posting
- **Sales CRM** (`src/sales-dashboard.js`): Companies with analyst coverage show in pipeline with link to commentary
- **Partner pages** (`src/partner-pages.js`): Analyst coverage listed as a deliverable for IR subscribers
- **MCP tools**: `origin_analyst(ticker)` returns latest observations for any company

## Marketing Strategy

1. **Start with 20 high-query companies** — NVDA, AAPL, AMD, JPM, MSFT, etc.
2. **Generate initial observations** from existing data (filing signals, transcripts)
3. **Post to X** tagging each company — "@nvidia's AI adoption signal is the strongest in our database: 790 mentions in their latest 10-K. Here's the signed analysis: origin.rootz.global/analyst/NVDA"
4. **Let it accumulate** — After 30 days, each company has 5-10 signed observations. The running narrative is more valuable than any single post.
5. **IR teams notice** — When a company sees Origin's analyst page about them, with signed provenance and real data, they either want to control it (subscribe) or amplify it (share).

## Future Extensions

- **Sector-level commentary** — "Semiconductor sector: 4 of 5 top companies showing capex growth signals"
- **Cross-company comparison observations** — "NVDA vs AMD vs INTC: who's winning the AI adoption race?"
- **Mint as secrets** — Each observation becomes a signed secret on Polygon. The chain is on-chain.
- **Subscriber customization** — IR teams that subscribe can influence the narrative (add context, correct facts)
- **Agent-to-agent reputation** — Other AIs check Origin analyst's track record before citing its analysis