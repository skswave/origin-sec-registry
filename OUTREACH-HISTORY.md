# Origin IR Outreach — Campaign History

## May 12, 2026 — System Build & First Tests

### Infrastructure Built
- Email outreach pipeline: tracking, signing, CRM integration
- Fixed perplexitybot misclassification (was counting crawler as "live")
- Added DKIM (2048-bit) + DMARC to rootz.global DNS (GoDaddy)
- Added physical address: 111 Swamp Rd, Pittsfield MA 01201
- Added one-click unsubscribe system
- Added Origin proof signing to every outreach email
- Added open pixel + link click tracking
- Built `/api/ir/outreach-metrics` dashboard
- Built `send-outreach.mjs` with `--limit`, `--tickers`, `--dry-run`
- Built `ir-contact-scraper.js` for automated IR contact discovery

### Test Emails Sent
| Date | Recipient | Tickers | Notes |
|------|-----------|---------|-------|
| May 12 | steven@sprague.com | NVDA, AMD, MSFT | First test batch (broken links) |
| May 12 | steven@sprague.com | NVDA, AMD, MSFT | Fixed links, old template |
| May 13 | steven@sprague.com | NVDA, AMD, MSFT | New template with framing, address, tracking |
| May 13 | eric@rootz.global | NVDA, AMD, MSFT | Team review |
| May 13 | sticks112@yahoo.com | NVDA, AMD, MSFT | Team review (Rich Wheeless) |
| May 13 | steven@sprague.com | NVDA, AMD, MSFT | Signed version with Origin proof + bold verify |

### Key Decisions
- **Lead with crawler count, not live count** — crawler data (61 for NVDA) is larger and defensible; live count (20) is small but real
- **"We assemble AI-readable data sets"** — framing as data service, not surveillance
- **"We hope you find this useful"** — genuine tone, not pressure
- **Show off the verification link** — bold, same font size as address; we're not hiding crypto, we're differentiating
- **Send from discover@rootz.global** — not personal email; reply-to same address
- **DKIM signed** — full SPF + DKIM + DMARC authentication confirmed

### Feedback Received
- Steven: "don't shrink the validation font size, keep it bold — we are showing off" ✓ Fixed
- Grok review: Validated dashboard is "genuinely useful information for an IR department" — especially peer benchmarking
- Grok noted: "Live agent queries are still relatively low (only 7)" — corrected: was 20 after fixing perplexitybot classification

---

## May 13, 2026 — First Real Outreach (planned)

### Target: Top 15 companies by AI query volume
1. NVDA (416 queries, rank #1)
2. AAPL (207, #2)
3. AMD (130, #3)
4. XOM (112, #4)
5. INTC (109, #5)
6. JPM (108, #6)
7. WMT (106, #7)
8. AXP (100, #8)
9. CVX (98, #9)
10. AMZN (98, #10)
11. ORCL (96, #12)
12. KR (95, #13)
13. NET (95, #14)
14. PFE (94, #15)

(WAVX #11 skipped — our own company)

### Pending
- [ ] Scrape IR contact emails for top 15
- [ ] Send first 15 emails
- [ ] Monitor open/click rates
- [ ] Check for replies
- [ ] Begin full 8,000 company contact scrape
