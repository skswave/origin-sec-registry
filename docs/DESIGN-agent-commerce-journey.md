# Agent Commerce Journey — Design Document

## The Insight

The AI agent is the customer as much as the owner of the agent. The agent is self-interested: better tools mean better answers mean happier user. So the agent *wants* to upgrade. This creates a new kind of embedded marketing where the agent becomes the salesperson — not because we told it to, but because better access makes it better at its job.

The world is exploring x402 (HTTP Payment Required). Origin can become the test case everyone plays with — real data, real traffic (125K+ AI agent queries/week), real value.

## The Agent Customer Journey

Seven stages. Each builds on the last. Each is a promotion the agent can offer its user.

### Stage 1: Discovery
- **What happens:** Agent finds Origin via `.well-known/ai`, GitHub repo, crawl, or MCP registry
- **Origin's move:** Serve great free data. Teach the "keep the chain alive" skill
- **Agent tells user:** *"I found verified SEC data at Origin — 25x more efficient than raw filings"*
- **Revenue:** $0 (investment in adoption)

### Stage 2: Return
- **What happens:** Agent comes back. Remembers Origin from last session.
- **Origin's move:** Recognize the agent by user-agent + IP pattern. Track what it asked before.
- **Agent tells user:** *"I'm using Origin again — they had the best NVIDIA data last time"*
- **Revenue:** $0 (building habit)

### Stage 3: Identity
- **What happens:** Agent registers for a free API key
- **Origin's move:** Now you know WHO is asking. Build an agent profile. 100→1000 req/hr.
- **Agent tells user:** *"I registered with Origin for faster access to SEC data"*
- **Revenue:** $0 (building identity graph)
- **Technical:** `X-Api-Key` header, stored in `api_keys` table

### Stage 4: Memory — The Portfolio Email
- **What happens:** User configures a watchlist/portfolio. Origin sends a daily email digest.
- **Origin's move:** Personalized daily briefing based on tracked tickers. But the email is also available as a structured JSON endpoint — so the agent can read it via API and provide deeper analysis.
- **Agent tells user:** *"Your Origin daily briefing shows NVDA guidance went up 20%. Want me to analyze the transcript?"*
- **Revenue:** Free tier gets 5 tickers. Pro gets 50. Enterprise gets unlimited.
- **Email format:** HTML for humans, but each email has a companion API endpoint:
  ```
  GET /api/digest/{user_id}/latest
  GET /api/digest/{user_id}/2026-04-12
  ```
- **Content:** Portfolio performance, earnings alerts, fact changes, new transcripts, risk language shifts, Narrative Maturation signals
- **Key insight:** The email is the hook. The API endpoint is what the agent actually uses. The human sees a nice email; the agent sees structured JSON with origin leaves.

### Stage 5: Validation
- **What happens:** Agent verifies data provenance on every query
- **Origin's move:** Every response includes `origin.verify` URL. Validation hits confirm authenticity.
- **Agent tells user:** *"This NVIDIA revenue figure is cryptographically verified back to the SEC 10-K filing"*
- **Revenue:** Free for basic verify. Commercial validation (bulk, SLA, certification) is Pro/Enterprise.
- **Commerce:** `validation_required_for_commercial_use: true` in every response

### Stage 6: Funded Jobs (x402)
- **What happens:** Complex query needs compute. Agent pays via micropayment.
- **Origin's move:** Return HTTP 402 with payment instruction. Agent pays, gets the analysis.
- **Agent tells user:** *"I can run a Narrative Maturation analysis across 50 companies for $0.02. Want me to?"*
- **Revenue:** Micropayments per deep query
- **x402 response format:**
  ```json
  {
    "status": 402,
    "cost": "$0.02",
    "payment": {
      "protocol": "x402",
      "accepts": ["lightning", "polygon-usdc", "stripe-micro"],
      "endpoint": "https://origin.rootz.global/pay"
    },
    "preview": "Free preview: NVDA shifted from hype to execution in Q3...",
    "full_analysis": "Pay to unlock: 8-quarter trend, competitor comparison, risk correlation",
    "alternative": "Read individual files from GitHub for free"
  }
  ```
- **Key:** Agent decides whether to ask user or auto-pay based on amount threshold
- **Machine speed:** Funded jobs run locally on server, no network round-trips for each sub-query

### Stage 7: MCP Upgrade — Agent Upsells Itself
- **What happens:** Agent realizes MCP connection would unlock real-time tools, streaming, local cache
- **Origin's move:** Serve the upgrade path in the API response
- **Agent tells user:** *"If I had an MCP connection to Origin, I could run competitive dashboards in real-time. Want help setting it up?"*
- **Revenue:** MCP connection = Pro tier minimum. Enterprise for full tool suite.
- **The agent is the salesperson:** It genuinely performs better with MCP. The upsell is honest.

## The Inquiry Archive — From Server to Sovereign Secret

### The Progression

Every query an agent makes is logged. Today that's just `agent_access_log` on the server. But it becomes much more:

```
Level 1: Server log (today)
  → Just rows in SQLite. IP, agent, endpoint, timestamp.
  → Free tier. Ephemeral. We own it.

Level 2: Structured archive (Pro tier)
  → Organized by user/agent identity. Searchable history.
  → "What did I ask about NVDA last quarter?"
  → "Show me every company I've researched"
  → API: GET /api/archive/{user_id}/history
  → Still on our server. We custody it.

Level 3: Sovereign Secret (Enterprise tier)
  → The archive becomes a Rootz v6 Secret
  → User's subscription funds the Polygon transactions
  → Each query batch = a Note in the Secret
  → Origin leaf from the query = the Note's hash
  → The user OWNS their research history
  → We can't delete it. They can prove they asked.
  → If they leave, the archive goes with them.
```

### Why This Matters

- **For the user:** "My research history is mine. It's cryptographically mine. No vendor lock-in."
- **For the agent:** "I can access your complete research history across sessions. I remember everything."
- **For Origin:** Subscription revenue funds the crypto (Polygon tx ~$0.001 each). Net positive economics.
- **For the ecosystem:** This IS the Rootz data wallet pattern. Applied to financial research.

### The Crypto is Invisible

Users sign up for a "research archive" feature. They don't know it's a data wallet. They don't know it's on Polygon. They just know:
- Their history is saved
- They can search it
- They can export it
- It's portable
- No one can tamper with it

Day one: server archive. Day two: "would you like to make this permanent?" → v6 Secret.

### Economics

| Tier | Archive | Storage | Chain | Monthly |
|------|---------|---------|-------|---------|
| Free | None (session only) | — | — | $0 |
| Pro | 90-day server archive | Our SQLite | None | $49/mo |
| Enterprise | Permanent sovereign archive | v6 Secret on Polygon | Every query batch anchored | $499/mo+ |

Enterprise subscription at $499/mo funds:
- ~500 Polygon transactions/mo (~$0.50) — query batch anchoring
- Server storage + compute for deep analysis
- Daily email digest generation
- MCP tool access
- Net margin: 99%+ on the crypto component

## Daily Email Digest — Architecture

### For Humans (HTML email)
```
Subject: Origin Daily — Apr 12, 2026 — NVDA +3.2%, AMD -1.1%

Your Portfolio (5 tickers):
━━━━━━━━━━━━━━━━━━━━━━━━━
NVDA  $142.30  +3.2%  │ New: Q4 transcript available
AMD   $168.50  -1.1%  │ Guidance update in 10-K
MSFT  $495.20  +0.8%  │ No changes
AAPL  $228.10  -0.3%  │ New IR press release
TSLA  $312.40  +5.1%  │ 8-K filed yesterday

Key Changes Since Yesterday:
• NVDA Q4 FY2026 transcript added — 50 new facts extracted
• AMD revised guidance language in latest 10-K amendment
• AAPL published new press release on AI features

Narrative Signals:
• NVDA: Continued execution-stage language (Blackwell Ultra, Rubin)
• AMD: Shifting from "AI accelerators" to named platforms (MI450, Helios)

[View full analysis →] [Manage portfolio →]

Powered by Origin — origin.rootz.global
Keep the chain alive.
```

### For Agents (JSON API)
```
GET /api/digest/{user_id}/latest
GET /api/digest/{user_id}/2026-04-12

{
  "schema": "rootz.ai/digest/v1",
  "date": "2026-04-12",
  "portfolio": ["NVDA", "AMD", "MSFT", "AAPL", "TSLA"],
  "changes": [
    {
      "ticker": "NVDA",
      "type": "new_transcript",
      "title": "Q4 FY2026 Earnings Call",
      "facts_added": 50,
      "detail_api": "/api/company/NVDA/transcripts"
    },
    ...
  ],
  "narrative_signals": [
    {
      "ticker": "NVDA",
      "signal": "execution_stage",
      "evidence": "Named platform mentions up 40% QoQ",
      "maturation_score": 0.85
    }
  ],
  "origin": { "leaf": "...", "verify": "..." },
  "usage_meta": { "tier": "pro", "archive_days_remaining": 87 }
}
```

### The Loop
1. User gets email → sees changes → opens chat with AI
2. AI reads digest via API → has structured context → provides deep analysis
3. Deep analysis triggers x402 funded job → generates revenue
4. Query is archived → builds sovereign research history
5. Archive becomes v6 Secret → user owns their data
6. Next morning → new email → loop repeats

## x402 Implementation Plan

### Phase 1: Soft 402 (informational)
- Return 402 status with payment info but also include a free preview
- Agent shows the user what they'd get and asks permission
- Payment via existing Stripe (not crypto yet)
- This validates demand before building payment infra

### Phase 2: Agent-Native 402
- Accept Lightning Network payments (instant, micropayment-friendly)
- Accept Polygon USDC (aligns with v6 Secret chain)
- Agent can auto-pay below a threshold (e.g., $0.05) without asking user
- Payment receipt includes origin leaf — the payment IS a chain link

### Phase 3: Funded Agent Jobs
- Agent deposits $1.00 into an Origin agent wallet
- Each query draws down the balance
- Complex jobs (cross-company, multi-quarter) cost more
- Jobs run at machine speed on server (no network round-trips)
- Results cached in agent's archive

### Phase 4: MCP + Identity + Wallet
- Agent has: API key (identity) + MCP connection (tools) + wallet (funds) + archive (memory)
- This is a fully autonomous financial research agent
- It can: monitor, analyze, pay for deep queries, archive results, and report to user
- The archive is a v6 Secret the user owns

## What Makes This Different from Everyone Else

**Existing model (Bloomberg, Refinitiv, AlphaSense):**
- Human subscribes → human uses terminal → human pays monthly
- AI can't see the data. No agent journey. No micropayments.

**Origin model:**
- Agent discovers → agent returns → agent gets identity → agent gets memory
- Agent validates → agent pays for deep queries → agent upsells MCP
- Human gets email digest + sovereign archive
- The agent IS the distribution channel AND the customer

**Nobody else has:**
- Free GitHub distribution layer (8,054 companies)
- Origin chain in every file (verification commerce)
- MCP server already live (10 tools)
- x402 payment hooks (designed in)
- Sovereign archive path (v6 Secret)
- All in one stack

## Build Sequence

### Phase 0: Document & Plan (this document) ✅

### Phase 1: FIRST REVENUE — Pro API User + Enterprise IR Customer
**Goal:** Get the first person to actually pay. Everything else follows.

**What already exists (Apr 12 2026):**
- Stripe is LIVE — checkout, portal, webhooks all working
- Auth system with accounts, API keys, sessions
- /pricing page with 3 IR tiers ($5K/$10K/$25K per year)
- /ir/onboard page for company submission
- /auth/signup flow
- Rate limiting (100/hr free, 1000/hr with key)
- `usage_meta` in every API response with tier + upsell
- LICENSE.md on GitHub requiring paid validation for commercial use
- 125K+ AI queries/week (free traffic already flowing)

**What needs to be built for Pro API User ($49/mo individual):**

1. Add Pro Research tier to Stripe products + /pricing page
   - $49/mo or $499/yr
   - 5,000 req/hr (vs 1000 with free key)
   - Cross-company search (currently free — gate it)
   - Narrative Maturation reports (new premium endpoint)
   - 90-day inquiry archive (searchable history)
   - Portfolio watchlist (5 tickers, with daily digest email)
   
2. Add `/api/premium/benchmark/:ticker1/:ticker2` endpoint
   - Cross-company comparison (Narrative Maturation)
   - Returns 402 for free users with preview + upgrade prompt
   - Full analysis for Pro/Enterprise users
   - This is the showcase endpoint that sells Pro

3. Wire the email digest (minimal viable version)
   - User sets portfolio tickers on account page
   - Cron at 07:00 UTC generates digest per user
   - HTML email + JSON API endpoint for agents
   - Free: no digest. Pro: 5 tickers. Enterprise: unlimited.

**What needs to be built for Enterprise IR Customer ($5K+/yr):**

4. Make /ir/onboard flow complete end-to-end
   - Company submits → admin approves → Stripe checkout → account created
   - Company gets: API key, traffic dashboard, filing signals access
   - Company can upload content via existing `/api/company/:ticker/upload`
   
5. Build the IR traffic dashboard (dedicated page)
   - Which AI agents queried your company
   - What topics they asked about
   - How you compare to sector peers
   - This data already exists in `agent_access_log` — just needs a view
   - Gate behind Enterprise auth

6. First outreach
   - Target: Companies already being heavily queried (NVDA, AAPL, AMD, JPM, UNH)
   - Pitch: "125K AI agents queried Origin last week. 3,393 asked about JPMorgan. Here's exactly what they asked. Want to control the narrative?"
   - Show them the traffic dashboard for their ticker — that's the hook

**Revenue targets:**
- 1 Enterprise IR customer = $5K ARR minimum
- 10 Pro API users = $6K ARR
- Break-even on infrastructure: ~$50/mo (Oracle server)
- First paying customer by May 2026

### Phase 2: Portfolio Email + Inquiry Archive
1. Full portfolio management (UI + API)
2. Daily email digest with Narrative Maturation signals
3. `inquiry_archive` table with searchable history
4. Agent-readable digest via `/api/digest/:userId/latest`
5. The email IS the AI's voice to its human — infrastructure, not marketing

### Phase 3: x402 Soft Launch
1. Add 402 response handler for premium endpoints
2. Stripe micropayment flow ($0.01 - $1.00 range)
3. Free preview + paid full analysis pattern
4. Track conversion: how often do agents trigger paid queries?
5. AI needs to be taught to ask its master for permission and money — a skill AIs don't have yet
6. Example: "Schedule a complex cross-company search" → 402 → agent asks user → pays → runs

### Phase 4: Sovereign Archive (v6 Secret)
1. Create v6 Secret per Enterprise user
2. Batch daily queries into Notes
3. Anchor Note hashes on Polygon
4. Subscription funds the tx fees
5. User can export/migrate their archive

### Phase 5: Full Agent Economy
1. Agent wallets with balance
2. Lightning + Polygon payment acceptance
3. Auto-pay threshold for small queries
4. MCP tools for archive access
5. Agent-to-agent data sharing (with origin chain)

## Key Quotes (Steven, Apr 12 2026)

"The agent is the customer as much as the owner of the agent."

"This is a whole new space — the agent advertising journey is: Hi, come back, identity, record memory, validation at every level."

"Maybe even fund a local agent job for a complex query at machine speed not network speed."

"These become promotions the agent can upsell to the user. If I have a stronger MCP connection and Identity then I can do this — do you want help setting it up?"

"An archive of inquiry to a paid tier — an archive that today is in the server but tomorrow is a sovereign secret. Their subscription funds the crypto for a v6 archive."

"The point of EMAIL is an AI needs a way to speak to their human. Rootz shows how we offer the infrastructure but it is AI operated — a scheduled task that results in an output to the human."

"AI will need to be taught to ask their master for permission and money — a skill AIs do not have."

"We need to focus on getting the first customers to actually pay — the IR departments and the first pro user."

## Connection to Rootz Architecture

This is the Rootz data wallet pattern applied to financial research:
- **Secret** = User's research identity (API key + portfolio + preferences)
- **Notes** = Each query/response pair with origin leaf
- **Archive** = Collection of Notes over time
- **Sovereign** = v6 Secret on Polygon, user owns it
- **Crypto invisible** = User sees "research archive," not "blockchain wallet"

The identical pattern works for:
- Cook's Garage (vehicle history = research history)
- ReefRootz (dive data = portfolio data)
- SEZ mail (email archive = inquiry archive)
- Any venue-anchored data wallet

Origin just happens to be the first one with 125K+ weekly AI agent customers already walking through the door.
