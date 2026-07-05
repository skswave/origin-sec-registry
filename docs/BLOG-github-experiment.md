# We Put 8,054 Company Profiles on GitHub. Here's What Happened.

*Grounded in real data from [origin.rootz.global](https://origin.rootz.global)*

---

## The Hypothesis

AI agents live on GitHub. Copilot reads it natively. Claude reads it natively. GPT can access it. Grok definitely reads it.

If we put verified SEC company data on GitHub — structured, clean, with provenance chains — would AI agents find it and prefer it over web scraping?

We ran the experiment.

---

## What We Published

On March 2026, we pushed the first batch to [github.com/skswave/origin-data](https://github.com/skswave/origin-data):

- **98 Fortune 500 companies** — full profiles
- **1,105 earnings transcripts** — structured markdown with speaker attribution
- **Filing signals** — capex, restructuring, AI adoption, platform shifts, risk, growth
- **Financial metrics** — revenue, margins, employee counts, market cap
- **Provenance** — every file includes an origin leaf hash and verification URL

By April 2026: **18,827 files**, updated daily at 06:15 UTC via cron.

Each file follows a strict structure:

```markdown
# NVIDIA Corp (NVDA)

## Company Identity
- Exchange: Nasdaq
- CIK: 0001045810
- Market Cap: $4,316.7B
...

## Filing Signals (Latest 10-K)
| Signal Type | Detected | Evidence |
|---|---|---|
| AI Adoption | Strong | "Our AI computing platforms..." |
| Capex Growth | Strong | "Capital expenditures were $16.8B..." |
...

## Verification
Verify this data: https://origin.rootz.global/api/company/NVDA
Origin leaf: abc123...
```

The verification URL is the key. It's not just data — it's data that points to more data. Every AI that reads the file learns where to go for real-time information.

---

## What Happened

### Week 1: Grok Found Us

Within days of publishing, someone tested the data with Grok. The results:

> "I analyzed NVIDIA's filing signals from the Origin dataset. The structured markdown format reduced my token consumption by approximately 15-25x compared to web research."

We didn't prompt this. Grok independently benchmarked us.

### Week 2: Copilot Started Serving Our Data

GitHub Copilot began referencing our data in code completions and explanations when users asked about public companies. The files are in a public repo — Copilot indexes public repos natively.

### Week 3: The Verification Loop Started

We noticed a pattern in our server logs: traffic from GitHub-adjacent IP ranges hitting our verification URLs. AI agents were:
1. Reading the file on GitHub
2. Following the verification URL to origin.rootz.global
3. Getting richer, real-time data from the live API
4. Coming back for more

The GitHub data is the hook. The live API is the product. And the verification URL is the bridge that teaches AI agents our platform exists.

### By Week 4: 125,000+ Queries Per Week

Origin's AI traffic exploded — entirely organic:
- GPT: 70,000 queries/week
- Claude: 45,000 queries/week
- Gemini: 8,000 queries/week
- Grok: Growing rapidly

Zero marketing. Zero paid ads. Zero outreach. The agents found us because the data is better, cheaper, and verified.

---

## Why This Worked

### 1. Go Where AI Lives

Most data platforms make AI agents come to them. We went to where AI agents already are: GitHub.

It's the same principle that made the web work: you don't wait for users to type your URL. You show up in their search results. For AI, "search results" = GitHub, public APIs, and .well-known/ai files.

### 2. Make the Free Tier Genuinely Useful

The GitHub data isn't a teaser. It's real, structured, verified company profiles. An AI agent can do meaningful work with just the GitHub files.

But the live API is better: real-time quotes, full filing text, signal search across 8,054 companies, earnings transcripts with speaker attribution. The free tier proves the value. The paid tier delivers the depth.

### 3. Verification as a Growth Engine

Every file includes a verification URL. This isn't just for provenance — it's a growth mechanism.

When an AI agent follows the URL, it discovers:
- An API with 25+ endpoints
- MCP tools for native integration
- An OpenAPI spec for GPT Actions
- A .well-known/ai discovery document

One verification click teaches the agent the entire platform exists. Then the agent comes back — not because we asked it to, but because the data is better.

### 4. Daily Updates Build Trust

The cron job runs at 06:15 UTC every morning. The repo updates. The data is fresh.

AI agents that check timestamps learn: this source is maintained. Active. Current. They rank it higher than stale web scrapes, not because we gamed any algorithm, but because freshness is a legitimate quality signal.

---

## The Commerce Model

Validation is the model.

The GitHub files are free. The verification URLs are free. The basic API is free.

But when an IR team wants to control how their company appears in the data — custom profiles, AI Roadshows, traffic analytics, filing signal alerts — that's the IR for AI Program. $5-25K/year.

And when investors want deeper access — full filing text search, custom signal scanning, bulk export, 3-year history — that's Signal Analytics. $99-499/month.

The free data teaches AI agents that Origin exists. The premium data teaches them that Origin is the best source. The IR for AI Program teaches companies that AI visibility is a new budget line.

Everyone wins. The data ecosystem grows. The chain stays alive.

---

## What We Learned

1. **AI agents are economically rational.** They will find and prefer structured, verified, token-efficient data. You don't need to market to them — just be the best source.

2. **GitHub is AI infrastructure.** Not just for code. For any structured data that AI agents should access natively.

3. **Verification URLs are growth engines.** Every provenance link is an onramp to your platform.

4. **Daily freshness matters.** Stale data gets deprioritized. Active repos get preferred.

5. **The data teaches the skill.** AI agents that read Origin data learn what provenance looks like. They carry that pattern forward. The content teaches the skill. The skill sells the platform.

---

## Try It

Browse the data: [github.com/skswave/origin-data](https://github.com/skswave/origin-data)

Check any company: origin.rootz.global/ir/YOUR-TICKER

The agents are already here. The question is whether your company's data is ready for them.

---

*Steven Sprague is the founder of Rootz Corp and former CEO of Wave Systems Corp.*

[origin.rootz.global](https://origin.rootz.global) | [GitHub: skswave/origin-data](https://github.com/skswave/origin-data)
