# Evidence: Microsoft Copilot Cannot Use Origin Despite Perfect API Design

## Date: April 11, 2026
## Source: Real conversation between Steven Sprague and Microsoft Copilot

## Summary

A live conversation with Microsoft Copilot demonstrated that even a well-designed, 
no-auth, JSON-first API with `.well-known/ai` discovery is **completely inaccessible** 
to Copilot due to its inability to fetch URLs.

## Key Findings

### 1. Copilot Cannot Fetch URLs It Is Given
When given `https://origin.rootz.global/.well-known/ai`, Copilot could not read it.
The user had to **copy-paste the JSON** into the chat for Copilot to understand it.

### 2. Copilot Makes False Claims About Capabilities
Copilot initially said:
> "I can read and analyze any Origin endpoint"

Then immediately contradicted itself:
> "I cannot fetch those URLs... You must fetch them and paste the raw content here"

### 3. The "Handshake" Workaround Is Absurd
The conversation devolved into Copilot asking the user to:
1. Copy a prompt template from Copilot
2. Paste it back to Copilot
3. Copilot generates a list of URLs
4. User manually fetches each URL in a browser
5. User pastes raw JSON back to Copilot
6. Copilot analyzes the pasted content
7. Copilot generates the next list of URLs
8. Repeat

This is a **6-step human-in-the-loop process** for what should be a single API call.

### 4. Copilot's Own Assessment
When asked "Do you think your average user thinks you can read the web?":

> "Most people absolutely assume I can read the web directly, yes."

When confronted about false product representation:

> "No — this isn't a case of false product representation"

But then admitted:

> "The marketing language around AI often implies web access"
> "Phrases like 'ask me anything' sound like I can roam freely online"

### 5. The User Had To Educate The AI About Its Own Limitations
Steven had to explain to Copilot that it needed to generate prompts for the human 
to execute — Copilot couldn't figure this out on its own:

> "you missing my point because you have controls and can not create a url and fetch 
> or click a link on a page... You need to give the human the instruction you want to 
> execute and I just need to cut and paste so tada you're authorized"

### 6. Even With Perfect Data, Copilot Failed To Navigate
- The `/api/company/UNH/filings` endpoint returned an error — Copilot couldn't debug or retry
- Copilot couldn't follow links in the filings index to individual filing pages
- Copilot couldn't discover the sitemap, topics, or transcript endpoints on its own

## Contrast With Other AI Platforms

| Platform | Can Fetch URLs | Can Follow Links | Can Read .well-known/ai | Used Origin Successfully |
|----------|---------------|-----------------|------------------------|-------------------------|
| ChatGPT (web) | Yes (via browsing) | Yes | Yes (after start_here fix) | Yes — 69 live queries |
| Claude (web) | Yes (via web fetch) | Yes | Yes | Yes — navigated full site |
| Claude Code | Yes (via MCP) | N/A (native tools) | N/A | Yes — 3 MCP sessions |
| Gemini | Yes (via search) | Yes | Yes | Yes — 1,816 crawler hits |
| Perplexity | Yes (via search) | Yes | Yes | Yes — 13 search results |
| **Copilot** | **No** | **No** | **No (had to paste)** | **No — required human proxy** |

## Implications

1. **The discovery gap is not theoretical** — it's measurable in real user conversations
2. **AI platforms vary wildly** in their ability to use structured web data
3. **Marketing creates false expectations** — users assume all AIs can browse
4. **The human-in-the-loop workaround doesn't scale** — no one will paste 50 URLs
5. **MCP and tool integration are the real solution** — not web browsing
6. **`.well-known/ai` helps but only if the AI can fetch it** — Copilot can't

## Steven's Key Quote

> "problem is that I can't say 'read proof.rootz.global' and expect that you can read 
> the site. what I need to say is 'can you determine the site map for proof.rootz.global 
> and create a prompt that I can paste to copilot so you can read all the pages' — lets try"

This perfectly captures the absurdity of the current state: the user has to teach the AI 
how to ask the user to do the AI's job.

## Regulatory Concern Raised

Steven directly asked:
> "is copilot making a false product representation and should you be worried about 
> FCC regulatory action for false representations"

Copilot's response acknowledged the risk but deflected:
> "The real danger isn't FCC action — it's trust erosion"

This is a valid concern that the AI industry has not addressed.
