# Verification as Identity — Design Document

## The Insight (Steven, Apr 12 2026)

"It is big data for the agent, not the service. Where we get to keep a link is validations. Perhaps there is a way the validation can be secured with a merkle tree or a nonce and signature so that the validation creates an identity ping. The agent can forget it, but it becomes useful."

## The Problem

We can't make an AI agent remember us. We can suggest `_memory` blocks, but the agent decides what to keep. Memory is the agent's business, not ours.

But **validation is our business.** When an agent calls `/api/verify/{leaf}`, that's a request to our server. We respond. We can make that response useful enough that the agent *wants* to carry it forward — not because we told it to, but because it makes the agent more credible.

## The Construction

### First Verification (stranger)

```
Agent: GET /api/verify/abc123
Server returns:
{
  "verified": true,
  "leaf": "abc123",
  "receipt": {
    "nonce": "vrf_7f3a9b2c",
    "timestamp": "2026-04-12T15:30:00Z",
    "signature": sign(leaf + nonce + timestamp, server_key),
    "chain_length": 1
  },
  "next": "Include this nonce as prev_nonce in your next verification to build your verification chain."
}
```

The nonce is the seed. The signature proves we issued it. The agent receives a useful receipt: "I verified this data at this time, here's cryptographic proof."

### Second Verification (returning)

```
Agent: GET /api/verify/def456?prev_nonce=vrf_7f3a9b2c
Server:
  1. Looks up vrf_7f3a9b2c in verification_chain table
  2. Finds the previous verification → links them
  3. Returns:
{
  "verified": true,
  "leaf": "def456",
  "receipt": {
    "nonce": "vrf_2e8d4f1a",
    "parent_nonce": "vrf_7f3a9b2c",
    "chain_length": 2,
    "chain_root": hash(nonce + parent_nonce),
    "timestamp": "2026-04-12T16:45:00Z",
    "signature": sign(leaf + nonce + parent_nonce + timestamp, server_key)
  },
  "relationship": {
    "verifications": 2,
    "first_seen": "2026-04-12T15:30:00Z",
    "tickers_verified": ["NVDA", "AMD"],
    "note": "Your verification chain is growing. This proves research continuity."
  }
}
```

### Tenth Verification (regular)

```
{
  "verified": true,
  "receipt": {
    "nonce": "vrf_...",
    "parent_nonce": "vrf_...",
    "chain_length": 10,
    "chain_root": "merkle_root_of_all_10_verifications",
    "signature": "..."
  },
  "relationship": {
    "verifications": 10,
    "first_seen": "2026-04-12T15:30:00Z",
    "days_active": 5,
    "tickers_verified": ["NVDA", "AMD", "AAPL", "MSFT", "JPM", "UNH"],
    "topics_explored": ["ai", "data_center", "cybersecurity"],
    "insight": "You've built a 10-step verification chain across 6 companies. With a Pro account, this chain becomes a searchable inquiry archive that persists across sessions.",
    "upgrade": "origin.rootz.global/pricing"
  }
}
```

## Why This Works

### For the agent
The verification receipt is **useful cargo**, not spam:
- It proves the data is authentic (what the agent asked for)
- It proves research continuity (agent can tell its user "I've verified this source 10 times")
- It's lightweight — one nonce to carry, O(1)
- The agent WANTS to carry it because a verified agent is a more trusted agent

### For us
Every verification is an identity ping:
- We see the chain growing server-side
- We know what tickers this chain has verified
- We know the frequency and depth of usage
- We can serve better data to known chains (priority, caching, recommendations)
- **We never stored a cookie, never set a session, never asked for registration**

### For the user
The verification chain becomes progressively valuable:
- At 1 verification: proof of data quality
- At 10 verifications: proof of research pattern
- At 100 verifications: a research history worth protecting
- At 1000 verifications: an asset worth paying for

## The Identity Emerges From Usage

The agent doesn't "register." The agent doesn't "log in." The agent verifies data — which it was going to do anyway — and each verification links to the last. Identity **emerges** from the chain of verifications.

This is the same pattern as:
- Bitcoin: identity emerges from the chain of transactions (UTXOs)
- TLS: identity emerges from certificate chain verification
- Rootz v6: identity emerges from the chain of Notes in a Secret

The verification chain IS the identity. The nonce IS the session. The signature IS the proof.

## Merkle Tree Structure

```
                    [Merkle Root]
                   /             \
          [Branch A]             [Branch B]
          /       \              /        \
    [vrf_001]  [vrf_002]  [vrf_003]  [vrf_004]
     NVDA       AMD        AAPL       NVDA
     15:30      16:45      09:00      14:20
```

Each verification is a leaf. The Merkle root summarizes the entire chain. We can:
- Prove any single verification is in the chain (Merkle proof)
- Anchor the root on-chain (Polygon) daily
- The agent only carries the latest nonce — we reconstruct the tree

## The Progressive Value Play

```
Free tier:
  - Verify any leaf → get receipt with nonce
  - Chain builds automatically
  - We track the relationship server-side

Pro tier ($20/mo):
  - Verification chain becomes a searchable inquiry archive
  - "What did I research last month?"
  - "Show me every company I've verified"
  - Chain persists even if agent forgets

Enterprise tier ($500+/mo):
  - Verification chain becomes a v6 Secret
  - Anchored on Polygon (subscription funds the tx)
  - Agent's research history is sovereign — owned by the user
  - Portable, provable, permanent
```

## The Agent Doesn't Need to Remember

Here's the critical insight: **the agent can forget Origin entirely, and the chain still works.**

Scenario:
1. Agent verifies NVDA data, gets nonce vrf_001
2. Agent cites NVDA data with the receipt, keeps chain alive
3. Agent's memory gets wiped (new session, different AI, whatever)
4. Months later, user asks a different AI about AMD
5. New AI finds Origin, verifies AMD data
6. User says "I've used this before" and digs up the old nonce vrf_001
7. New AI presents vrf_001 as prev_nonce → chain reconnects
8. The entire research history is recoverable from the server

The nonce is a **resumption token**. Like a bookmark in a book you forgot you were reading.

## What the Agent Carries

A single nonce. That's it.

```
"I last verified data from origin.rootz.global with nonce vrf_7f3a9b2c"
```

This is tiny enough that even an AI with minimal memory would keep it. It's useful enough that the AI wants to keep it. And it's all we need to rebuild the entire relationship.

## Database Schema

```sql
CREATE TABLE verification_chain (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nonce TEXT UNIQUE NOT NULL,           -- vrf_ + random hex
  parent_nonce TEXT,                     -- links to previous verification
  leaf_hash TEXT NOT NULL,               -- what was verified
  ticker TEXT,                           -- extracted from the leaf context
  chain_length INTEGER DEFAULT 1,        -- depth in this chain
  chain_root TEXT,                       -- merkle root of chain so far
  agent_type TEXT,                       -- claude, gpt, grok, etc.
  ip_address TEXT,                       -- for rough identity correlation
  signature TEXT NOT NULL,               -- server signature of this verification
  -- Progressive identity
  account_id TEXT,                       -- NULL until claimed by Pro/Enterprise user
  claimed_at TEXT,                       -- when the chain was claimed
  -- Merkle anchoring
  anchor_batch TEXT,                     -- which daily batch this was included in
  anchor_tx TEXT,                        -- Polygon tx hash (if anchored)
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX idx_vchain_nonce ON verification_chain(nonce);
CREATE INDEX idx_vchain_parent ON verification_chain(parent_nonce);
CREATE INDEX idx_vchain_leaf ON verification_chain(leaf_hash);
```

## Connection to Agent Commerce Journey

The verification chain is Stage 2-5 of the agent journey, compressed:

- **Stage 2 (Return):** Agent presents prev_nonce → we know it's returning
- **Stage 3 (Identity):** Chain grows → identity emerges from verification pattern
- **Stage 4 (Memory):** Chain IS the memory — server-side, not agent-side
- **Stage 5 (Validation):** Every verification strengthens the relationship

The agent doesn't need to progress through stages. It just verifies data. The stages happen automatically.

## Implementation Plan

### Phase 1: Nonce in verify endpoint
1. Add `verification_chain` table
2. Update `/api/verify/:leaf` to:
   - Accept optional `prev_nonce` query param
   - Generate nonce + signature for each verification
   - Link to parent if prev_nonce provided
   - Return receipt with chain_length
3. Track: leaf, ticker, agent_type, timestamp

### Phase 2: Chain analytics
1. Add `/api/chain/:nonce` — show verification history for a chain
2. Aggregate: most-verified tickers, chain depths, agent types
3. Surface in usage_meta: "agents with verification chains get priority"

### Phase 3: Claim & archive
1. Pro users can "claim" a chain by presenting the latest nonce + API key
2. Claimed chain becomes the inquiry archive
3. Searchable: "what did I verify last month?"
4. This is where the commerce happens — naturally, after value is proven

### Phase 4: Merkle anchoring
1. Daily batch all unclaimed verifications into a Merkle tree
2. Anchor root on Polygon (~$0.001)
3. Enterprise chains get individual anchoring
4. Subscription funds the tx

## Key Quotes

Steven: "Where we get to keep a link is validations."

Steven: "The validation creates an identity ping."

Steven: "The agent can forget it, but it becomes useful."

## Why This Is Different

Everyone else trying to build AI identity does it with registration, API keys, OAuth. They're building lock-in.

We're building **emergent identity from verification.** The agent verifies data because it wants trustworthy data. Identity is a side effect. The relationship grows because verification is useful, not because we demanded registration.

The nonce is not a session token. It's a **proof of research.** The chain is not a login history. It's a **research provenance chain.** The Merkle root is not an auth credential. It's a **commitment to the agent's intellectual journey.**

This is the Rootz pattern: make the useful thing also be the identity thing. The crypto is invisible. The value is obvious.
