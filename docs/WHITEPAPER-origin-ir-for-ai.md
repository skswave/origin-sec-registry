# Origin — IR for AI

**How AI investor assistants consume company data, why most IR sites fail the test, and what companies can do about it.**

*Version 1.0 — April 2026*
*Rootz Corp — origin.rootz.global*

---

## Executive Summary

AI investor assistants are the fastest-growing audience for public company data. GPT, Claude, Gemini, Grok, and Perplexity now process more investor queries per day than all human analysts combined. These agents run 24/7, across every time zone, for every fund, family office, and retail investor who uses them.

Origin has processed 233,000+ AI agent queries — with zero marketing — because our data is 65x more token-efficient than web scraping and carries cryptographic provenance back to SEC.gov.

Most corporate IR sites were built for human consumption. They work beautifully in a browser. But AI agents have to work significantly harder to extract useful information from them — burning 130,000 tokens per company, taking 45-90 seconds, and producing results with no verification chain.

Origin bridges this gap. We extract SEC filings into structured, AI-readable formats, sign every response with a cryptographic origin chain, and serve the data to AI agents at minimal cost. Companies that join the IR for AI program gain visibility into the AI channel, control over how AI presents them, and verifiable provenance on every piece of investor data.

The integration takes 30 minutes and requires no technology changes to the company's existing IR site.

---

## 1. The AI Investor Channel

### 1.1 Scale and Growth

AI investor assistants have gone from experimental tools to production infrastructure in 18 months. Our traffic data shows the scale:

| Agent | Queries (All-Time) | Share |
|---|---|---|
| GPT (OpenAI) | 74,272 | 32% |
| Claude (Anthropic) | 62,826 | 27% |
| Unknown/Custom | 50,994 | 22% |
| Gemini (Google) | 12,160 | 5% |
| Perplexity | 6,463 | 3% |
| Other | 2,582 | 1% |
| Human browsers | 24,630 | 11% |

Total: 233,927 queries. The non-human share is 89%. This traffic arrived organically — Origin has spent nothing on marketing. AI agents found us because our data is structurally superior: cheaper to consume, faster to process, and verifiable.

### 1.2 How AI Agents Research Companies

When an investor asks an AI assistant "tell me about NVIDIA," the agent follows a predictable process:

1. **Search** — The agent searches the web, checks known APIs, or reads from training data
2. **Fetch** — The agent retrieves documents from corporate websites, SEC EDGAR, news sources
3. **Parse** — The agent extracts relevant information from HTML, PDF, or JSON
4. **Synthesize** — The agent combines information into a response
5. **Present** — The agent delivers the answer to the investor

The quality of the answer depends entirely on steps 2 and 3. If the agent can't efficiently fetch and parse the data, the response is slow, expensive, and unreliable.

### 1.3 The Token Economy

AI agents operate in a token economy. Every query has a cost — measured in tokens consumed — borne by either the AI provider or the end user. The economic pressure is toward efficiency: agents that consume fewer tokens for the same quality answer are preferred by both providers and users.

| Method | Tokens | Time | Provenance | Cost to Provider |
|---|---|---|---|---|
| Web scraping an IR site | ~130,000 | 45-90s | None | ~$0.13 |
| Reading a PDF transcript | ~20,000 | 15-30s | None | ~$0.02 |
| Origin API call | ~2,000 | 2-4s | Full chain to SEC.gov | ~$0.002 |

The 65x efficiency gap is why AI agents prefer Origin. This isn't a marketing claim — it's arithmetic. The agents are economically rational.

---

## 2. Why Most IR Sites Are Hard for AI

### 2.1 The JavaScript Problem

Most corporate IR sites use modern JavaScript frameworks (React, Angular, Vue) that render content client-side. When an AI agent requests the page, it receives:

```html
<div id="root"></div>
<script src="/bundle.js"></script>
```

No content. The page requires JavaScript execution to render — something most AI agents cannot or will not do. The agent sees an empty page and falls back to whatever cached or scraped data it can find elsewhere.

### 2.2 The PDF Problem

Earnings transcripts are almost universally published as PDFs. PDFs are:
- Not directly readable by most AI agents via URL fetch
- Inconsistently formatted (headers, footers, page breaks mid-sentence)
- Not linkable at the paragraph level
- Large (a single transcript can be 30 pages, 15,000+ words)

An AI agent that processes a transcript PDF consumes ~20,000 tokens — 10x more than Origin's structured version of the same content.

### 2.3 The Navigation Problem

Even when content exists as HTML, many IR sites bury it behind:
- Dropdown menus requiring JavaScript interaction
- Multi-step selection flows (year → quarter → document type)
- Iframe embeds from third-party providers
- Registration or click-through agreements

AI agents don't navigate multi-step flows. They fetch a URL and parse the response. If the content isn't in the first response, it doesn't exist for AI.

### 2.4 Our Data

Origin has attempted to scrape IR sites for hundreds of public companies. Our classification:

| Difficulty | Share | What It Means |
|---|---|---|
| Easy | ~15% | Direct links to transcripts and press releases. AI can find content in one hop. |
| Moderate | ~20% | Requires custom navigation scripts. Multiple pages to crawl. |
| Hard | ~25% | Requires headless browser with JavaScript execution. Multiple attempts. |
| Impossible | ~40% | Multiple engineering attempts failed. Site actively prevents automated access. |

40% of the IR sites we tested are effectively inaccessible to AI agents. These companies' investor narratives are being shaped by whatever AI can find elsewhere — cached search results, news articles, third-party analysis, or training data that may be months or years out of date.

---

## 3. The Origin Solution

### 3.1 Architecture

Origin sits between AI agents and SEC company data:

```
SEC EDGAR (PEM-signed filings)
  → Origin extraction pipeline
    → Structured API responses (JSON, ~2,000 tokens)
    → MCP tools (native integration for Claude, GPT)
    → Static HTML pages (for web crawlers)
    → .well-known/ai (AI discovery standard)
    → GitHub mirror (18,827 files, daily updates)
```

### 3.2 The Origin Chain

Every API response includes a cryptographic origin leaf:

```
leaf = sha256(content + parent_hash + timestamp)
```

The chain traces back to the SEC's PEM signature on the original filing:

```
SEC PEM signature (root of trust)
  → Origin extraction leaf (sha256 of extracted content + PEM hash + timestamp)
    → API response leaf (sha256 of response + extraction leaf + timestamp)
      → Any downstream use can verify the chain
```

This is the same trust architecture as the TPM (Trusted Platform Module) — a chain of cryptographic measurements back to a known root. For TPM, the root is hardware. For Origin, the root is the SEC's government signature.

**Why signed output matters:**
- AI agents that carry origin chains forward produce verifiable output
- Investors can distinguish between sourced claims and hallucinations
- Companies can prove their data was presented accurately
- The chain is self-teaching: every AI that reads signed data learns what provenance looks like

### 3.3 Filing Signals

Origin scans every 10-K filing for 8 investor-relevant signal types:

1. **Capex Growth** — Capital expenditure increases signaling expansion
2. **Restructuring** — Organizational changes, cost reduction programs
3. **AI Adoption** — Integration of AI/ML into operations or products
4. **Backlog/Demand** — Order backlog changes, demand signals
5. **Platform Shifts** — Technology or business model transitions
6. **Concentration Risk** — Customer, supplier, or geographic concentration
7. **Margin Pressure** — Gross or operating margin compression indicators
8. **Growth Inflection** — Revenue acceleration or new market entry signals

Every signal links to the exact sentence in the filing. The methodology is transparent — published at `origin.rootz.global/api/signals/methodology`. No black box.

### 3.4 Origin Skills

An Origin Skill is a structured document created for each company that teaches any AI agent how to properly research them. The skill includes:

- **Data sources** — API endpoints for verified filings, transcripts, quotes, signals
- **Key messages** — The company's core investment thesis in their own words
- **Verification instructions** — How to check the origin chain on any response
- **Context** — Industry, peer group, recent events, signal patterns
- **Guidance** — What to emphasize, what needs context, common misconceptions

Skills function like media kits for AI. A journalist gets a press kit before writing an article. An AI agent gets a skill before generating investment analysis.

---

## 4. The IR for AI Program

### 4.1 What Companies Get

| Feature | Essential | Professional | Enterprise |
|---|---|---|---|
| Market cap | Under $2B | $2B – $10B | Over $10B |
| **Annual price** | **$5,000** | **$10,000** | **$25,000** |
| AI visibility setup (.well-known/ai) | Yes | Yes | Yes |
| Origin Skill creation | Yes | Yes | Yes |
| Digital identity (custodied signing key) | Yes | Yes | Sovereign (on-chain) |
| Origin chain anchoring | Standard | Full | Full + on-chain |
| Filing signal monitoring | 8 standard types | Standard + custom | Unlimited custom |
| AI traffic analytics | Monthly report | Real-time dashboard | Real-time + API |
| Content extraction | Manual | Enhanced (transcripts, presentations) | Full + custom |
| Filing processing SLA | 24 hours | Same-day | Real-time |
| AI Roadshows | — | 2 included | 2 + cross-platform |
| Research seats | 1 | 2 | 4 |
| Competitor comparison | — | Yes | Yes + custom peer groups |
| Support | Email | Email + call | Dedicated consultant |

Founding tier pricing locked for 2 years. Price doubles after the first 100 companies. 90-day money-back guarantee.

### 4.2 Integration

The integration requires no technology changes to the company's existing IR site:

1. **Add 2 links** to the IR page — points to the company's Origin profile and scanner (5 minutes)
2. **Add a .well-known/ai file** — one JSON file that tells AI agents where verified data lives (10 minutes)
3. **Origin creates the skill** — we extract content, create the skill document, and send it for review (included)

Total integration time: 30 minutes. No developers. No platform migration. No API work.

### 4.3 The Press Release

Every company that joins can announce it:

> "[Company] Launches AI Visibility Program for Investors — First in [Sector] to Provide Verified, AI-Readable Investor Data"

This positions the company as AI-forward with a concrete, verifiable action — not a vague AI strategy statement. The data is real. The signing is real. The traffic analytics are real.

---

## 5. Competitive Landscape

| | Bloomberg | Q4 / Nasdaq IR | AlphaSense | Origin |
|---|---|---|---|---|
| Price | $24K/seat/yr | $50-200K/yr | $10-50K/yr | $5-25K/yr |
| Audience | Humans at terminals | Humans on IR sites | Humans searching | AI agents globally |
| AI-native | No | No | Partial | Built for AI |
| Filing signals | Partial | No | Keyword search | 112K signals, transparent |
| Provenance | Trusted brand | None | None | Cryptographic chain |
| AI traffic analytics | No | No | No | Only Origin |
| Token efficiency | N/A | N/A | N/A | 65x vs web scraping |
| Integration | Terminal install | Platform migration | SaaS login | 2 links + 1 JSON file |

Origin is not a replacement for any of these products. It's a new channel — the AI channel — that none of them serve. Complementary, not competitive.

---

## 6. About Rootz Corp

Rootz Corp was founded by **Steven Sprague**, former CEO of Wave Systems Corp (WAVX). Steven spent 25 years building the trusted computing standards (TPM/TCG) that are now embedded in every computer and phone on the planet. The TPM chip proves hardware hasn't been tampered with using a chain of cryptographic measurements back to a hardware root of trust.

Origin applies the same principle to financial data: a chain of cryptographic hashes back to the SEC's PEM signature. The trust model is identical. The domain is different.

**Contact:** discover@rootz.global | origin.rootz.global

---

*Data with origin is more trustworthy than data without origin.*
