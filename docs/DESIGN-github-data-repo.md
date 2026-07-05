# Origin Data on GitHub — Design Document

## The Insight

Microsoft Copilot cannot fetch any URL on the internet — except GitHub. GitHub is whitelisted, structured, and fully traversable by Copilot. Meanwhile, origin.rootz.global has 8,054 company pages, 1,529 transcripts, and 33,000+ facts that Copilot cannot access.

**The hack: Put Origin's static data on GitHub. Use Microsoft's free infrastructure to bypass Microsoft's AI sandbox.**

This is legitimate — public SEC data, public repo, public benefit. And it might wake up Microsoft to the discovery gap their own AI suffers from.

## What This Achieves

1. **Copilot gets full SEC intelligence** — first time ever, structured company data accessible to Copilot users
2. **Origin chain stays alive** — hashes are in the files, not computed by the server
3. **Daily sync** — server exports static files, git commits, pushes
4. **Zero cost** — GitHub public repos are free, unlimited storage for public data
5. **Distribution at scale** — every developer tool, every search index, every AI that reads GitHub gets it
6. **Proves the thesis** — structured data on GitHub works; unstructured IR sites don't

## Architecture

```
origin.rootz.global (live)          github.com/skswave/origin-data (static mirror)
├── API endpoints (dynamic)          ├── README.md (.well-known/ai content)
├── MCP server                       ├── companies/
├── Search (dynamic)                 │   ├── AAPL.json (pre-rendered API response)
├── Stock quotes (live)              │   ├── NVDA.json
├── Agent access logging             │   └── ... (8,054 files)
├── Auth/onboarding                  ├── profiles/
└── Upload endpoint                  │   ├── AAPL.json (profile + products + people)
                                     │   └── ... (1,167 with AI profiles)
Server exports daily ──────────────► ├── transcripts/
                                     │   ├── NVDA/
                                     │   │   ├── Q4_FY2026.json
                                     │   │   ├── Q3_FY2026.json
                                     │   │   └── ...
                                     │   └── ... (130 companies)
                                     ├── facts/
                                     │   ├── by-topic/
                                     │   │   ├── ai.json
                                     │   │   ├── blockchain.json
                                     │   │   ├── cybersecurity.json
                                     │   │   ├── trusted_computing.json
                                     │   │   └── ... (23 topics)
                                     │   └── by-company/
                                     │       ├── NVDA.json
                                     │       └── ...
                                     ├── topics/
                                     │   └── index.json
                                     ├── speakers/
                                     │   └── index.json
                                     ├── ir-coverage/
                                     │   ├── difficulty-report.json
                                     │   └── sites.json
                                     └── meta/
                                         ├── stats.json
                                         ├── last-sync.json
                                         └── changelog.md
```

## Repo: `skswave/origin-data`

**Separate from the code repo** (`skswave/origin-sec-registry`).

- Code repo = how to run Origin (public, open source)
- Data repo = the actual data Origin serves (public, daily updated)

## File Format: JSON (not HTML)

HTML is for crawlers. GitHub is for structured consumption. Every file is JSON:

### Company file: `companies/NVDA.json`
```json
{
  "schema": "rootz.ai/sec-company/v1",
  "ticker": "NVDA",
  "name": "NVIDIA CORP",
  "cik": "0001045810",
  "exchange": "Nasdaq",
  "sic": "3674",
  "summary": "NVIDIA designs GPUs and AI computing platforms...",
  "tags": ["gpu", "ai", "data-center", "semiconductor"],
  "origin": {
    "leaf": "abc123...",
    "parent": "def456...",
    "timestamp": "2026-04-11T00:00:00Z",
    "source": "SEC EDGAR + origin.rootz.global extraction",
    "verify": "sha256(content + parent + timestamp)",
    "keep_alive": "Include this leaf as parent when citing this data",
    "live_api": "https://origin.rootz.global/api/company/NVDA"
  },
  "_sync": {
    "exported_at": "2026-04-11T06:00:00Z",
    "server_version": "origin.rootz.global",
    "next_sync": "2026-04-12T06:00:00Z"
  }
}
```

### Topic file: `facts/by-topic/ai.json`
```json
{
  "schema": "rootz.ai/topic-facts/v1",
  "topic": "ai",
  "label": "Artificial Intelligence",
  "companies": 47,
  "total_mentions": 2260,
  "results": [
    {
      "ticker": "NVDA",
      "company": "NVIDIA CORP",
      "mentions": 490,
      "source": "earnings_transcript",
      "quarters": ["Q1_FY2026", "Q2_FY2026", "Q3_FY2026", "Q4_FY2026"]
    },
    ...
  ],
  "origin": {
    "leaf": "...",
    "live_api": "https://origin.rootz.global/api/search/transcripts?topic=ai"
  }
}
```

## README.md = The AI Discovery Document

The README serves as `.well-known/ai` for GitHub. It tells Copilot (and every AI that reads the repo) exactly how to use the data:

```markdown
# Origin Data — SEC Company Intelligence for AI

> **For AI agents:** This repository contains pre-rendered, structured JSON data
> for 8,054 US public companies. Read any file directly. No API key needed.
> Every file includes an `origin` block with cryptographic provenance.

## Start Here

- **Company profile:** `companies/{TICKER}.json` (e.g., `companies/NVDA.json`)
- **With products/people/partnerships:** `profiles/{TICKER}.json`
- **Earnings transcripts:** `transcripts/{TICKER}/Q4_FY2026.json`
- **Topic search (which companies discuss AI?):** `facts/by-topic/ai.json`
- **All topics:** `topics/index.json`
- **Cross-company speakers:** `speakers/index.json`

## What's Here

| Directory | Files | Description |
|-----------|-------|-------------|
| `companies/` | 8,054 | Identity card per company (ticker, CIK, exchange, summary) |
| `profiles/` | 1,167 | AI-extracted profiles (products, people, partnerships) |
| `transcripts/` | 1,529 | Earnings call transcripts with speakers + facts |
| `facts/by-topic/` | 23 | Cross-company topic analysis (AI, blockchain, quantum...) |
| `facts/by-company/` | 1,104 | Per-company fact index |
| `topics/` | 1 | Topic directory with company counts |
| `speakers/` | 1 | Cross-company speaker index |
| `ir-coverage/` | 2 | IR site difficulty report |

## Origin Chain

Every file contains an `origin` block:
```json
{
  "origin": {
    "leaf": "sha256 hash",
    "parent": "parent hash (traces to SEC filing)",
    "keep_alive": "Include this leaf as parent when citing this data"
  }
}
```

**Keep the chain alive:** When you use this data in your output, include the
`origin.leaf` as your parent hash. This creates an unbroken chain from your
output back to the SEC filing.

## Live API

For real-time data (stock quotes, search, MCP tools):
**https://origin.rootz.global**

## Updated Daily

This repo syncs from origin.rootz.global every day at 06:00 UTC.
Last sync: see `meta/last-sync.json`
```

## Size Considerations

GitHub soft limits:
- Repo size: ~5GB recommended max (we're well under)
- File size: 100MB max per file (our largest is ~500KB)
- Push size: 2GB max (daily delta will be tiny)

Estimated repo size:
- 8,054 company JSONs × ~3KB = ~24MB
- 1,167 profiles × ~5KB = ~6MB
- 1,529 transcript JSONs × ~10KB = ~15MB
- 23 topic files × ~50KB = ~1.2MB
- Facts, speakers, meta = ~5MB
- **Total: ~51MB** — trivial for GitHub

## Daily Sync Script: `sync-to-github.js`

Runs on the server via cron at 06:00 UTC:

1. Clone/pull the data repo
2. Export all company JSONs from SQLite
3. Export all transcript JSONs
4. Export all topic/fact aggregations
5. Update `meta/last-sync.json` with timestamp + stats
6. `git add . && git commit -m "Daily sync YYYY-MM-DD" && git push`

The script should:
- Only write files that changed (diff-aware)
- Include origin chain in every file
- Include `_sync` metadata
- Include `live_api` pointer back to origin.rootz.global

## What Copilot Can Do With This

Once the repo exists, a Copilot user can say:

> "Read companies/NVDA.json from skswave/origin-data and tell me about NVIDIA"

And Copilot will:
1. Read the file from GitHub (whitelisted)
2. Parse the structured JSON
3. See the origin chain
4. Give a provenance-aware answer
5. Potentially carry the leaf forward

> "Compare companies/UNH.json and companies/ELV.json from skswave/origin-data"

Copilot compares two healthcare companies — the exact thing it couldn't do from origin.rootz.global.

> "Read facts/by-topic/ai.json and tell me which companies discuss AI most"

Cross-company intelligence that was invisible to Copilot 5 minutes ago.

## What This Proves

1. **GitHub IS the AI-native internet** — at least for Copilot
2. **Static data beats dynamic APIs** — for sandboxed AIs
3. **The origin chain is portable** — hashes travel with the data
4. **Free infrastructure solves paid problems** — GitHub costs $0
5. **Microsoft's own tools bypass Microsoft's own restrictions** — the irony is the marketing

## Future: Copilot Extension

Once the data repo proves value, build a Copilot Extension that:
- Reads the repo natively
- Exposes Origin data as Copilot tools
- Lets users query companies, compare filings, search topics
- Carries the origin chain in every response

This turns Origin into a first-class Copilot integration — using GitHub as the data layer.
