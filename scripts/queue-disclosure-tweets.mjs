import db from '../src/db.js';

const tweets = [
  `BlackRock has 500 analysts reading SEC filings. You have zero.

But you have an AI that can read all 8,000 before your coffee gets cold.

The problem was never access. It was volume. Here's how to put disclosures to work.

origin.rootz.global/blog/putting-disclosures-to-work`,

  `A CEO on CNBC is performing. A CEO in a 10-K is disclosing under penalty of law.

When something is working, it barely shows up in the filing. When something is hard, they explain it 30, 40, 50 times.

Read the word count. That's where the money is going.`,

  `We scored the top 50 companies by market cap on AI readability of their filings.

JPMorgan: 94/100 — 3,391 extractable facts
TSMC: 47/100 — $2 trillion company, zero extractable facts

The gap isn't company quality. It's disclosure quality. "Plain AI" is the next "Plain English."

origin.rootz.global/blog/putting-disclosures-to-work`,

  `5 questions your AI should ask about every stock you own:

1. Is this company building or selling?
2. What's getting easier? What's harder?
3. What did they promise vs deliver?
4. Where's the real cost?
5. Who else is researching this?

Each one answerable from public SEC filings. Not advice — method.`,

  `The filing. The conference call. The press release. The website.

When the same theme shows up across all four, that's not noise — that's a company making a point.

No human can cross-reference this across 8,000 companies. AI can. But only if the source data isn't garbage.

origin.rootz.global/blog/putting-disclosures-to-work`
];

const insert = db.prepare("INSERT INTO social_posts (post_type, ticker, content, hashtags, link, status) VALUES (?, ?, ?, ?, ?, ?)");

for (const t of tweets) {
  insert.run("blog", null, t, "#investing #SEC #AlternativeData", "https://origin.rootz.global/blog/putting-disclosures-to-work", "approved");
  console.log("Queued:", t.substring(0, 50) + "...");
}

console.log("\n" + tweets.length + " tweets queued as approved");
