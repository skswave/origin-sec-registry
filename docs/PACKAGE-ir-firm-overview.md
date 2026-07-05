# Origin — AI Visibility for Investor Relations

*A partnership opportunity for IR advisory firms*

---

## The Shift That's Already Happened

Every serious investor now uses an AI assistant. GPT, Claude, Gemini, Grok, Perplexity — these agents research companies 24 hours a day, across every time zone, for every fund, family office, and retail investor on the planet.

Last month, **233,000+ AI agent queries** came through Origin — our structured SEC data platform. GPT alone accounted for 74,000. Claude: 62,000. Gemini: 12,000. All organic. Zero marketing.

The AI agents showed up because Origin serves company data in **2,000 tokens with cryptographic provenance** back to SEC.gov. The alternative — scraping a corporate IR site — costs 130,000 tokens, takes 45-90 seconds, and produces results with no verification.

AI agents are economically rational. They prefer the source that's cheaper, faster, and verified.

**The question for your clients:** When an AI investor assistant researches their company, does it read a structured, verified version? Or whatever it can scrape from the open web?

---

## What Origin Does

Origin makes SEC filings easy for AI to consume, then shows companies who's reading them.

We sit between AI agents and public company data. We've already done the hard work:

| Asset | Scale |
|---|---|
| Companies indexed | 8,062 |
| AI-extracted profiles | 5,392 |
| SEC filings indexed | 1,191,000 |
| Filing signals detected | 112,610 |
| Earnings transcripts | 2,396 |
| Extracted facts | 42,063 |
| AI agent queries | 233,000+ and growing |

Every response carries an **origin chain** — a cryptographic hash that traces back to the SEC's PEM signature on the original filing. When an AI cites Origin data, the chain of custody is provable.

---

## Why IR Firms Should Care

### 1. It's a new service line for your clients

AI visibility is a category that didn't exist 12 months ago. Your clients spend $50-200K/year on traditional IR — roadshows, platforms, webcasting — to reach human analysts. But the fastest-growing audience for investor data is now AI agents.

**Origin's IR for AI program** lets you offer your clients something nobody else has: visibility into the AI channel, with verified data presentation and traffic analytics.

### 2. Integration is trivially simple

No technology changes. No platform migration. No API work. The integration is:

1. **Add 2-3 links** to the company's existing IR page (pointing to their Origin profile and scanner)
2. **Add a small text block** — a `.well-known/ai` instruction that tells AI agents where to find verified data
3. **We create an Origin Skill** — a structured document that any AI can read to understand the company

That's it. 30 minutes of work. The company's existing IR site stays exactly as it is.

### 3. It's a press release for your client

Every company that joins gets a story: *"[Company] launches AI Visibility program for investors."* In a market where every CEO talks about AI but few have done anything concrete for their IR program, this is a differentiator.

### 4. The output is signed and verified

This is Origin's core technology. Every piece of data served to AI agents is cryptographically signed with an origin chain back to the SEC filing. When an AI cites your client's data, the chain proves it came from the company's verified filings — not a web scrape, not a cached page, not a hallucination.

In a world where AI-generated misinformation is a growing concern for public companies, signed output is a meaningful safeguard.

### 5. It costs less than a single roadshow lunch

| Tier | Market Cap | Annual Price |
|---|---|---|
| Essential | Under $2B | $5,000/year |
| Professional | $2B – $10B | $10,000/year |
| Enterprise | Over $10B | $25,000/year |

Founding tier pricing — locked for 2 years for the first 100 companies. 90-day money-back guarantee.

---

## What Your Clients Get

**AI Visibility Score & Scanner** — A free, live report showing how well AI agents can find and read the company's investor data. Most companies score C or D. The scanner page IS the demo: `origin.rootz.global/ir/{TICKER}`

**AI Traffic Analytics** — Which AI agents query their data (GPT, Claude, Gemini, Grok), what topics they ask about, how they compare to peers. This data doesn't exist anywhere else.

**Origin Chain Anchoring** — Every fact about the company cryptographically signed back to their SEC filings. When AI cites them, the chain is verifiable.

**Filing Signal Monitoring** — 8 signal types detected from actual 10-K text: capex growth, restructuring, AI adoption, platform shifts, margin pressure, and more. Transparent methodology — every signal links to the source sentence.

**AI Roadshows** — A new format for investor communication. Structured markdown that every AI investor assistant can digest, verify against SEC filings, and present to their investors. Always live, always current.

**Origin Skill** — A structured document created for each company that teaches any AI how to research them properly. The skill includes: where to find data, what's verified, how to check provenance, and what the company considers its key messages.

**Research Seats** — Full access to Origin's filing signal analytics for the IR team.

---

## The Integration — 30 Minutes

### Step 1: Add a link to the IR page (5 minutes)

Add to the company's investor relations page:

```html
<a href="https://origin.rootz.global/ir/TICKER">AI Investor Visibility</a>
```

That link takes AI agents (and humans) to the company's structured, verified data profile.

### Step 2: Add .well-known/ai (10 minutes)

Create one JSON file at `company.com/.well-known/ai`:

```json
{
  "name": "Company Name",
  "description": "Investor relations data for Company Name",
  "origin": "https://origin.rootz.global/api/company/TICKER",
  "scanner": "https://origin.rootz.global/ir/TICKER",
  "contact": "ir@company.com"
}
```

This tells AI agents: "For verified investor data, go to Origin." One file, no code changes, no JavaScript.

### Step 3: We create the Origin Skill (we do this)

Origin creates a structured skill document for the company — a markdown file that any AI can read to understand the company's data sources, key messages, and verification chain. The skill is signed and published on Origin.

### That's it.

No platform migration. No API integration. No developer time. The company's existing IR site stays unchanged.

---

## The Partnership Model

### For the IR firm:

- **Recommend Origin to your clients** as part of their IR communications program
- **We handle all technical work** — profile extraction, skill creation, data structuring, analytics
- **You provide the relationship** — you know your clients, their needs, their board's priorities
- **Revenue share available** for firms that bring multiple clients (contact us for details)

### For your clients:

- **AI visibility** — a new channel they didn't know they needed, made simple
- **Press release opportunity** — "Company launches AI Visibility for investors"
- **Competitive advantage** — early adopters define how AI presents their sector
- **Zero disruption** — nothing changes about their existing IR workflow

---

## The Press Release Angle

Every company that signs up gets a story. Here's the frame:

> **[Company] Partners with Origin to Launch AI Visibility Program for Investors**
>
> *First in [sector] to provide verified, AI-readable investor data with cryptographic provenance*
>
> [Company] today announced a partnership with Origin (origin.rootz.global) to make its investor relations data fully accessible to AI investor assistants. The program provides structured, verified company data to the AI agents that institutional and retail investors increasingly rely on for research and analysis.
>
> Through Origin's IR for AI program, [Company]'s SEC filings, earnings transcripts, and investor presentations are extracted into AI-readable formats and signed with a cryptographic origin chain back to the SEC's original filing signatures.

This positions the company as AI-forward without making any claims they can't back up. The data is real. The signing is real. The traffic analytics are real.

---

## About Origin / Rootz Corp

Origin is built by Rootz Corp, founded by **Steven Sprague** — former CEO of Wave Systems Corp (WAVX), who spent 25 years building the trusted computing standards (TPM/TCG) now embedded in every computer and phone on the planet. The same trust architecture that secures hardware now secures financial data for AI.

Origin has been live since April 2026, serving 233,000+ AI queries with zero marketing. The platform is production infrastructure, not a prototype.

**Contact:** discover@rootz.global | origin.rootz.global

---

## Next Steps

1. **Check any client's AI visibility:** origin.rootz.global/ir/{TICKER} (free, instant)
2. **Read our AI Roadshow document:** origin.rootz.global/invest (this is how we pitch ourselves to AI)
3. **Email us:** discover@rootz.global — we'll walk through the program and discuss partnership terms
