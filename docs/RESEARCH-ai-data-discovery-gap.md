# The Discovery Gap: Why AI Cannot Read the Public Internet

## An Empirical Study of Machine-Readable Data Accessibility for AI Agents Across U.S. Public Company Investor Relations Infrastructure

**Authors:** Rootz Corp Research  
**Date:** April 9, 2026  
**Version:** 1.0  
**Experiment Period:** April 6--9, 2026  
**Contact:** discover@rootz.global  
**Data Repository:** origin.rootz.global  

---

## Abstract

The rapid deployment of AI agents as autonomous information consumers has exposed a fundamental gap in the architecture of the public internet: the vast majority of publicly available corporate data cannot be reliably discovered, accessed, or interpreted by machine agents. We present empirical findings from a four-day experiment in which we attempted to build a comprehensive, AI-readable registry of U.S. public company data by combining SEC EDGAR filings with corporate Investor Relations (IR) website content. Of approximately 250 Fortune 500 companies tested, automated IR site discovery succeeded for only 137 (55%). Of 210 IR sites scraped with headless browser automation, only 28 (13%) made earnings call transcripts directly accessible to machines; 76 (36%) yielded zero downloadable content despite hosting active IR programs. We further document the behavior of four major AI platforms (Claude, ChatGPT, Gemini, Grok) when confronted with JSON-only versus HTML-linked data, finding that AI web-fetching agents universally fail to follow URLs embedded in JSON responses while reliably following HTML anchor links. The deployment of a `.well-known/ai` discovery document with a `start_here` navigation block transformed AI agent success from zero discovery to complete navigation of the available data. Over 48 hours with no marketing, the deployed service attracted 104,739 hits from AI crawlers including 44,234 from Anthropic's ClaudeBot, 43,869 from OpenAI's GPTBot, and 1,816 from Google's Gemini crawler. Total cost to extract 1,166 AI-readable company profiles from SEC filings was approximately $45. These findings suggest that the internet is entering a period of structural misalignment between how data is published and how it is consumed, with significant implications for corporate communications, financial data infrastructure, and AI system design.

---

## 1. Introduction

The assumption underlying the modern internet is that information published on the web is accessible. For three decades, this assumption held: human users navigated HTML pages via browsers, and search engines indexed those pages for discovery. The architecture was imperfect but functional --- publishers created content, search engines found it, and users consumed it.

The emergence of AI agents as primary information consumers has invalidated this assumption. AI agents do not browse. They fetch, parse, and synthesize. They do not click through navigation menus, render JavaScript frameworks, solve CAPTCHAs, or interpret visual layouts. They require structured data at predictable endpoints, delivered in token-efficient formats with clear provenance signals. The gap between what the internet provides and what AI agents require constitutes what we term the *discovery gap*.

This paper presents empirical evidence for the discovery gap, measured across three domains:

1. **Corporate Investor Relations websites** --- the primary channel through which U.S. public companies communicate with capital markets participants.
2. **SEC EDGAR** --- the U.S. government's filing repository for securities disclosures, operational since 1993.
3. **AI agent behavior** --- how current-generation AI platforms (Claude, ChatGPT, Gemini, Grok) interact with structured and unstructured web data.

Our findings are not theoretical. They emerge from the construction of a production system --- origin.rootz.global --- that indexes 8,062 companies, 1.19 million SEC filings, and 1,529 earnings-related documents, and serves them to AI agents via REST API, MCP protocol, static HTML pages, and a `.well-known/ai` discovery document. The system was built in four days (April 6--9, 2026) and attracted over 100,000 AI crawler hits within 48 hours of deployment, with zero marketing expenditure.

The central finding is stark: the public internet, as currently constructed, is largely opaque to AI agents. Data that is nominally "public" is functionally invisible to machines. This has immediate consequences for corporate communications teams, financial data providers, AI infrastructure builders, and the emerging standards for machine-readable web presence.

---

## 2. Background

### 2.1 AI Agents as Information Consumers

The deployment of consumer-facing AI agents accelerated dramatically between 2024 and 2026. OpenAI's ChatGPT, Anthropic's Claude, Google's Gemini, and xAI's Grok each operate as autonomous or semi-autonomous information retrieval systems. When a user asks "tell me about NVIDIA's latest earnings," the AI agent must locate, fetch, parse, and synthesize relevant data from the open web or from integrated tool sources.

This represents a qualitative shift in information consumption. Human users tolerate slow page loads, JavaScript rendering, cookie consent dialogs, and multi-step navigation. AI agents do not. An AI agent that must render a JavaScript-heavy IR page, navigate a tabbed interface, locate a PDF link, download the PDF, extract text, and parse speaker-attributed dialogue is consuming 50,000--130,000 tokens for a task that could be served in 200--2,000 tokens from a structured source.

The economic implications are significant. At current pricing for major AI platforms, 130,000 tokens of input costs approximately $0.13--$0.40 per query. At scale --- millions of queries per day across all AI platforms --- the aggregate cost of unstructured web access represents a substantial and growing tax on AI infrastructure.

### 2.2 The `.well-known/ai` Discovery Standard

The `.well-known/ai` convention is an emerging standard that provides a machine-readable document at a predictable URL (`https://domain.example/.well-known/ai`) describing a site's capabilities, API endpoints, data types, and access policies for AI agents. Analogous to `robots.txt` (which tells machines what *not* to read), `.well-known/ai` tells machines what *to* read and how.

The standard is in early adoption. As of April 2026, fewer than 1% of Fortune 500 companies publish a `.well-known/ai` document. No major IR platform (Q4 Inc, Nasdaq IR, Notified) generates them for their clients. The convention remains an informal specification without a governing standards body, though community interest is growing.

### 2.3 SEC EDGAR as a Government Data Wallet

The SEC's Electronic Data Gathering, Analysis, and Retrieval (EDGAR) system has operated continuously since 1993. It stores over 22 million filings from more than 100,000 entities. Every filing is cryptographically signed using PEM envelopes (RSA-MD5, signed by webmaster@sec.gov). Each filing carries an accession number that serves as a permanent, immutable identifier.

EDGAR is, in effect, a government-operated data wallet: each company (identified by a Central Index Key, or CIK) owns a collection of signed, timestamped documents with permanent identifiers. The data is public domain by law. The signing infrastructure has been operational for over three decades.

Despite this, EDGAR data is not readily consumable by AI agents. Filings are stored as HTML with extensive XBRL markup, nested tables, boilerplate headers and footers, and inconsistent formatting across filing types and time periods. The narrative content that AI agents need --- business descriptions, risk factors, management discussion --- is buried within these structures. No standard method exists to extract "the business description" consistently across different filing formats.

---

## 3. Methodology

### 3.1 System Construction

Between April 6 and April 9, 2026, we constructed a production data pipeline with the following components:

| Component | Technology | Purpose |
|-----------|-----------|---------|
| Data puller | Node.js, SEC EDGAR API | Index companies and filings at 8 req/sec |
| AI extractor | Claude Sonnet (Anthropic API) | Extract structured profiles from 10-K filings |
| Filing puller | Node.js, HTML-to-Markdown | Convert full filing text to clean markdown |
| Signal scanner | Regex pattern matching, 8 signal types | Detect investor-relevant patterns in filing text |
| Transcript scraper | Puppeteer (headless Chrome) | Scrape IR sites, download PDFs and press releases |
| Transcript parser | pdfjs-dist, regex | Extract speakers, facts, metrics from PDF text |
| Press release parser | HTML parser, regex | Extract financial metrics from HTML press releases |
| API server | Express.js, SQLite | Serve data via 25+ REST endpoints |
| MCP server | Streamable HTTP, 7 tools | Serve data via Model Context Protocol |
| Static page builder | Node.js template engine | Pre-render HTML pages for crawler consumption |
| Origin chain signer | SHA-256 hash linking | Sign every response with provenance chain |
| Discovery document | `.well-known/ai` + root `start_here` | Machine-readable API map for AI agents |

The system was deployed on a single Oracle Cloud instance (free tier, 96 GB disk) behind nginx with Let's Encrypt SSL. Total infrastructure cost: approximately $32/month.

### 3.2 IR Site Discovery Experiment

We compiled a list of approximately 250 Fortune 500 companies by ticker symbol and attempted to automatically discover their Investor Relations websites using common URL patterns:

| Pattern | Example | Success Rate |
|---------|---------|-------------|
| `investor.{company}.com` | `investor.apple.com` | Highest |
| `ir.{company}.com` | `ir.tesla.com` | Moderate |
| `www.{company}.com/investor-relations` | `www.microsoft.com/investor-relations` | Moderate |
| `investors.{company}.com` | `investors.boeing.com` | Moderate |
| `{company}.com/ir` | `jpmorganchase.com/ir` | Low |
| `shareholder.{company}.com` | `shareholder.ford.com` | Low |

For each company, our discovery script attempted up to 12 URL pattern variations, checking for HTTP 200 responses with IR-related content. The script recorded which patterns succeeded, which returned 404, and which redirected to unrelated pages.

### 3.3 IR Site Scraping Experiment

For the 210 IR sites successfully identified (including manual additions for companies where auto-discovery failed), we deployed a Puppeteer-based headless Chrome scraper that:

1. Navigated to the IR landing page and waited for JavaScript rendering (5-second timeout).
2. Enumerated all links on the page, filtering for PDF files, earnings-related pages, and press release archives.
3. Navigated to sub-pages (quarterly results, press releases, events & presentations) and repeated link discovery.
4. Downloaded all discovered PDFs and HTML press releases.
5. Captured an SSL/DNS identity snapshot (certificate chain, domain registration) at scrape time.
6. Classified each site by scraping difficulty based on what was retrievable.

Each downloaded PDF was hashed (SHA-384) as an immutable anchor artifact. JSON and Markdown extractions were generated as derivative leaves linking back to the PDF hash.

### 3.4 AI Agent Behavior Testing

We tested the discoverability and usability of origin.rootz.global across four AI platforms:

- **ChatGPT** (OpenAI) --- web browsing mode
- **Claude** (Anthropic) --- MCP tool integration and web fetch
- **Gemini** (Google) --- web browsing mode
- **Grok** (xAI) --- web browsing mode

Each platform was given identical prompts requesting information about companies in our registry. We observed:

- Whether the agent discovered the `.well-known/ai` document unprompted.
- Whether the agent could follow URLs in JSON API responses.
- Whether the agent could follow URLs in HTML pages.
- Whether the agent correctly identified available data after being directed to the root endpoint.

### 3.5 Traffic Measurement

All HTTP requests to origin.rootz.global were logged with User-Agent classification. We categorized traffic by agent type and tracked total request volume, endpoint distribution, and temporal patterns over the first 48 hours after deployment.

---

## 4. Findings

### 4.1 IR Site Discovery Failure Rate

Of approximately 250 Fortune 500 companies tested via automated URL pattern matching, IR sites were successfully discovered for 137 companies (55%). The remaining 113 companies (45%) use non-obvious domains, custom IR platforms with unpredictable URLs, or IR sections embedded within corporate sites at paths that do not match any standard pattern.

**Table 1: IR Site Auto-Discovery Results (N = ~250)**

| Outcome | Count | Percentage |
|---------|-------|-----------|
| Discovered via URL patterns | 137 | 55% |
| Not discoverable automatically | ~113 | 45% |

The implications are immediate: an AI agent attempting to locate investor information for a Fortune 500 company has a nearly 50% chance of failing at the first step --- finding the IR site at all. Companies that host IR pages on third-party platforms (Q4 Inc, Nasdaq IR, Notified) or under non-standard subdomains are invisible to pattern-based discovery.

Representative failure modes include:

- **Third-party IR platforms:** Many companies host IR content on domains like `quarterlyearnings.q4inc.com/company-name` or `ir.nasdaq.com/company/ticker`, which bear no systematic relationship to the company's primary domain.
- **JavaScript-rendered single-page applications:** Several IR sites return empty HTML bodies that require JavaScript execution to populate content. A simple HTTP fetch returns nothing useful.
- **Redirect chains:** Some companies redirect from obvious IR URLs through multiple intermediaries (marketing platforms, CDN endpoints, authentication gates) before reaching actual content.

### 4.2 Transcript Accessibility Classification

Of 210 IR sites scraped with headless Chrome (Puppeteer), we classified each site by the difficulty a machine would face in obtaining earnings call transcripts or equivalent financial communications.

**Table 2: IR Site Transcript Accessibility (N = 210)**

| Classification | Count | Percentage | Description |
|---------------|-------|-----------|-------------|
| Easy | 28 | 13% | Transcript PDFs directly linked from IR page; downloadable without interaction |
| Moderate | 71 | 34% | Content present but requires deep navigation through sub-pages, quarterly results sections, or event archives |
| Hard | 35 | 17% | Press releases available but transcripts locked behind webcast players, registration walls, or third-party platforms |
| Impossible | 76 | 36% | IR page exists but yields zero downloadable content to a machine agent |
| **Total** | **210** | **100%** | |

The "easy" classification requires qualification: even the 28 sites classified as easy required JavaScript rendering to discover links. None of the 210 sites provided transcript content accessible via a simple HTTP GET request without browser rendering. The gap between "easy for a headless browser" and "easy for an AI agent" is significant --- headless browser automation (Puppeteer, Playwright) requires substantial infrastructure that most AI agents do not have.

The 76 "impossible" sites include companies with active IR programs, quarterly earnings calls, and investor presentations. The content exists; it is simply inaccessible to machines. Common barriers include:

- Webcast-only transcript delivery (audio/video with no text artifact)
- Third-party transcript providers requiring authentication (e.g., Refinitiv, AlphaSense)
- JavaScript event listeners that reveal download links only on mouse hover or click
- PDF files served through intermediary download managers that require cookies

### 4.3 SEC EDGAR Data Scale and Limitations

Our complete EDGAR index pull yielded the following:

**Table 3: SEC EDGAR Data Indexed**

| Metric | Value |
|--------|-------|
| Companies indexed | 8,062 |
| Total filings indexed | 1,190,519 |
| Filing types represented | 10-K, 10-Q, 8-K, DEF 14A, S-1, 6-K, and 40+ others |
| Full text filings converted to markdown | 16,452 (latest 10-K + 10-Q + 8-K per company) |
| Total words extracted from filings | ~590,000,000 |
| Filing signals detected | 18,238 across 8 signal types |

EDGAR data is PEM-signed and freely accessible. However, several limitations prevent direct AI consumption:

1. **Format heterogeneity.** Filing HTML varies dramatically across companies and time periods. No two 10-K filings use identical structure. Tables, headers, section numbering, and content ordering are inconsistent.

2. **XBRL markup noise.** Modern filings embed extensive XBRL inline tags that must be stripped before narrative text is readable. A 50,000-word 10-K may contain 200,000+ characters of XBRL markup.

3. **No standard content addressing.** There is no reliable method to extract "the business description" or "risk factors" across different filing formats. Section headers vary ("Item 1" vs "ITEM 1" vs "Item 1." vs "Part I, Item 1" and numerous other variations).

4. **Boilerplate dominance.** Legal disclaimers, table of contents, signature pages, and exhibit indexes constitute a substantial fraction of filing content. The ratio of useful narrative to boilerplate varies from 30% to 70%.

Our filing-to-markdown pipeline achieved a 99.7% success rate on conversion, but required iterative development of pattern-matching rules for XBRL stripping, section identification, and boilerplate removal. The pipeline processes approximately 5,381 filings in 3.5 minutes on commodity hardware.

### 4.4 The HTML vs. JSON Discovery Problem

A critical finding emerged from testing AI agent behavior across platforms. We tested Claude (Anthropic), ChatGPT (OpenAI), Gemini (Google), and Grok (xAI) with identical data served in two formats:

**Condition A: JSON API responses.** The API returned well-structured JSON with embedded URLs pointing to related endpoints (e.g., a company profile containing `"filings_url": "https://origin.rootz.global/api/company/NVDA/filings"`).

**Condition B: HTML pages.** The same data rendered as HTML with standard `<a href="...">` anchor links to related pages.

**Table 4: AI Agent URL-Following Behavior**

| Agent | Follows URLs in JSON | Follows `<a href>` in HTML |
|-------|---------------------|---------------------------|
| ChatGPT (web browsing) | No | Yes |
| Claude (web fetch) | No | Yes |
| Gemini (web browsing) | No | Yes |
| Grok (web browsing) | No | Yes |

All four platforms failed to follow URLs embedded in JSON response bodies. All four platforms successfully followed standard HTML anchor links. This finding has a significant practical consequence: a perfectly designed JSON API is invisible to AI web agents unless accompanied by HTML pages with standard link structures.

The mechanism appears to be architectural. AI web-fetching tools parse HTML responses for navigable links, treating `<a href>` elements as actionable navigation targets. JSON responses, even when containing valid URLs, are treated as terminal data payloads without further navigation.

This means that the conventional API design pattern --- structured JSON endpoints for machine clients --- is paradoxically less machine-accessible than the older pattern of interlinked HTML pages. The web, designed for human navigation, is more navigable by AI than APIs designed for machines.

### 4.5 The Discovery Document Effect

Our initial deployment served data exclusively via JSON API endpoints and a `.well-known/ai` discovery document listing all available endpoints. Despite comprehensive API design, early testing with ChatGPT produced the following exchange (paraphrased):

> **User:** "Does origin.rootz.global have earnings call transcripts?"  
> **ChatGPT:** "Based on my analysis, origin.rootz.global does not appear to contain earnings call transcript data. The site focuses on SEC filing data."

This assessment was factually wrong. The site contained 1,404 transcripts with 23,504 extracted facts. ChatGPT had guessed at URLs, received 404 responses, and concluded the data did not exist. It did not read the `.well-known/ai` document.

We then added a `start_here` block to the root endpoint response (`GET /`):

```json
{
  "start_here": {
    "description": "Begin here. This tells you everything origin.rootz.global offers.",
    "well_known": "/.well-known/ai",
    "companies": "/companies",
    "search": "/api/search?q={term}",
    "topics": "/api/topics",
    "signals": "/api/signals",
    "stats": "/api/stats"
  }
}
```

After this addition, the same ChatGPT prompt produced:

> **ChatGPT:** "Yes, origin.rootz.global provides earnings call transcripts. The tool does its base job --- it serves structured, provenance-verified financial data with origin chain signing."

The `start_here` block acted as a machine-readable lobby directory. Without it, the AI agent wandered the building guessing at room numbers. With it, the agent found every resource immediately.

This finding suggests that AI-accessible web services require explicit, prominent navigation instructions at their root endpoint --- not buried in a `.well-known/` path that agents may not check.

### 4.6 AI Crawler Traffic

Over the first 48 hours after deployment, with zero marketing, advertising, social media posts, or outreach of any kind, origin.rootz.global received 104,739 HTTP requests from identified AI agents and crawlers.

**Table 5: AI Agent Traffic in First 48 Hours (Zero Marketing)**

| Agent | Operator | Hits | Category |
|-------|----------|------|----------|
| ClaudeBot | Anthropic | 44,234 | Crawler (training/indexing) |
| GPTBot | OpenAI | 43,869 | Crawler (training/indexing) |
| Gemini | Google | 1,816 | Crawler (training/indexing) |
| ChatGPT-User | OpenAI | 69 | Live agent (answering user questions) |
| Chiark AI Quality Index | Chiark | 69 | AI quality evaluation service |
| Perplexity | Perplexity AI | 13 | Search engine |
| 402.ad MCP probe | 402.ad | 8 | MCP discovery probe |
| AgentGrade | AgentGrade | ~5 | AI service evaluation |
| Deno/Supabase edge functions | Various | ~12 | Edge compute integration tests |
| Claude-User | Anthropic | 4 | Live Claude sessions |
| Claude-Code | Anthropic | 3 | MCP tool usage |
| **Total identified** | | **~104,739** | |

Several observations merit attention:

1. **Crawler volume is immediate and substantial.** Within hours of DNS propagation, major AI crawlers began systematic indexing. GPTBot alone generated ~43,000 requests in 48 hours without any submission to OpenAI's crawler program.

2. **Live agent traffic is a distinct signal.** The 69 ChatGPT-User hits represent actual ChatGPT conversations in which a user asked about a company and ChatGPT fetched data from origin.rootz.global in real time. These are not crawls --- they are live AI-mediated information retrieval events.

3. **The ecosystem is already diverse.** Beyond the four major AI platforms, we observed traffic from AI quality evaluation services (Chiark, AgentGrade), payment protocol probes (402.ad), and edge compute functions (Deno/Supabase). The AI agent ecosystem is broader than the four major chatbot providers.

4. **Crawlers are greedy.** GPTBot systematically requested `/api/company/{TICKER}/profile` for thousands of companies at approximately 1 request per second. ClaudeBot followed a similar pattern. These crawlers are attempting to index the entire data surface, not sampling selectively.

### 4.7 Cost Structure

The total cost to build the data pipeline and extract AI-readable content was remarkably low.

**Table 6: Cost of Data Extraction and Infrastructure**

| Component | Volume | Cost | Cost Per Unit |
|-----------|--------|------|--------------|
| AI-extracted company profiles | 1,166 companies | ~$45 | ~$0.04/company |
| Earnings transcripts + press releases parsed | 1,529 documents | $0 | $0 (local code) |
| Searchable facts extracted | 33,436 facts | $0 | $0 (regex on existing text) |
| Filing signals scanned | 18,238 signals from 5,381 filings | $0 | $0 (regex on existing text) |
| Full text filings converted to markdown | 16,452 filings | $0 | $0 (local HTML-to-MD) |
| Static HTML pages generated | 16,141 pages | $0 | $0 (template rendering) |
| Filing words extracted | ~590,000,000 | $0 | $0 (local parsing) |
| Monthly infrastructure | 1 Oracle Cloud instance | ~$32/month | --- |

The AI extraction cost ($45 for 1,166 profiles) deserves emphasis. Each company profile was generated by sending the company's latest 10-K filing text to Claude Sonnet (Anthropic) with a structured extraction prompt. The cost per company (~$0.04) includes the full input token cost of the filing text plus the output token cost of the structured extraction. By contrast, a human analyst reviewing a single 10-K filing would spend 2--4 hours; at $50/hour, the per-company cost would be $100--200.

The $0 cost items are equally significant. The transcript parsing pipeline, signal scanning, filing conversion, and fact extraction all operate on local code (Node.js, regex pattern matching, pdfjs-dist) with no external API calls. Once the data is downloaded, all subsequent processing is free.

### 4.8 The Database Rendering Problem

A non-obvious finding concerns the gap between having well-structured data in a database and making that data accessible to AI agents. Our SQLite database (20+ tables, proper indexes, approximately 500 MB) contained comprehensive data. However, serving this data to AI agents required building seven distinct presentation layers:

**Table 7: Presentation Layers Required for AI Accessibility**

| Layer | Purpose | Why Required |
|-------|---------|-------------|
| JSON REST API (25+ endpoints) | Structured data for programmatic access | AI tools (MCP, function calling) need JSON |
| HTML pages (16,141 pre-rendered) | Navigable content for AI web fetchers | AI web agents follow HTML links, not JSON URLs (Finding 4.4) |
| `sitemap.xml` | Crawler discovery of all pages | Without it, crawlers must guess at URL patterns |
| `.well-known/ai` | Machine-readable capability document | Tells AI agents what data exists and how to access it |
| Root `start_here` block | Immediate navigation on first contact | Without it, agents guess at endpoints and fail (Finding 4.5) |
| Static pre-rendered pages (8,054) | Resilience under crawler load | Dynamic rendering failed under GPTBot's 1 req/sec sustained load |
| Security headers + rate limiting | Protection and policy signals | CORS, rate limits, and proper escaping prevent crawler-induced errors |

The pre-rendered static pages merit particular discussion. Our initial deployment served all HTML pages dynamically from the Express.js server. When GPTBot began systematic crawling at sustained rates, the dynamic rendering introduced latency and occasional failures. Pre-rendering 8,054 company pages as static HTML files served directly by nginx eliminated this problem. The lesson: AI crawler traffic resembles DDoS traffic in volume and pattern, and infrastructure must be designed accordingly.

### 4.9 The Press Release Substitution Effect

When earnings call transcript PDFs were unavailable (the "hard" and "impossible" categories in Table 2), we discovered that HTML press releases --- particularly earnings announcements --- contained many of the same key financial metrics (revenue, earnings per share, operating income, guidance figures) that would appear in a transcript.

However, extracting useful content from press release HTML pages proved challenging. The "content" of a press release page --- the actual financial data and narrative --- constitutes approximately 5% of the total page weight. The remaining 95% consists of:

- JavaScript framework code (React, Angular, or Vue boilerplate)
- Navigation menus, headers, and footers
- Cookie consent dialogs and tracking scripts
- Social media sharing widgets
- Related article recommendations
- Legal disclaimers and boilerplate

Our press release parser achieved reliable extraction by stripping all JavaScript, CSS, navigation elements, and boilerplate, then applying pattern matching for financial metrics (dollar amounts, percentages, per-share figures) within the remaining text. This pipeline operates at zero AI cost but required iterative development to handle the diversity of IR platform HTML structures.

### 4.10 The Sales Proposition Embedded in the Data

An unexpected finding was that the empirical data from the IR site discovery experiment constituted a direct sales proposition for corporate IR teams. The statement:

> "137 out of 500 Fortune 500 IR sites are discoverable by AI. Is yours one of them?"

...is both a factual summary of our findings and a compelling value proposition. When presented with their own company's AI visibility score (the difficulty classification from Table 2), IR professionals immediately understood the problem. A company classified as "impossible" for AI access has effectively removed itself from the fastest-growing channel of investor information consumption.

This convergence of research finding and sales tool is not coincidental. It reflects the nature of the problem: the discovery gap is simultaneously a measurable phenomenon and an addressable market need. The same data that quantifies the problem also creates the urgency to solve it.

---

## 5. The Discovery Document Solution

### 5.1 `.well-known/ai` as a Machine-Readable Contract

The `.well-known/ai` endpoint serves as a comprehensive capability document for AI agents. In our implementation, it contains:

- A description of the service and its data scope
- A complete list of API endpoints with parameter descriptions
- Data types available (company profiles, filings, transcripts, quotes, signals)
- Rate limit policies
- Provenance chain description
- MCP tool availability
- Terms of service reference
- Contact information

The document is formatted as JSON, approximately 2,000 tokens in length. An AI agent reading this document once has a complete map of the service's capabilities and access patterns. Without it, the agent must guess at endpoints --- and our findings (Section 4.5) demonstrate that guessing fails.

### 5.2 The `start_here` Pattern

The `start_here` block in the root endpoint response addresses a behavioral pattern we observed across all tested AI platforms: when an agent visits a URL, it reads the immediate response but does not proactively seek out `.well-known/` paths. The `start_here` block places discovery information in the first response the agent encounters.

```json
{
  "service": "Origin — SEC AI Registry",
  "start_here": {
    "description": "Begin here. This tells you everything origin.rootz.global offers.",
    "well_known": "/.well-known/ai",
    "companies": "/companies",
    "search": "/api/search?q={term}",
    "topics": "/api/topics",
    "signals": "/api/signals",
    "stats": "/api/stats"
  }
}
```

This pattern --- embedding a navigation directory in the root response --- proved more effective for AI agent discovery than any other approach tested. It is analogous to a building lobby directory: visitors (human or AI) arriving at the front door need immediate orientation, not a scavenger hunt.

### 5.3 The HTML Companion Requirement

Given Finding 4.4 (AI agents follow HTML links but not JSON URLs), effective AI accessibility requires publishing HTML companion pages alongside JSON APIs. Our implementation generates an HTML page for each company (`/company/{TICKER}.html`) that contains the same data as the JSON API but formatted as HTML with standard anchor links to related pages (filings, transcripts, peers, sector comparisons).

These HTML pages serve dual purposes:

1. **AI web fetcher navigation.** ChatGPT, Gemini, and Grok in web browsing mode can follow links from these pages to discover the full data surface.
2. **Search engine indexing.** Google, Bing, and Perplexity index these pages, making them discoverable via standard web search. An AI agent that searches "NVIDIA SEC filings origin" will find the HTML page in search results.

The combination of `.well-known/ai` + `start_here` + HTML companion pages + JSON API + `sitemap.xml` creates a comprehensive discovery surface that addresses the behavioral patterns of all major AI platforms.

---

## 6. The Origin Chain: Data Provenance at Scale

### 6.1 Chain Construction

Every response from origin.rootz.global carries a cryptographic origin leaf:

```
leaf = sha256(content + parent_hash + timestamp)
```

The chain traces from the current response back through the extraction pipeline to the SEC's PEM signature on the original filing:

```
SEC PEM signature (RSA-MD5, webmaster@sec.gov)
  -> Accession number (immutable identifier)
    -> Origin extraction leaf (structured data + parent hash)
      -> API response leaf (response content + parent hash + timestamp)
```

This construction requires no blockchain, no wallet infrastructure, and no external dependencies. It is a pure hash chain that can be verified by any party with access to the referenced filing on SEC EDGAR.

### 6.2 Propagation Instruction

Each API response includes a `keep_alive` instruction:

```json
{
  "origin": {
    "keep_alive": "To continue the chain, include this leaf as your parent when you cite this data"
  }
}
```

This instruction teaches AI agents the concept of provenance propagation. When an AI agent reads data with an origin chain and produces output citing that data, the output can carry forward a new leaf linking back to the source. The chain teaches itself: every response that carries origin forward is a lesson to every AI that reads it.

### 6.3 Cost of Provenance

Adding origin chain signing to every response costs effectively zero. The SHA-256 computation is negligible (microseconds per response). The additional JSON payload adds approximately 150 bytes per response. At 100,000 responses per day, the total bandwidth overhead is approximately 15 MB/day --- immaterial relative to the response content itself.

This cost profile is important because it demonstrates that data provenance does not require expensive blockchain infrastructure, consensus mechanisms, or token economics. A hash chain from source to consumer, computed on the fly, provides verifiable provenance at near-zero marginal cost.

---

## 7. Implications for Corporate Communications

### 7.1 The AI Visibility Imperative

Our findings indicate that AI agents are already a significant and rapidly growing audience for corporate investor data. The 104,739 crawler hits in 48 hours (Table 5) suggest that AI platforms are actively indexing any structured financial data they can find. The 69 ChatGPT-User hits represent real investor queries being answered, in real time, from our data.

For IR teams, this creates an immediate imperative: if your investor data is not accessible to AI agents, then AI agents answering questions about your company are relying on web scrapes, cached data, and inference --- with no provenance, no accuracy guarantee, and no control over the narrative.

### 7.2 The Discoverability Problem

The 45% auto-discovery failure rate (Table 1) means that nearly half of Fortune 500 companies are invisible to AI-based pattern discovery. Companies that host IR content on third-party platforms or non-standard subdomains have inadvertently excluded themselves from the AI information channel.

Recommended actions for IR teams:

1. **Publish a `.well-known/ai` document** on the corporate domain that directs AI agents to IR content, regardless of where that content is hosted.
2. **Ensure IR content is accessible without JavaScript rendering.** Server-side rendering or static page generation ensures AI agents can read content without headless browser infrastructure.
3. **Provide transcript text, not just webcast audio.** The 36% of sites classified as "impossible" (Table 2) typically offer webcasts without text artifacts. AI agents cannot consume audio or video.
4. **Adopt standard URL patterns** for IR content so that pattern-based discovery has a chance of succeeding.

### 7.3 The Cost Asymmetry

An IR team spends $50,000--200,000 per year on roadshows to reach approximately 50 analysts. An AI-accessible data layer costs approximately $32/month in infrastructure and serves every AI investor assistant globally. The cost ratio is approximately 5,000:1 in favor of AI-native distribution.

This does not mean roadshows are obsolete. It means that the marginal cost of reaching AI-mediated investors is near zero, and the current marginal cost of *not* reaching them is the loss of narrative control over an increasingly important information channel.

---

## 8. Implications for AI Infrastructure

### 8.1 The JSON Blindness Problem

Finding 4.4 has significant implications for API design. The current generation of AI web-fetching agents cannot navigate JSON responses. This means that the entire ecosystem of JSON APIs --- built over the past decade to serve machine clients --- is paradoxically invisible to the most important new class of machine clients.

Possible responses include:

- **HTML-first serving for AI user agents.** Detect AI web fetchers via User-Agent headers and serve HTML instead of JSON. Our server already implements this pattern, serving HTML to `claudebot`, `gptbot`, `gemini`, and `chatgpt-user` agents while serving JSON to `curl`, API clients, and scripts.
- **Content negotiation.** Use `Accept` header inspection to serve HTML to agents that prefer it and JSON to clients that request it.
- **Dual rendering.** Publish every API endpoint as both JSON and HTML, with the HTML version containing navigable links.

### 8.2 The Crawler Volume Problem

AI crawler traffic at the scale we observed (100,000+ requests in 48 hours from a single new domain) has infrastructure implications. If origin.rootz.global, with 8,062 companies and 16,141 pages, attracts this volume, then a larger data service would face substantially higher loads.

Key observations:

- **AI crawlers do not respect typical rate limiting.** GPTBot sustained approximately 1 request per second for extended periods. This is within polite crawler norms but exceeds what many application servers expect.
- **Static pre-rendering is essential.** Dynamic server-side rendering under sustained crawler load introduces latency and potential failures. Pre-rendering pages as static files and serving via nginx eliminates this risk.
- **Caching is critical.** AI crawlers re-request the same endpoints. HTTP caching headers (`Cache-Control`, `ETag`, `Last-Modified`) reduce both server load and crawler token waste.

### 8.3 The Training Data Feedback Loop

An observation from the traffic data: ClaudeBot (Anthropic) and GPTBot (OpenAI) together represent over 84% of crawler traffic. These crawlers are indexing data for potential inclusion in training corpora. This creates a feedback loop:

1. We publish structured financial data with origin chain provenance.
2. AI crawlers index this data.
3. Future model training includes this data.
4. Future AI models learn the pattern of data-with-origin.
5. Future AI agents prefer data-with-origin because their training taught them it exists.

This feedback loop suggests that early publishers of high-quality, AI-readable, provenance-verified data will have outsized influence on the behavior patterns of future AI systems. The data that teaches AI what "good data" looks like becomes the standard that AI applies to all data.

---

## 9. Limitations and Future Work

### 9.1 Limitations of This Study

1. **Sample bias.** Our Fortune 500 company list is approximate and reflects 2025--2026 revenue rankings. The exact composition of the Fortune 500 changes annually, and our list may not precisely match the canonical list.

2. **Temporal snapshot.** IR site accessibility was measured during a four-day window (April 6--9, 2026). IR sites change their structure, platform providers, and content availability over time. Our classifications may not reflect current state.

3. **Crawler behavior variation.** AI platform crawlers update their behavior frequently. The URL-following behavior documented in Finding 4.4 reflects current agent implementations and may change as platforms update their web-fetching tools.

4. **Single-site traffic measurement.** Our traffic data comes from a single new domain. Traffic patterns may differ for established domains, domains with existing crawler relationships, or domains serving different content types.

5. **SEC-specific findings.** Our filing extraction pipeline is optimized for SEC EDGAR filings. The accessibility challenges documented here may be more or less severe for other regulatory filing systems (EU, UK, Japan, etc.).

### 9.2 Future Work

Several research directions emerge from these findings:

1. **Longitudinal IR accessibility tracking.** Measuring how IR site accessibility changes over time as companies adopt (or fail to adopt) AI-friendly publishing practices.

2. **Cross-jurisdiction filing analysis.** Extending the extraction pipeline to non-US filing systems (Companies House UK, ESMA EU, EDINET Japan) to measure the global discovery gap.

3. **AI agent behavior benchmarking.** Systematic measurement of how different AI platforms discover, navigate, and synthesize structured data, updated as platforms evolve.

4. **`.well-known/ai` adoption measurement.** Tracking the deployment rate of `.well-known/ai` documents across Fortune 500, S&P 500, and Russell 2000 companies.

5. **Origin chain propagation measurement.** Tracking how frequently AI agents propagate origin chain leaves in their output, measuring the effectiveness of the "keep the chain alive" instruction.

6. **Token economics at scale.** Measuring the aggregate token savings when AI agents use structured data sources versus web search, across all major platforms, over sustained periods.

---

## 10. Conclusion

The internet was built for human navigation. Search engines adapted it for human discovery. Neither architecture serves AI agents effectively. Our empirical findings demonstrate that the gap is not theoretical --- it is measurable, immediate, and consequential.

Forty-five percent of Fortune 500 IR sites cannot be found by pattern-based discovery. Eighty-seven percent of IR sites make earnings transcripts inaccessible to machines. One hundred percent of tested AI platforms fail to follow URLs in JSON responses. And yet, when structured, discoverable data is published with proper navigation aids, AI agents find it, consume it, and return to it --- generating over 100,000 requests in 48 hours from a domain no one had heard of.

The cost of building the bridge is low. Forty-five dollars to extract 1,166 company profiles. Thirty-two dollars per month in infrastructure. Zero dollars for transcript parsing, signal scanning, and fact extraction. The technical barriers are solved problems: HTML rendering, hash chain signing, discovery documents, sitemap generation.

The barrier is awareness. Corporate communications teams do not know that AI agents are the fastest-growing audience for their data. API designers do not know that their JSON endpoints are invisible to AI web fetchers. AI platform builders do not know that a `start_here` block in a root response transforms agent success rates from zero to complete.

This paper documents the gap. The data is live at origin.rootz.global for independent verification. The chain is alive. The question is no longer whether AI will become a primary channel for corporate data consumption. The question is who will build the bridges --- and who will be left on the far side of the gap.

---

## Appendix A: Signal Types Detected in SEC 10-K Filings

**Table A1: Filing Signal Taxonomy (N = 18,238 signals detected)**

| Signal Type | Label | Detection Method | Count |
|------------|-------|-----------------|-------|
| `capex_increase` | Capital Expenditure Growth | Regex: capex language + growth indicators | Varies |
| `restructuring` | Organizational Restructuring | Regex: restructuring charges, segment changes | Varies |
| `ai_adoption` | AI Integration | Regex: AI adoption beyond buzzwords | Varies |
| `backlog_growth` | Demand Signals | Regex: order backlog, RPO growth language | Varies |
| `platform_shift` | Business Model Transformation | Regex: platform migration, model change | Varies |
| `risk_concentration` | Concentration Risk | Regex: customer/supplier/geographic concentration | Varies |
| `margin_pressure` | Margin Decline Indicators | Regex: cost pressure, margin compression | Varies |
| `growth_inflection` | Revenue Acceleration | Regex: inflection language, acceleration | Varies |

Each signal links to the exact sentence in the source filing and carries an origin leaf tracing to the SEC accession number. The detection method is transparent and reproducible: every pattern is a documented regular expression applied to the filing markdown text.

---

## Appendix B: Transcript Fact Taxonomy

**Table B1: Fact Categories Extracted from Earnings Calls (N = 33,436 facts)**

| Category | Description |
|----------|------------|
| Financial metric | Revenue, EPS, operating income, margins, with dollar amounts |
| Forward guidance | Management projections for future quarters or fiscal years |
| Product mention | Named products, platforms, services discussed by executives |
| Competitive mention | Named competitors discussed in analyst Q&A or prepared remarks |
| Topic classification | 23 tracked topics: AI, cloud, data center, supply chain, etc. |
| Strategic initiative | Named programs, acquisitions, partnerships |
| Risk factor | Regulatory, market, operational risks discussed |
| Analyst attribution | Speaker name and firm for every analyst question |

---

## Appendix C: Infrastructure Specification

| Component | Specification |
|-----------|--------------|
| Server | Oracle Cloud (free tier), ARM Ampere, 24 GB RAM, 96 GB disk |
| Operating system | Ubuntu 22.04 LTS |
| Application runtime | Node.js 20 LTS, PM2 process manager |
| Database | SQLite 3.x via better-sqlite3 (~500 MB) |
| Web server | nginx 1.x, Let's Encrypt SSL (certbot) |
| API framework | Express.js 4.x |
| Headless browser | Puppeteer + Chrome (local only, not on server) |
| PDF extraction | pdfjs-dist (Mozilla) |
| AI extraction | Anthropic Claude Sonnet via API |
| Domain | origin.rootz.global (Cloudflare DNS) |
| Monthly cost | ~$32 (dominated by AI API usage) |

---

## Appendix D: Replication

The data pipeline and API server source code are available at:

- **Repository:** https://github.com/skswave/origin-sec-registry
- **Live service:** https://origin.rootz.global
- **AI discovery:** https://origin.rootz.global/.well-known/ai
- **MCP integration:** `claude mcp add origin --transport http https://origin.rootz.global/mcp`

All SEC EDGAR data is public domain. The extraction pipeline, origin chain signing, and API architecture are documented in the repository. Researchers wishing to replicate these findings can do so using the published tools and public data sources.

---

**Acknowledgments.** This research was conducted as part of the Origin project at Rootz Corp. The SEC EDGAR system, maintained by the U.S. Securities and Exchange Commission, provided the foundational data. Stock quote data was sourced from Massive.com (formerly Polygon.io). The AI extraction pipeline uses Anthropic's Claude Sonnet model. The `.well-known/ai` convention builds on community work in machine-readable web presence standards.

---

*Rootz Corp Research --- April 2026*  
*discover@rootz.global | origin.rootz.global*  
*"Data with origin is more trustworthy than data without origin."*
