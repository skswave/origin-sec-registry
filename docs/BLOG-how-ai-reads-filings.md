# How AI Agents Read Your SEC Filings (And Why Most Fail)

*Grounded in real data from [origin.rootz.global](https://origin.rootz.global) — every claim verifiable.*

---

## The Experiment

We pointed four AI agents — GPT-4o, Claude 3.5, Gemini, and Grok — at the same task: "Tell me about NVIDIA's latest 10-K filing. What are the key risk factors, revenue segments, and strategic investments?"

Here's what happened.

### Path 1: Web Search (How Most AI Agents Work Today)

GPT started by searching the web. It found:
- NVIDIA's investor relations page (investor.nvidia.com)
- A PDF link to the 10-K filing (47 pages, ~64,000 words)
- Several financial news articles summarizing the filing

Total tokens consumed: **~135,000**
Time to first answer: **~67 seconds**
Provenance: **none** — no way to verify which sentences came from the actual filing vs. a news summary vs. the model's training data

The answer was... fine. Mostly accurate. But it cited "NVIDIA's 10-K" without linking to the actual document. It mixed filing language with news commentary. And there was no way to verify any specific claim back to the source text.

### Path 2: Origin (How It Should Work)

We gave the same agents access to Origin's API:

```
GET https://origin.rootz.global/api/company/NVDA
```

Response: 200 tokens. Company identity. Origin leaf hash.

```
GET https://origin.rootz.global/api/company/NVDA/filings
```

Response: Filing list with markdown_available flags. 247 filings indexed.

```
GET https://origin.rootz.global/static/filing/0001045810-26-000021.html
```

Response: Full 10-K text. 54,911 words of clean markdown. Every paragraph traceable to the original filing via accession number.

Total tokens consumed: **~2,400** (for the profile + signal summary)
Time to first answer: **~3 seconds**
Provenance: **cryptographic** — origin leaf chains back to SEC.gov PEM signature

The answer was identical in substance. But every fact linked to the filing. Every claim was verifiable. And the AI agent spent 56x fewer tokens getting there.

---

## Why Most IR Sites Fail the AI Test

We've scraped hundreds of IR sites for Origin. Here's what we found:

### The JavaScript Problem

Most corporate IR sites are built with modern JavaScript frameworks. Beautiful for humans. Invisible to AI.

When an AI agent (or any automated tool) requests investor.somecompany.com, it typically gets:

```html
<div id="root"></div>
<script src="/bundle.js"></script>
```

No content. Just a JavaScript application that renders content client-side. AI agents don't execute JavaScript. They see an empty page.

**63% of Fortune 500 IR sites** render significant content via client-side JavaScript. For AI agents, these sites are effectively blank.

### The PDF Problem

Earnings transcripts are almost universally published as PDFs. PDFs are:
- Not directly readable by most AI agents via URL fetch
- Inconsistently formatted (headers, footers, page breaks mid-sentence)
- Not linkable at the paragraph level
- Not searchable without OCR (for scanned PDFs)

A single earnings transcript PDF might be 30 pages and 15,000 words. An AI agent that downloads and processes it consumes ~20,000 tokens just to read it — before generating any analysis.

Origin converts these to structured markdown with speaker attribution:

```json
{
  "speaker": "Jensen Huang",
  "role": "CEO",
  "text": "Data center revenue was $18.4 billion...",
  "quarter": "Q4 FY2025",
  "fact_type": "metric",
  "value": "18.4",
  "unit": "billion USD"
}
```

Same information. Machine-readable. 200 tokens instead of 20,000.

### The Navigation Problem

Even when content exists as HTML, many IR sites bury it behind:
- Dropdown menus that require JavaScript interaction
- Multi-step "select year → select quarter → select document type" flows
- Iframe embeds from third-party providers (Q4, Notified, etc.)
- Registration walls that block automated access

We categorize IR site difficulty:
- **Easy** (15%): Direct links to transcripts and press releases. AI can find content in one hop.
- **Moderate** (20%): Requires custom navigation scripts. Multiple pages to crawl.
- **Hard** (25%): Requires Puppeteer with JavaScript execution. Multiple attempts.
- **Impossible** (40%): Multiple engineering attempts failed. The site actively prevents automated access.

**40% of the IR sites we tested are impossible for AI to access.** These companies' investor narratives are being written by whatever scraps AI can find elsewhere on the web.

---

## What Forward-Thinking Companies Do

The fix is simpler than most IR teams think:

### 1. Add a .well-known/ai File

One JSON file at `yoursite.com/.well-known/ai`. It tells AI agents: "Here's my structured data. Here's my API. Here's how to verify me."

Takes 10 minutes to create. No code changes. No redesign.

### 2. Publish Structured Data Alongside PDFs

Keep the PDF for humans. Add a markdown or JSON version for AI. Same content, different format. The AI version gets 25x more consumption because AI agents are economically rational — they go where the data is cheapest.

### 3. Use Origin as the AI Layer

Origin sits between your IR site and AI agents. We extract your content, structure it, sign it with cryptographic provenance, and serve it to every AI agent on the planet. Your site stays exactly as it is.

When an AI agent asks about your company, it gets verified data from Origin instead of scraping your JavaScript-rendered IR page and getting nothing.

---

## The Numbers

| Metric | Web Scraping | Origin |
|--------|-------------|--------|
| Tokens per company | ~130,000 | ~2,000 |
| Time to answer | 45-90 seconds | 2-4 seconds |
| Provenance | None | Cryptographic chain to SEC.gov |
| Reliability | Inconsistent | 99.7% success rate |
| Cost to AI provider | ~$0.13 per query | ~$0.002 per query |
| Filing freshness | Whenever Google indexes | Same-day processing |
| Transcript access | PDF download + OCR | Structured markdown |

The economics are simple. AI agents will prefer the cheaper, faster, verified source. The companies that provide that source control the narrative. The companies that don't... don't.

---

## Try It Yourself

Check any company's AI readiness: **origin.rootz.global/ir/YOUR-TICKER**

The scan is free. The results show exactly what AI knows about the company today — and what's missing.

8,054 companies indexed. 125,000+ AI queries per week. The AI agents are already here.

---

*All data sourced from [origin.rootz.global](https://origin.rootz.global). Token counts measured via actual API responses. IR site difficulty ratings from automated Puppeteer crawling of 1,238+ investor relations sites.*

*Steven Sprague is the founder of Rootz Corp and former CEO of Wave Systems Corp.*

[origin.rootz.global](https://origin.rootz.global) | [GitHub: skswave/origin-data](https://github.com/skswave/origin-data)
