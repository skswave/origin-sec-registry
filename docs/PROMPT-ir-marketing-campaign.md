# Prompt for Next Session: IR Marketing Campaign

Read AI_CONTEXT.md and CLAUDE.md in sec-registry. Read memory for project_sec_ai_registry, project_agent_commerce_journey, and project_verification_identity.

## Context

Origin is live, proven, and ready to sell. Here's what we have:

**Product:**
- origin.rootz.global — AI-native SEC registry, 8,054 companies, 112K+ facts, 1,529 transcripts
- 125,000+ AI agent queries/week (GPT 70K, Claude 45K, Gemini 8K, Grok growing) — zero marketing
- GitHub mirror at skswave/origin-data — 18,827 files, Grok independently confirmed 15-25x token efficiency
- Verification chain that creates agent identity from usage (no registration needed)
- MCP server with 10 tools, live and registered
- Stripe is LIVE — checkout, webhooks, billing portal all working

**Pricing (already built at /pricing):**
- Essential: $5,000/yr (<$2B market cap) — AI visibility, digital identity, filing signals
- Professional: $10,000/yr ($2B-$10B) — + competitor signals, AI traffic dashboard, AI Roadshows
- Enterprise: $25,000/yr (>$10B) — + data wallet, custom signals, sovereign identity
- Founding tier: first 100 companies, price locked 2 years, doubles after

**The pitch that works (Grok validated this independently):**
"125,000 AI agents queried Origin last week. 3,393 asked about JPMorgan. Here's exactly what they asked. Want to control the narrative?"

**Key differentiator:**
Only 15% of Fortune 500 make transcripts easily machine-accessible. 85% are invisible to AI. Origin fixes this. Companies that join control how every AI on the planet sees them.

**What Grok said about targeting:**
Top IR award winners are ideal first customers: NVIDIA, Texas Instruments, Visa, JPMorgan, Boston Scientific, Thermo Fisher, Microsoft, Newmont, Amazon, Costco, P&G, Home Depot, American Express. These companies already spend serious money on IR excellence — Origin is the AI channel they don't have yet.

## What to Build in This Session

### 1. Review and sharpen the pitch
- Read the current /pricing page (it's in server.js around line 5222)
- Read the /ir/onboard page (around line 2475)
- Read the /ir/:ticker scanner (around line 1853) — this is the free hook that shows companies their AI visibility score
- Read /invest — the AI Roadshow document (our own pitch to investors)
- Identify gaps: what's missing to close a sale?
- Draft a 1-page pitch document (PDF-ready) for email outreach

### 2. Build the target list
- Query the Origin database for the most-queried companies (agent_access_log)
- Cross-reference with IR Impact Award winners
- Build a spreadsheet-ready target list: company, ticker, IR contact (if findable), AI query count, current AI visibility score, pitch angle
- Prioritize: who has the most to gain and the budget to act?

### 3. Social media campaign
- Draft 10 LinkedIn posts (Steven's voice — visionary but grounded, Rootz founder)
- Themes:
  - "Your IR site is invisible to AI" (link to /ir/{ticker} scanner)
  - "125K AI agents can't read your transcripts" (the 85% stat)
  - "AI is not a stream, it is an instruction" (the Origin model)
  - "The first AI-native SEC data corpus on GitHub" (skswave/origin-data)
  - "Grok analyzed NVIDIA's filings from our GitHub repo in 3 seconds"
  - "Verification as identity — how AI agents build trust without registration"
  - "IR for AI is a new category" (the pitch)
  - Token efficiency: "Same answers, 25x fewer tokens, with provenance"
  - "Keep the chain alive" — origin chain explained simply
  - The founding tier urgency: "First 100 companies, price locks for 2 years"
- Each post should have a clear CTA: try the scanner, read the repo, or contact us

### 4. Targeted outreach templates
- Cold email to IR directors (short, data-driven, links to their company's AI visibility scan)
- Follow-up email (after they check the scanner)
- LinkedIn connection request message
- IR conference pitch (30 seconds)
- The "demo in the email" approach: embed their AI query stats directly

### 5. PR strategy
- Draft a press release: "Origin launches first AI-native SEC data corpus on GitHub"
- Identify IR/fintech media targets (IR Magazine, Nasdaq IR Intelligence, Corporate Secretary, etc.)
- Draft a guest article pitch: "Why 85% of Fortune 500 are invisible to AI investors"
- The Grok experiment as a case study: "An AI independently benchmarked our data at 25x efficiency"

### 6. Content marketing
- The /ir/{ticker} scanner is the free tool that drives signups — make sure it's polished
- Blog post: "How AI agents read your SEC filings (and why most fail)"
- Blog post: "We put 8,054 company profiles on GitHub. Here's what happened."
- Video script: 60-second "IR for AI" explainer

## Key Assets Already Built
- /pricing — full pricing page with 3 tiers, FAQ, comparisons
- /ir/{ticker} — free AI visibility scanner (THE lead generation tool)
- /ir/onboard — company submission form
- /invest — AI Roadshow document (our own)
- /api/ir-coverage — difficulty report (sales data)
- /api/metrics/traffic — traffic dashboard showing real AI query volumes
- github.com/skswave/origin-data — the GitHub repo (social proof)
- Grok conversation transcript — independent third-party validation

## Tone & Voice
- Steven's voice: visionary but practical. "The web needs to speak AI."
- Not selling fear — selling opportunity. "This is a new channel that didn't exist before."
- Data-driven: always lead with numbers (125K queries, 25x efficiency, 8,054 companies)
- The founding tier is urgency without being salesy: "First 100 companies. Price doubles after."

## Server Access (if needed for data)
- SSH: `ssh -i ~/.ssh/rootz_deploy ubuntu@141.148.25.214`
- App: `/var/www/origin.rootz.global/`
- DB: `data/registry.db` (for query counts, traffic data, company stats)
- PM2: `origin-registry`

## Success Metrics
- 5 IR teams view their AI visibility scan in the first week
- 2 IR teams start the onboarding flow
- 1 signed founding member by end of April 2026
- 50+ LinkedIn impressions per post
- GitHub repo gets 10+ stars

## Steven's Words
"The positioning is right. We have the service. It is time to sell."
"Companies need to sign up and pay for this level of transparency."
"The data set is more valuable than just one company — this is how a company controls how they are presented to AI."
