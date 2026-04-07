# Origin SEC Registry — AI Context

## What This Is
SEC AI Registry serving verified public company data at origin.rootz.global. Built April 6-7, 2026. Every response includes a cryptographic origin leaf for provenance chain tracking.

## Live Service
- **URL:** https://origin.rootz.global
- **MCP Registry:** `io.github.skswave/origin-sec-registry`
- **GitHub:** https://github.com/skswave/origin-sec-registry
- **Google Search Console:** Verified, 165 pages indexed

## Architecture
```
SEC EDGAR (PEM-signed filings)
  → origin.rootz.global (extracts, structures, signs)
    → API: /api/company/{TICKER} (Layer 0-3)
    → HTML: /company/{TICKER}.html (for crawlers + AI web fetchers)
    → MCP: POST /mcp (6 tools, Streamable HTTP)
    → Directory: /companies (A-Z index for AI navigation)
```

## Database
- SQLite at `data/registry.db` (436 MB)
- 8,062 companies, 1,190,519 filings indexed
- 125+ companies with AI-extracted profiles (Fortune 500 + key tech)
- People tracking with cross-company career paths

## Key Files
```
src/
  db.js           — SQLite schema (companies, people, products, partnerships, filings, feedback, agent_access_log)
  server.js       — Express API + HTML pages + MCP endpoint + metrics + feedback
  mcp-server.js   — Standalone stdio MCP server (6 tools)
  puller.js       — SEC EDGAR data puller (rate-limited, 8 req/sec)
  extractor.js    — AI extraction pipeline (Claude Sonnet, dotenv for API key)
  seed-wave.js    — Wave Systems hand-curated first entry
server.json       — MCP registry manifest (published)
.env              — Anthropic API key (on server only, not in git)
extract-overnight.sh — Batch extraction script for server
```

## Server Deployment
- Oracle Cloud: 141.148.25.214
- SSH: `ssh -i ~/.ssh/rootz_deploy ubuntu@141.148.25.214`
- App: `/var/www/origin.rootz.global/`
- PM2: `origin-registry` on port 3400
- Nginx: reverse proxy, SSL via certbot
- Extraction cron runs nightly

## The Origin Chain
Every response includes:
```json
{
  "origin": {
    "leaf": "sha256(content + parent + timestamp)",
    "parent": "sha256 of source SEC filing(s)",
    "timestamp": "ISO 8601",
    "source": "SEC accession number(s)",
    "keep_alive": "Include this leaf as parent when citing this data"
  }
}
```

## Key Discovery: HTML Links Required for AI Navigation
Tested April 7, 2026 across Claude Code, Claude.ai, ChatGPT, Grok:
- AI web fetchers CANNOT follow URLs in JSON documents
- AI web fetchers CAN follow HTML `<a href>` links
- Solution: Yahoo-style HTML directory at /companies with A-Z index
- Claude.ai navigated: /companies → /companies/I → /api/company/IBM

## MCP Tools
| Tool | Description |
|------|------------|
| origin_company | Company identity by ticker (~200 tokens) |
| origin_profile | People, products, partnerships (~800 tokens) |
| origin_timeline | Quarter-by-quarter history (~2000 tokens) |
| origin_person | Career path across companies |
| origin_search | Cross-company keyword search |
| origin_filings | SEC filing index with EDGAR links |

## Next Steps
- Transcript pipeline (earnings calls from company IR pages)
- Stock quote Merkle trees (Polygon.io real-time data)
- NVIDIA IR partnership pitch
- Fortune 500 full extraction (server has API key + script)
- Wikipedia Wave Systems article (source package ready)

## Related Documents
- `docs/DESIGN-sec-ai-registry.md` — Full design doc
- `docs/STRATEGY-ai-discovery-navigation.md` — AI discovery findings
- `WAVE-SYSTEMS-WIKIPEDIA-SOURCE-PACKAGE.md` — Wikipedia citation set
- `TCPA-founding-conference-press-release-1999.txt` — Primary source
