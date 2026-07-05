# awesome-mcp-servers Submission Guide

## Repository
https://github.com/punkpeye/awesome-mcp-servers (86.8K stars)

## Steps
1. Fork https://github.com/punkpeye/awesome-mcp-servers
2. Edit README.md — add the entry below to the **Finance & Fintech** section (alphabetical order, look for where "Origin" fits between O entries)
3. Commit with clear message
4. Open PR with `🤖🤖🤖` in the title for fast-track merge

## PR Title
```
🤖🤖🤖 Add Origin SEC AI Registry (skswave/origin-sec-registry)
```

## Entry to add (in Finance & Fintech section)
```markdown
- [skswave/origin-sec-registry](https://github.com/skswave/origin-sec-registry) 📇 ☁️ - AI-readable profiles for 8,000+ US public companies from SEC EDGAR filings. 9 MCP tools for company data, filings, quotes, transcripts, and executive search. Cryptographic provenance chain from SEC.gov PEM signatures. ~200 tokens per company vs ~130K tokens web scraping.
```

## PR Description
```markdown
## Origin — SEC AI Registry

**What it does:** Provides AI agents with structured, verified US public company data extracted from SEC EDGAR filings. Covers 8,000+ companies with 1.19M filings indexed.

**MCP tools (9):**
- `origin_company` — Identity card (~200 tokens)
- `origin_profile` — People, products, partnerships
- `origin_timeline` — Quarter-by-quarter history
- `origin_person` — Executive search across companies
- `origin_search` — Cross-company keyword search
- `origin_filings` — SEC filing index
- `origin_quote` — Stock quotes with provenance
- `origin_transcripts` — Earnings call data
- `origin_skill` — Per-company skill package

**Install:**
```
claude mcp add origin --transport http https://origin.rootz.global/mcp
```

**Key differentiator:** Every response includes a cryptographic origin leaf that chains data back to SEC.gov PEM signatures. ~200 tokens per company query vs ~130,000 tokens scraping IR sites.

**Live at:** https://origin.rootz.global
**Category:** Finance & Fintech
```

## Also submit to
- **Glama.ai** — https://glama.ai/mcp/servers (click "Add Server", link GitHub repo)
- **Smithery.ai** — https://smithery.ai (submit GitHub repo URL)
- **MCP Registry** — https://registry.modelcontextprotocol.io (official Anthropic registry)
- **mcp.so** — check submission process
