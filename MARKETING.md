# Origin IR Outreach — Marketing Context

## What We're Selling

Origin assembles AI-readable data sets for US public companies — sourced from SEC EDGAR filings, earnings transcripts, and verified company data — with cryptographic provenance. The data is designed to be consumed by AI systems first, on behalf of investors, analysts, and advisors.

**Product**: IR for AI — a subscription service that ensures a company's investor data is discoverable, accurate, and verifiable when AI agents answer investor questions.

**Proof point**: 125K+ AI agent queries logged across 8,000+ companies. We track which AI platforms research each company, what questions they answer, and how companies rank against peers.

## Tiers & Pricing

| Tier | Monthly | Annual | Audience |
|------|---------|--------|----------|
| Pro | $20 | $200 | Individual researcher |
| Analyst | $100 | $1,000 | Professional analyst |
| Full Access | $500 | $5,000 | Research firm |
| IR Essential | $500 | $5,000 | Company IR team |
| IR Professional | $1,000 | $10,000 | Mid-cap IR team |
| IR Enterprise | $2,500 | $25,000 | Large-cap IR team |

All IR tiers include 30-day free trial, no credit card required.

## Email Infrastructure

- **Sender**: discover@rootz.global (Gmail OAuth2 SMTP)
- **Auth**: SPF + DKIM (2048-bit) + DMARC — full deliverability
- **Address**: Rootz Corp, 111 Swamp Rd, Pittsfield MA 01201
- **CAN-SPAM**: One-click unsubscribe, physical address, clear sender identity
- **Tracking**: Open pixel, per-link click tracking, unique email IDs
- **Signing**: Every email carries an Origin proof — SHA-256 hash of claims, server-signed, verifiable
- **CRM**: sales_pipeline + sales_activity tables, visible at /sales

## Volume Ramp Plan

- Week 1 (May 13-19): 10-15 emails/day — top companies by query volume
- Week 2: 20-25/day — expand to broader list
- Week 3: 30-40/day — monitor deliverability
- Week 4+: 50/day ceiling per Gmail account; add second sender if needed

## Email Content Strategy

### Current Template (v1 — "AI Discovery Report")
- Opens with role framing ("We assemble AI-readable data sets...")
- Three stat boxes: AI indexing sessions, live queries, rank
- Peer comparison in sector
- Callout: "When ChatGPT answers an investor's question about TICKER..."
- CTA: "View AI Dashboard" button
- 30-day free trial bullet list
- Bold "Verify this message" link (Origin proof)

### Subject Line Variants
1. `{TICKER} ranks #{rank} in AI discovery among 8,000+ public companies`
2. `AI agents have indexed {TICKER} {crawlers} times — here's what they found`
3. `What does ChatGPT say about {TICKER} to investors? Here's the data.`

### Future Content Ideas (drip campaign)
- **Week 2**: "What AI agents are asking about {TICKER}" — top questions breakdown
- **Week 3**: "Your sector's AI visibility leader is {PEER}" — competitive angle
- **Week 4**: "{TICKER}'s earnings call had {N} facts AI can discover" — transcript depth
- **Week 5**: "We found {N} filing signals for {TICKER}" — 10-K intelligence

### Tone Rules (from feedback_marketing_tone.md)
- Don't overstate — AI CAN read IR sites, it just costs 130K tokens
- Don't fear-sell — this isn't "AI is replacing you"
- Rootz is a verification company — we prove where data came from
- "We hope you find this useful" — genuine helpfulness, not pressure

## Target Selection

Priority order:
1. Companies with highest AI query volume (they have the strongest story)
2. Companies in high-query sectors (semis, tech, energy, finance)
3. Companies with IR contacts we've scraped
4. Fortune 500 companies (brand recognition helps open rate)

Skip: WAVX (our own company), companies already subscribed, unsubscribed contacts.

## Key Metrics to Watch

| Metric | Target | Action if below |
|--------|--------|-----------------|
| Open rate | >25% | Change subject lines |
| Click rate | >5% | Improve CTA/dashboard |
| Bounce rate | <3% | Clean list, verify emails |
| Unsubscribe rate | <1% | Reduce frequency |
| Reply rate | >2% | Content is resonating |

## Tools

```bash
# Scrape IR contacts
node --env-file=.env src/ir-contact-scraper.js --limit 200
node --env-file=.env src/ir-contact-scraper.js --status

# Send outreach
node --env-file=.env send-outreach.mjs --limit 15
node --env-file=.env send-outreach.mjs --dry-run
node --env-file=.env send-outreach.mjs --tickers NVDA,AAPL,AMD

# Check metrics
curl https://origin.rootz.global/api/ir/outreach-metrics

# Check inbox for replies
node --env-file=.env check-inbox.mjs

# CRM
https://origin.rootz.global/sales
```
