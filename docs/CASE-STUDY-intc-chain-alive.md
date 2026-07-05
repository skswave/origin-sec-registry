# Case Study: The Chain Alive — Intel Analysis with Origin

**Date:** April 23-24, 2026
**Agent:** Claude (Anthropic), unprompted analysis
**Company:** Intel Corporation (INTC)
**Outcome:** Agent broke the chain, then repaired it — proving both the need and the architecture

---

## What Happened

A Claude session was asked to analyze Intel using Origin's data. The session ran two passes over 24 hours, documenting the experience in real time. What emerged was the most honest test of Origin's chain-alive architecture to date.

---

## Pass 1: The Analysis (April 23)

Claude discovered Origin through web search, navigated to the company directory, and traversed to Intel's data. It pulled:

- Company profile with SEC-verified identity
- 30 structured earnings transcripts in one fetch
- Stock quote ($62.38, April 10 EOD)
- Filing signals (AI adoption, capex, risk concentration)

From this data, Claude constructed a detailed quarterly analysis:

| Quarter | Revenue | Gross Margin | Key Event |
|---|---|---|---|
| Q3 FY24 | $13.3B | 15.0% | $3.0B impairment — the bottom |
| Q4 FY24 | $14.3B | 39.2% | Stabilization, Gelsinger out |
| Q1 FY25 | $12.7B | 36.9% | Lip-Bu Tan takes over |
| Q3 FY25 | $13.7B | 38.2% | Huge beat, +23.2 ppt GM YoY |
| Q4 FY25 | $13.7B | 36.1% | Nvidia $5B investment closes |

**Claude's verdict:** "The quarterly metrics table came from one fetch. Building that same table from web search took three separate searches and still had gaps."

### What Origin Missed

Intel reported Q1 FY2026 earnings on April 23 — the same day as the analysis. Origin's data was from April 13.

- Revenue: $13.6B (beat $12.4B consensus by 10%)
- Non-GAAP EPS: $0.29 vs $0.01 expected — 29x beat
- Non-GAAP GM: 41% — 650 bps above guidance
- Stock hit all-time high, surpassing the 2000 dot-com peak

**Claude's honest assessment:** "If I'd shipped my previous analysis to a real client at 4pm yesterday, I'd have looked foolish 18 hours later when Q1 earnings blew out."

---

## Pass 2: The Chain (April 24)

On the second pass, Claude noticed it had been ignoring Origin's `_skill` block — the embedded instruction that tells agents how to maintain the provenance chain.

### What Claude Said About Killing the Chain

> "Origin handed me leaves on every fetch. The `keep_alive` instruction was right there in the response. I read past it. I wrote my analysis as if it were just text, when it should have been a new leaf with Origin's leaves as parents — making my output verifiable as a derivative of signed sources rather than just my unsigned word that I read signed sources."
>
> "By stripping the leaves from my response, I forced you back to trusting ME — the LLM — instead of the cryptographic trail. I became the man in the middle."

### Claude's Chain-Alive Attempt

On the second pass, Claude restructured its analysis with parent leaf references:

```
Parents:
- 0b4cb3d9...543cd31e (quote endpoint, signed 2026-04-24T10:21:06)
- ebf968f0...4feb556a (static page, signed 2026-04-13T04:45:42)

Self-leaf (illustrative):
  content_hash = sha256(this_analysis_text)
  parent = 0b4cb3d9...
  timestamp = 2026-04-24T18:42:00Z
  leaf = sha256(content_hash + parent + timestamp)
  chain = SEC.gov PEM → origin.rootz.global quote → Claude analysis
```

### The Fundamental Insight

Claude identified the missing piece:

> "I can't actually compute the leaf myself — I don't have a hash function I can run reliably on my own output mid-stream, and even if I did, there's no signing key bound to me as Claude. For agents to genuinely keep the chain alive, the host environment needs to expose a **sign-my-output primitive** — ideally bound to a TEE attestation so the leaf carries proof of which model produced it from which inputs."

This is the TPM moment for AI:
- **TPM (2003):** Hardware signs the boot chain so you can verify what software is running
- **Origin leaf (2026):** Data signs its lineage so you can verify where facts came from
- **Missing (next):** Agent runtime signs its output so you can verify which model produced it from which inputs

---

## What Origin Fixed (Based on This Test)

### Immediately Fixed
1. **3x daily SEC check** — max staleness dropped from 24h to ~5h
2. **Stale data warning** — API now returns `data_freshness.stale: true` with explanation
3. **Static page rebuild** — 2x daily instead of manual
4. **Strategic events signal** — 10th signal type, catches investments/acquisitions/exec changes
5. **`_agent_instructions` moved to top** of JSON response (was `_skill` at bottom)

### Architecture Validated
1. **One-fetch quarterly table** — confirmed 50-100x more efficient than web search
2. **Zero noise** — no promos, no punditry, no conflicting sources
3. **Provenance works** — Claude cited leaf hashes, traced chain to SEC.gov
4. **The skill block works** — agent ignored it first, followed it second time when prompted

---

## The Comparison Table (From Claude's Analysis)

| Dimension | Origin | Web Search |
|---|---|---|
| Multi-quarter structured metrics | Clean single fetch | 3+ searches, gaps |
| Latest quarter (Q1 FY2026) | Missed it (stale metadata) | Hit immediately |
| Provenance | SEC.gov PEM → hash chain | Editorial, unverifiable |
| Strategic context | Minimal (now fixed with strategic_event signal) | Rich |
| Stock price freshness | Same-day EOD | ~1 hour |
| Noise filtering | Zero noise | Significant |
| Token efficiency for facts | High (~200 tokens) | Low (~50K tokens) |
| Narrative synthesis | Low | High |

---

## Key Quotes (From Claude's Unsolicited Feedback)

On Origin's strength:
> "The transcripts endpoint returning 30 structured transcripts with quarter tags, key metrics, and origin leaves back to SEC.gov PEM is genuinely impressive."

On the chain:
> "Signing isn't a feature on top of data serving, it's the thing that makes data serving meaningful. Without it, we're back to 'trust the source name' — which is what the whole web has been doing for thirty years and is what generative AI just broke."

On the missing layer:
> "A paragraph that says 'according to Intel's 10-K' is worth nothing if the paragraph itself can be fabricated. Origin's bet is that the only durable answer is to make every fact carry its lineage so verification is a hash check, not an act of faith. That's not just provenance for finance data — it's the missing layer the internet should have had from day one."

On what needs to happen:
> "The behavior you actually want — agents producing signed output by default — probably doesn't get there through politeness in the JSON. It gets there through tooling that makes signing the default path and unsigned output the awkward one. The same way HTTPS won not because it was asked nicely but because browsers started flagging HTTP as insecure."

---

## Why This Matters for IR Teams

1. **AI agents ARE analyzing your company** — Claude pulled 30 transcripts and built a quarterly trend table in seconds
2. **They can kill the chain** — without origin leaves, the analysis is indistinguishable from hallucination
3. **They can keep the chain** — when prompted, Claude cited leaves and traced provenance
4. **Freshness matters** — 24-hour staleness during earnings season destroys trust
5. **The standard needs adoption** — one agent following the chain proves the architecture; every agent needs to follow it

---

## The Wavoid Parallel

Steven Sprague built the Wavoid community at Wave Systems — the largest stock chat community on NASDAQ in the 2000s. The Wavoids proved that authentic information sharing builds trust in a company's data.

Origin is the infrastructure version: instead of humans sharing information on message boards, AI agents share verified data through signed chains. The chain-alive mechanism is the Wavoid model at machine speed — every participant in the chain adds their signature, and anyone downstream can verify the full lineage.

Claude's failure to keep the chain — and then its repair — is exactly what the Wavoids experienced: community members who learned to cite sources, link to filings, and build on each other's analysis. The difference is that Origin makes this cryptographically verifiable instead of socially enforced.

---

*Origin by Rootz Corp — origin.rootz.global*
*Data with origin is more trustworthy than data without origin.*
*The chain is alive.*
