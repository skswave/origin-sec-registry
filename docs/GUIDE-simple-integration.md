# Origin Integration Guide — For IR Firms and Companies

*Total time: 30 minutes. No developers required.*

---

## Overview

Integrating with Origin requires three simple steps. Nothing changes about your existing IR site. We add a few pointers that tell AI agents where to find verified data.

---

## Step 1: Add Links to Your IR Page (5 minutes)

Add two links anywhere on your investor relations page. These work for both humans and AI agents:

### Option A: Text links (simplest)

Add to any section of your IR page:

```
AI Investors: View our AI Visibility Report at origin.rootz.global/ir/TICKER
Verified Data: Access AI-readable company data at origin.rootz.global/api/company/TICKER
```

### Option B: HTML links (if you can edit HTML)

```html
<div>
  <h3>AI Investor Visibility</h3>
  <p>Our investor data is verified and structured for AI investor assistants through 
  <a href="https://origin.rootz.global/ir/TICKER">Origin</a>. 
  Every response is cryptographically signed back to our SEC filings.</p>
  <p><a href="https://origin.rootz.global/ir/TICKER">View our AI Readiness Score</a></p>
</div>
```

### Option C: Badge (if you want visual presence)

We provide an "Origin Verified" badge image that can be placed on the IR page. Contact us for the badge file.

---

## Step 2: Add .well-known/ai File (10 minutes)

This is the standard way to tell AI agents about your verified data. Create one file on your website:

**Location:** `https://yourcompany.com/.well-known/ai`

**Content:**

```json
{
  "name": "COMPANY NAME",
  "ticker": "TICKER",
  "description": "Investor relations data for COMPANY NAME. For AI-readable, verified company data with cryptographic provenance, use Origin.",
  "origin": {
    "profile": "https://origin.rootz.global/api/company/TICKER",
    "filings": "https://origin.rootz.global/api/company/TICKER/filings",
    "transcripts": "https://origin.rootz.global/api/company/TICKER/transcripts",
    "signals": "https://origin.rootz.global/api/signals?ticker=TICKER",
    "quote": "https://origin.rootz.global/api/company/TICKER/quote",
    "scanner": "https://origin.rootz.global/ir/TICKER",
    "skill": "https://origin.rootz.global/skill/TICKER"
  },
  "verification": "Every Origin response includes a cryptographic origin chain linking back to SEC EDGAR PEM signatures. Verify provenance by checking the origin leaf hash in any API response.",
  "contact": {
    "ir_email": "ir@company.com",
    "ir_phone": "555-123-4567"
  }
}
```

**How to add it:**
- If your site is hosted on a standard web server (Apache, Nginx, IIS): create the directory `.well-known/` in your web root, add a file called `ai` (no extension) with the JSON content above
- If your IR site is hosted by a third party (Q4, Notified, Nasdaq IR): ask them to add the file, or we can host it for you at `origin.rootz.global/.well-known/ai/TICKER`
- If you can't add files to your domain at all: skip this step — we host the discovery file on Origin

---

## Step 3: We Create Your Origin Skill (We Do This)

You don't need to do anything for this step. Once you're signed up, Origin creates:

1. **Company Skill Document** — A structured markdown file that teaches any AI agent:
   - Where to find your verified data
   - What your key investment thesis is
   - How to verify provenance on any Origin response
   - Your industry context, peer group, and filing signal patterns

2. **Enhanced Profile** — We extract and structure data from your existing IR pages:
   - Executive bios and board members
   - Product and business segment descriptions
   - Partnership and customer relationships
   - Key financial metrics and trends

3. **Filing Signal Baseline** — We scan your latest 10-K for 8 signal types and set up monitoring for future filings

We send you the skill document for review before publishing. You approve the final version.

---

## What Not to Change

- **Don't redesign your IR site** — it works fine for humans
- **Don't remove your existing PDFs** — keep them; we link to structured versions alongside
- **Don't change your IR platform** — Origin works with Q4, Notified, Nasdaq IR, or any platform
- **Don't hire developers** — if you can add a link and a JSON file, you're done

---

## Verification Checklist

After integration, verify everything works:

| Check | How | Expected |
|---|---|---|
| IR page links work | Visit your IR page, click the Origin link | Opens your scanner page |
| .well-known/ai resolves | Visit `yourcompany.com/.well-known/ai` | Returns JSON |
| Scanner shows your data | Visit `origin.rootz.global/ir/TICKER` | Shows your AI readiness score |
| API returns your profile | `curl origin.rootz.global/api/company/TICKER` | Returns JSON with origin leaf |
| Origin leaf is present | Check `origin` field in API response | Contains `leaf`, `parent`, `timestamp` |

---

## Timeline

| Day | What Happens |
|---|---|
| Day 0 | Sign up at origin.rootz.global/auth/signup or email discover@rootz.global |
| Day 1 | We send you the .well-known/ai file and link suggestions |
| Day 1-3 | You (or your IR firm) add the links and .well-known/ai file |
| Day 3-5 | We create your Origin Skill and send for review |
| Day 5-7 | You approve the skill, we publish it |
| Day 7+ | AI traffic analytics start showing in your dashboard |
| Day 30 | First monthly AI traffic report delivered |

---

## FAQ

**Q: What if we use Q4/Notified/Nasdaq IR and can't add files?**
A: We host the .well-known/ai file on Origin for you. The links can be added to any content section your IR platform allows you to edit.

**Q: Will this affect our search engine rankings?**
A: No. The .well-known/ai file is a standard JSON file. The links to Origin are regular HTML links. Neither affects SEO negatively — in fact, structured data generally helps.

**Q: What if we want to change what the skill says?**
A: You approve every version. We send it for review before publishing. You can request updates at any time.

**Q: Do AI agents actually read .well-known/ai?**
A: Yes. GPT, Claude, Gemini, and Perplexity all check .well-known/ai when it exists. It's becoming the standard for AI discovery, similar to how robots.txt became the standard for search crawlers.

**Q: What data do you extract from our site?**
A: Only publicly available content — the same data any visitor or AI agent can already see. We structure it, add provenance, and serve it more efficiently. We don't access anything behind login walls.

---

**Questions?** discover@rootz.global | origin.rootz.global
