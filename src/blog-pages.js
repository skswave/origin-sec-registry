/**
 * blog-pages.js — Blog routes for origin.rootz.global
 * Serves long-form articles with Origin branding.
 * Each article is a function returning HTML — no CMS, no dependencies.
 */
import db from './db.js';

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const BLOG_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Georgia, 'Times New Roman', serif; max-width: 780px; margin: 0 auto; padding: 40px 20px; color: #1a1a1a; line-height: 1.85; background: #fff; }
  h1 { font-family: system-ui, -apple-system, sans-serif; font-size: 2.4em; line-height: 1.15; letter-spacing: -1px; margin-bottom: 8px; }
  h2 { font-family: system-ui, -apple-system, sans-serif; font-size: 1.4em; margin-top: 45px; margin-bottom: 12px; border-bottom: 2px solid #e8e8e8; padding-bottom: 6px; }
  h3 { font-family: system-ui, -apple-system, sans-serif; font-size: 1.1em; margin-top: 30px; margin-bottom: 8px; }
  .byline { font-family: system-ui, sans-serif; color: #666; font-size: 0.95em; margin-bottom: 30px; }
  .byline a { color: #0066cc; text-decoration: none; }
  a { color: #0066cc; text-decoration: none; }
  a:hover { text-decoration: underline; }
  p { margin-bottom: 18px; }
  blockquote { border-left: 4px solid #0066cc; margin: 20px 0; padding: 12px 20px; background: #f4f7fa; font-style: italic; color: #333; }
  blockquote p { margin-bottom: 0; }
  strong { font-weight: 700; }
  ul, ol { margin: 12px 0 18px 24px; }
  li { margin: 6px 0; }
  hr { border: none; border-top: 1px solid #ddd; margin: 35px 0; }
  table { width: 100%; border-collapse: collapse; margin: 20px 0; font-family: system-ui, sans-serif; font-size: 0.88em; }
  th { background: #f4f7fa; text-align: left; padding: 10px 12px; border-bottom: 2px solid #ddd; font-size: 0.82em; text-transform: uppercase; letter-spacing: 0.3px; }
  td { padding: 10px 12px; border-bottom: 1px solid #eee; vertical-align: top; }
  tr:hover { background: #fafafa; }
  code { background: #f0f0f0; padding: 2px 6px; border-radius: 3px; font-size: 0.9em; font-family: 'SF Mono', Consolas, monospace; }
  .disclaimer { background: #fffbea; border: 1px solid #e8d44d; border-radius: 6px; padding: 14px 18px; font-family: system-ui, sans-serif; font-size: 0.82em; color: #665500; margin: 24px 0; line-height: 1.5; }
  .disclaimer strong { color: #554400; }
  .signal-box { background: #f4f7fa; border: 1px solid #ddd; border-radius: 8px; padding: 20px 24px; margin: 24px 0; font-family: system-ui, sans-serif; }
  .signal-box h3 { margin-top: 0; color: #0066cc; }
  .signal-box ul { margin-left: 18px; }
  .signal-box li { font-size: 0.9em; margin: 4px 0; }
  .verdict { font-family: system-ui, sans-serif; font-weight: 700; }
  .verdict-delivering { color: #1a7f37; }
  .verdict-gap { color: #cf222e; }
  .verdict-plausible { color: #9a6700; }
  .verdict-unverifiable { color: #666; }
  .cta-box { background: #0066cc; color: #fff; border-radius: 8px; padding: 24px; margin: 30px 0; text-align: center; font-family: system-ui, sans-serif; }
  .cta-box a { color: #fff; font-weight: 700; text-decoration: underline; }
  .cta-box p { color: rgba(255,255,255,0.85); margin-bottom: 8px; }
  nav { font-family: system-ui, sans-serif; border-bottom: 1px solid #ddd; padding: 12px 0; margin-bottom: 30px; font-size: 0.9em; }
  nav a { margin-right: 16px; color: #666; }
  nav a:hover { color: #0066cc; }
  footer { margin-top: 50px; padding-top: 20px; border-top: 1px solid #ddd; font-family: system-ui, sans-serif; font-size: 0.82em; color: #888; }
  .stat-row { display: flex; gap: 24px; margin: 20px 0; flex-wrap: wrap; font-family: system-ui, sans-serif; }
  .stat { text-align: center; flex: 1; min-width: 100px; }
  .stat .num { font-size: 1.6em; font-weight: 700; color: #0066cc; }
  .stat .label { font-size: 0.75em; color: #888; text-transform: uppercase; }
  @media (max-width: 600px) {
    h1 { font-size: 1.8em; }
    body { padding: 20px 16px; }
    table { font-size: 0.78em; }
    .stat-row { flex-direction: column; gap: 12px; }
  }
`;

export default function mountBlogPages(app, logAccess) {

  // ============================================================
  // /blog — Index
  // ============================================================
  app.get('/blog', (req, res) => {
    logAccess(req, null, 0, 200);

    // Get portfolio stats for Signal Index card
    let portfolioReturn = null;
    try {
      const capital = parseFloat(db.prepare("SELECT value FROM portfolio_config WHERE key = 'initial_capital'").get()?.value || '100000');
      const positions = db.prepare("SELECT * FROM portfolio_positions WHERE status = 'open'").all();
      let totalVal = capital;
      let entryCost = 0;
      positions.forEach(p => { entryCost += p.shares * p.entry_price; });
      totalVal = capital - entryCost;
      positions.forEach(p => {
        const q = db.prepare("SELECT close FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1").get(p.ticker);
        totalVal += p.shares * (q?.close || p.entry_price);
      });
      portfolioReturn = ((totalVal - capital) / capital * 100).toFixed(1);
    } catch {}

    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Blog — Origin by Rootz</title>
  <meta name="description" content="Analysis, research, and commentary from Origin — the SEC data registry that proves where data came from.">
  <style>${BLOG_CSS}
    .article-card { border: 1px solid #ddd; border-radius: 8px; padding: 24px; margin: 16px 0; transition: border-color 0.2s; }
    .article-card:hover { border-color: #0066cc; }
    .article-card h3 { margin-top: 0; }
    .article-card .meta { font-size: 0.82em; color: #888; margin-bottom: 8px; }
  </style>
</head>
<body>
  <nav>
    <a href="/">Origin</a>
    <a href="/about">About</a>
    <a href="/coverage">Analyst</a>
    <a href="/portfolio">Signal Index</a>
    <a href="/blog" style="color:#0066cc;font-weight:600">Blog</a>
  </nav>

  <h1>Origin Blog</h1>
  <p style="color:#666;margin-bottom:30px">Analysis, research, and commentary. Every claim verifiable against public SEC filings.</p>

  <a href="/blog/google-ai-mode" style="text-decoration:none;color:inherit">
    <div class="article-card">
      <h3>Google's "AI Mode" Needs a Warning Label</h3>
      <div class="meta">Steven Sprague, CEO &mdash; May 2026</div>
      <p>Google shipped AI Mode to billions of users. It told me my own live website "does not exist." I ran the same test on a properly connected AI. The results: 0 API calls vs 11, 0 transcripts vs 56, 0 verified facts vs 1,042. Then I applied the same methodology to Google's own earnings claims.</p>
    </div>
  </a>

  <a href="/blog/putting-disclosures-to-work" style="text-decoration:none;color:inherit">
    <div class="article-card">
      <h3>Putting Disclosures to Work &mdash; Every Investor Now Has a World-Class Analyst</h3>
      <div class="meta">Steven Sprague, CEO &mdash; May 2026</div>
      <p>BlackRock has 500 analysts reading SEC filings. You have zero. But you have an AI that can read all 8,000 of them before your coffee gets cold. The problem was never access &mdash; it was volume. Here's how to put disclosures to work: the 5 questions, the AI readability gap, and why "Plain AI" is the next SEC standard.</p>
    </div>
  </a>

  <a href="/blog/spacex-s1-analysis" style="text-decoration:none;color:inherit">
    <div class="article-card">
      <h3>SpaceX SPCX S-1: What the Filing Actually Says</h3>
      <div class="meta">Steven Sprague, CEO &mdash; May 2026</div>
      <p>SpaceX filed an 11.3 MB S-1 for a $75B IPO at a $1.75T valuation. Starlink is genuinely profitable at $4.4B operating income. The AI segment burned $6.4B on $3.2B in revenue. ARPU is down 23% year-over-year. Musk controls 85.1% of votes. And spacex.com scores 0% on AI readability. We ran the filing through Origin's signal methodology so you don't have to read 47 pages of risk factors.</p>
    </div>
  </a>

  <a href="/portfolio" style="text-decoration:none;color:inherit">
    <div class="article-card">
      <h3>Origin Signal Index &mdash; ${portfolioReturn ? '+' + portfolioReturn + '%' : 'Live'}</h3>
      <div class="meta">Model Portfolio &mdash; Updated daily</div>
      <p>Systematic stock selection using SEC filing signals, AI query volume, and earnings transcript data. 20 positions, long-only, no leverage. Every holding traces back to verifiable filing data. This is a research demonstration, not investment advice.</p>
    </div>
  </a>

  <footer>
    <strong>Origin</strong> by <a href="https://rootz.global">Rootz Corp</a><br>
    Data with origin is more trustworthy than data without origin.
  </footer>
</body>
</html>`);
  });

  // ============================================================
  // /blog/putting-disclosures-to-work — Disclosure analysis how-to
  // ============================================================
  app.get('/blog/putting-disclosures-to-work', (req, res) => {
    logAccess(req, null, 0, 200);

    let queryCount = 0, companyCount = 0;
    try {
      queryCount = db.prepare('SELECT COUNT(*) as n FROM agent_access_log').get().n;
      companyCount = db.prepare('SELECT COUNT(*) as n FROM companies').get().n;
    } catch {}

    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Putting Disclosures to Work &mdash; Every Investor Now Has a World-Class Analyst</title>
  <meta name="description" content="BlackRock has 500 analysts. You have an AI that can read 8,000 SEC filings before your coffee gets cold. Here's how to put disclosures to work.">
  <meta property="og:type" content="article">
  <meta property="og:url" content="https://origin.rootz.global/blog/putting-disclosures-to-work">
  <meta property="og:title" content="Putting Disclosures to Work &mdash; Every Investor Now Has a World-Class Analyst">
  <meta property="og:description" content="The 5 questions your AI should ask about every stock. The AI readability gap. Why &quot;Plain AI&quot; is the next SEC standard.">
  <meta property="og:site_name" content="Origin by Rootz">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:site" content="@RootzOrigin">
  <meta name="twitter:title" content="Every Investor Now Has a World-Class Analyst">
  <meta name="twitter:description" content="BlackRock has 500 analysts reading SEC filings. You have zero. But you have an AI that can read all 8,000 before your coffee gets cold.">
  <link rel="canonical" href="https://origin.rootz.global/blog/putting-disclosures-to-work">
  <style>${BLOG_CSS}</style>
</head>
<body>
  <nav>
    <a href="/">Origin</a>
    <a href="/about">About</a>
    <a href="/coverage">Analyst</a>
    <a href="/portfolio">Signal Index</a>
    <a href="/blog">Blog</a>
  </nav>

  <h1>Putting Disclosures to Work</h1>
  <div class="byline">Steven Sprague, CEO &mdash; <a href="https://rootz.global">Rootz</a> &middot; May 2026</div>

  <p style="font-size:1.15em;color:#333;margin-bottom:30px"><strong>Every investor now has a world-class analyst.</strong></p>

  <p>BlackRock has 500 analysts reading SEC filings. You have zero. But you have something BlackRock didn&rsquo;t have five years ago: an AI that can read all ${companyCount.toLocaleString()} of them before your coffee gets cold.</p>

  <p>The problem was never access. SEC filings have been free on EDGAR since 1996. The problem was volume. A single 10-K is 80&ndash;200 pages of dense disclosure. Multiply that by ${companyCount.toLocaleString()} public companies, four filings per year, plus 8-Ks, proxy statements, and shelf registrations &mdash; and you&rsquo;re looking at roughly 1.2 million documents that contain the most honest data any company will ever produce.</p>

  <p>Nobody reads them. Not retail investors. Not most institutional investors. Not even most analysts &mdash; they read summaries written by other analysts.</p>

  <p>AI changes that. Not in theory. Right now. Today you can hand an AI the full text of every disclosure a company has ever filed and ask it the questions that matter. Not &ldquo;what&rsquo;s the stock price&rdquo; &mdash; the questions about what a company is actually trying to do, where they&rsquo;re spending money, and whether it&rsquo;s working.</p>

  <h2>What Filings Actually Tell You</h2>

  <p>A CEO on CNBC is performing. A CEO in a 10-K is disclosing under penalty of law.</p>

  <p>This isn&rsquo;t about catching anyone lying. Companies file honest disclosures &mdash; they have to. The value is in reading what they&rsquo;re <em>working on</em>, where they&rsquo;re <em>struggling</em>, and what&rsquo;s <em>easy</em> for them. The filing is a company talking to itself about what&rsquo;s hard. That&rsquo;s the most diagnostic data you&rsquo;ll ever get.</p>

  <p><strong>When something is working, it barely shows up.</strong> Revenue from a mature product line gets one sentence. &ldquo;Services revenue increased 12% driven by continued customer adoption.&rdquo; Done. Easy. Moving on.</p>

  <p><strong>When something is hard, they explain it. Over and over.</strong> A company investing in a platform shift will mention it 30, 40, 50 times across the filing &mdash; in the risk factors, in the MD&amp;A, in the forward-looking statements, in the notes to financial statements. Not because they&rsquo;re hiding it. Because it&rsquo;s expensive, uncertain, and the lawyers want every angle disclosed.</p>

  <p><strong>When something didn&rsquo;t work, the language changes.</strong> &ldquo;Strategic investment in&hellip;&rdquo; becomes &ldquo;restructuring charges related to&hellip;&rdquo; The word <em>pivot</em> doesn&rsquo;t appear in SEC filings. But &ldquo;cost reduction program&rdquo; does, and it means the same thing.</p>

  <p>This trajectory &mdash; from investment language to operating language to restructuring language &mdash; is one layer. But the real picture forms when you read <em>across</em> sources. If the same theme appears in the 10-K filing, shows up in the conference call Q&amp;A, gets quoted in a press release, and is featured on the company website &mdash; that&rsquo;s not noise. That&rsquo;s a company making a point. They&rsquo;re telling you where they&rsquo;re going.</p>

  <p>Each source adds context the others don&rsquo;t. The filing has the legal commitments. The conference call has the management tone and analyst pushback. The press release has the marketing spin. The website has the positioning. Read them separately and you get fragments. Read them together and you get a full picture of what a company is actually trying to do.</p>

  <p>No human can do this across ${companyCount.toLocaleString()} companies. <a href="https://origin.rootz.global">Origin</a> makes it possible &mdash; filings, transcripts, signals, and quotes all indexed, cross-referenced, and verifiable from a single query.</p>

  <h2>The 5 Questions That Matter</h2>

  <p>Forget &ldquo;what&rsquo;s the price target.&rdquo; Here are the questions that AI can answer from filings &mdash; questions that were previously only answerable by a team of analysts spending weeks:</p>

  <h3>1. Is this company building or selling?</h3>

  <p>Business development and sales are different activities with different cost structures, and investors confuse them constantly.</p>

  <ul>
    <li><strong>Biz dev language:</strong> &ldquo;strategic partnerships,&rdquo; &ldquo;market expansion,&rdquo; &ldquo;platform investments,&rdquo; &ldquo;total addressable market.&rdquo; This means they&rsquo;re spending money on uncertain outcomes. Returns are future.</li>
    <li><strong>Sales language:</strong> &ldquo;recurring revenue,&rdquo; &ldquo;customer retention,&rdquo; &ldquo;net revenue retention rate,&rdquo; &ldquo;cross-sell.&rdquo; This means they found product-market fit. Margins should improve.</li>
    <li><strong>Both at once:</strong> They&rsquo;re confusing biz dev with sales. That&rsquo;s expensive. Watch the margins.</li>
  </ul>

  <h3>2. What&rsquo;s getting easier? What&rsquo;s getting harder?</h3>

  <table>
    <tr><th>Signal</th><th>What it means</th><th>What to watch</th></tr>
    <tr><td>ai_adoption increasing</td><td>Investing in AI infrastructure</td><td>Is it driving revenue or just cost?</td></tr>
    <tr><td>capex_increase + growth_inflection</td><td>Spending is translating to results</td><td>Good sign &mdash; investment is working</td></tr>
    <tr><td>restructuring appearing</td><td>Something didn&rsquo;t work, they&rsquo;re cutting</td><td>Could be healthy pivot or distress</td></tr>
    <tr><td>margin_pressure + cost_reduction</td><td>Margins squeezed, they&rsquo;re responding</td><td>How deep are the cuts?</td></tr>
    <tr><td>platform_shift sustained</td><td>Long-term bet, still early</td><td>How many quarters has this persisted?</td></tr>
  </table>

  <p>We found this pattern in Intel&rsquo;s filings. The restructuring signal was loud &mdash; 23 mentions. But simultaneously, ai_adoption was at 41 mentions and capex_increase at 12. The filing was saying: &ldquo;We&rsquo;re cutting what doesn&rsquo;t work while doubling down on what might.&rdquo; That combination preceded a 184% stock move.</p>

  <h3>3. What did they promise vs. what happened?</h3>

  <p>We tested this with <a href="/coverage/AMAT">Applied Materials</a>: 56 earnings transcripts, 1,042 extracted facts, 6 specific management claims scored against actual results:</p>

  <ul>
    <li><strong>GAA revenue target $2.5B</strong> &rarr; <span class="verdict verdict-delivering">On track</span> (0.88 confidence)</li>
    <li><strong>Advanced packaging growing 30%+</strong> &rarr; <span class="verdict verdict-delivering">Delivering</span> (0.91 confidence)</li>
    <li><strong>Margin expansion to 28.5-29.5%</strong> &rarr; <span class="verdict verdict-delivering">Met at 29.3%</span> (0.95 confidence)</li>
  </ul>

  <p>The methodology is simple: extract what they said they&rsquo;d do, wait, then check if the numbers show they did it. A human team would take weeks per company. AI does it in 60 seconds.</p>

  <h3>4. Where&rsquo;s the real cost in this company?</h3>

  <p>Count the words spent on each business segment. The segment with the most explanation, the most risk factors, the most forward-looking caveats &mdash; that&rsquo;s where the money is going and the outcome is uncertain. The segment that gets three sentences? That&rsquo;s the cash cow.</p>

  <h3>5. Who&rsquo;s asking &mdash; and what are they asking?</h3>

  <p>Origin tracks ${(queryCount / 1000).toFixed(0)}K+ AI agent queries across ${companyCount.toLocaleString()} companies. When GPT, Claude, Gemini, and Perplexity all suddenly start researching the same company, that&rsquo;s a relevance signal. Something happened that made the AI agents&rsquo; human users all curious at once.</p>

  <h2>The AI Readability Gap</h2>

  <p>We scored the top 50 companies by market cap on how well AI can actually extract useful information from their filings:</p>

  <div class="signal-box">
    <h3>Best &mdash; Companies writing &ldquo;Plain AI&rdquo; (90+/100)</h3>
    <ul>
      <li><strong><a href="/coverage/JPM">JPMorgan Chase</a></strong> &mdash; 3,391 extractable facts, 24 signal types</li>
      <li><strong><a href="/coverage/AMD">AMD</a></strong> &mdash; 1,371 facts, 27 signal types. Every strategic claim is specific and measurable.</li>
      <li><strong><a href="/coverage/CSCO">Cisco</a></strong> &mdash; 658 facts, 25 signal types. Exemplary disclosure structure.</li>
      <li><strong><a href="/coverage/NVDA">NVIDIA</a></strong> &mdash; 509 facts, 21 signal types, 460 AI queries. The most-researched company writes clearly.</li>
    </ul>
  </div>

  <div class="signal-box">
    <h3>Worst &mdash; $250B+ companies invisible to AI (&lt;50/100)</h3>
    <ul>
      <li><strong>TSMC</strong> &mdash; $2 trillion market cap, 0 extractable facts. Foreign filing format.</li>
      <li><strong>Alibaba</strong> &mdash; $320B, 4 signal types, 0 facts. The language is impenetrable.</li>
      <li><strong>Shell, HSBC, AstraZeneca, Novartis</strong> &mdash; European multinationals filing in formats AI struggles with.</li>
      <li><strong>Toyota, Royal Bank of Canada</strong> &mdash; Major companies producing filings that generate almost no structured intelligence.</li>
    </ul>
    <p style="font-size:0.88em;color:#666;margin-top:8px"><strong>The gap is not about company quality.</strong> TSMC is one of the most important companies on earth. Their filing just doesn&rsquo;t speak machine.</p>
  </div>

  <h2>Plain English &rarr; Plain AI</h2>

  <p>In 1998, the SEC adopted the Plain English Rule (Rule 421). Companies were required to write prospectuses in clear, understandable language. The reasoning: if investors can&rsquo;t understand the disclosure, it&rsquo;s not really disclosure.</p>

  <p>The same logic applies now, except the readers have changed.</p>

  <p>The SEC&rsquo;s current XBRL/iXBRL mandate requires companies to tag financial data in XML. That was forward-thinking in 2009. In 2026, it&rsquo;s a database format being consumed by reasoning engines. AI doesn&rsquo;t want your revenue in an XML tag. It wants your strategy in a sentence it can cross-reference against last quarter&rsquo;s strategy.</p>

  <p>What &ldquo;Plain AI&rdquo; looks like:</p>
  <ul>
    <li><strong>Specific claims with numbers:</strong> &ldquo;We expect services revenue to grow 15-18% in FY2027&rdquo; &mdash; not &ldquo;We anticipate continued growth in our services business&rdquo;</li>
    <li><strong>Consistent terminology:</strong> If you call it &ldquo;recurring revenue&rdquo; in Q1, don&rsquo;t call it &ldquo;subscription revenue&rdquo; in Q2</li>
    <li><strong>Structured risk factors:</strong> One risk per paragraph, with the actual business impact stated</li>
    <li><strong>Forward guidance that can be verified:</strong> State what you&rsquo;ll do, then next quarter, state whether you did it</li>
    <li><strong>Machine-discoverable metadata:</strong> A <code>.well-known/ai</code> file on your IR site telling AI agents what data is available</li>
  </ul>

  <p>The companies scoring 90+ aren&rsquo;t doing this intentionally. They&rsquo;re just writing good disclosures &mdash; specific, measurable, structured. The AI happens to love it because good writing for humans is also good writing for machines.</p>

  <h2>What This Means for Investors</h2>

  <p>You don&rsquo;t need 500 analysts. You need one AI with access to verified source data.</p>

  <p><strong>Step 1: Pick your stocks.</strong> Use whatever process you already use. Gut feel, screeners, your brother-in-law&rsquo;s tip. We&rsquo;re not telling you what to buy.</p>

  <p><strong>Step 2: Verify your thesis.</strong> Before you commit, ask your AI these questions about the disclosure:</p>
  <ul>
    <li>What is this company investing in? (Check filing signals)</li>
    <li>Is it working? (Compare guidance to results across quarters)</li>
    <li>What&rsquo;s expensive for them? (Read the word count per segment)</li>
    <li>What did they promise last quarter? (Extract forward guidance)</li>
    <li>Did they deliver? (Cross-reference against this quarter&rsquo;s numbers)</li>
  </ul>

  <p><strong>Step 3: Monitor the trajectory.</strong> Signals change. Biz dev language turning into sales language is good. Investment language turning into restructuring language means the bet didn&rsquo;t work. Either way, the filing tells you before the stock price does.</p>

  <p>The source data matters. If your AI is pulling from scraped web pages with no provenance, you&rsquo;re building analysis on sand. If it&rsquo;s pulling from verified SEC filings with cryptographic origin chains, you&rsquo;re building on bedrock.</p>

  <p><strong>The difference between a BlackRock analyst and a retail investor used to be access. Now it&rsquo;s just source data quality. Every investor has the analyst. Not every analyst has the receipts.</strong></p>

  <div class="disclaimer">
    <strong>Not investment advice.</strong> Origin reports what companies disclose in public SEC filings.
    We don&rsquo;t tell you what to do with that information &mdash; we make sure the information is accurate,
    verifiable, and accessible to the AI you&rsquo;re already using. Past performance does not indicate future results.
  </div>

  <div class="cta-box">
    <p>Origin indexes ${companyCount.toLocaleString()} companies. Every filing. Every transcript. Every signal verifiable.</p>
    <p><a href="/coverage">Read the analyst coverage</a> &middot; <a href="/portfolio">See the Signal Index</a> &middot; <a href="/about">Learn how it works</a></p>
  </div>

  <hr>

  <p style="font-size:0.9em;color:#666;font-family:system-ui,sans-serif"><em>Steven Sprague is CEO of Rootz and former CEO of Wave Systems Corp. He spent 15 years at the intersection of trusted computing and data integrity at the Trusted Computing Group.</em></p>

  <p style="font-size:0.85em;color:#888;font-family:system-ui,sans-serif"><em>All data extracted from SEC EDGAR filings via <a href="https://origin.rootz.global">origin.rootz.global</a>. Company scores, signal counts, and AI query volumes are live and verifiable. Verify any claim at <a href="/api/signals">/api/signals</a>.</em></p>

  <footer>
    <strong>Origin</strong> by <a href="https://rootz.global">Rootz Corp</a><br>
    Data with origin is more trustworthy than data without origin.<br>
    <a href="/.well-known/ai">AI Discovery</a> &middot; <a href="/coverage">Analyst</a> &middot; <a href="/portfolio">Signal Index</a> &middot; <a href="/blog">Blog</a>
  </footer>
</body>
</html>`);
  });

  // ============================================================
  // /blog/spacex-s1-analysis — SpaceX IPO deep dive
  // ============================================================
  app.get('/blog/spacex-s1-analysis', (req, res) => {
    logAccess(req, null, 0, 200);

    let queryCount = 0, companyCount = 0;
    try {
      queryCount = db.prepare('SELECT COUNT(*) as n FROM agent_access_log').get().n;
      companyCount = db.prepare('SELECT COUNT(*) as n FROM companies').get().n;
    } catch {}

    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>SpaceX SPCX S-1: What the Filing Actually Says &mdash; Origin</title>
  <meta name="description" content="SpaceX S-1 analysis: $18.7B revenue, Starlink profitable at $4.4B operating income, AI segment burning $6.4B, Musk at 85.1% voting control, ARPU down 23%. Origin signal methodology applied.">
  <meta property="og:type" content="article">
  <meta property="og:url" content="https://origin.rootz.global/blog/spacex-s1-analysis">
  <meta property="og:title" content="SpaceX SPCX S-1: What the Filing Actually Says">
  <meta property="og:description" content="Starlink profitable. AI segment burning. ARPU down 23%. Musk controls 85.1% of votes. We read the 11.3MB S-1 so you don&rsquo;t have to.">
  <meta property="og:site_name" content="Origin by Rootz">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@RootzOrigin">
  <meta name="twitter:title" content="SpaceX SPCX S-1: What the Filing Actually Says">
  <meta name="twitter:description" content="$1.75T valuation. $6.4B AI loss. 23% ARPU decline. 85.1% Musk votes. And spacex.com scores 0% on AI readability.">
  <link rel="canonical" href="https://origin.rootz.global/blog/spacex-s1-analysis">
  <style>${BLOG_CSS}</style>
</head>
<body>
  <nav>
    <a href="/">Origin</a>
    <a href="/about">About</a>
    <a href="/coverage">Analyst</a>
    <a href="/portfolio">Signal Index</a>
    <a href="/blog">Blog</a>
  </nav>

  <h1>SpaceX SPCX S-1: What the Filing Actually Says</h1>
  <div class="byline">Steven Sprague, CEO &mdash; <a href="https://rootz.global">Rootz</a> &middot; May 2026 &middot; <a href="https://www.sec.gov/Archives/edgar/data/1181412/000162828026036936/spaceexplorationtechnologi.htm">Source: SEC EDGAR</a></div>

  <p style="font-size:1.15em;color:#333;margin-bottom:30px"><strong>SpaceX filed an 11.3 MB S-1 for a $75 billion IPO at a $1.75 trillion target valuation. We ran it through Origin&rsquo;s signal methodology.</strong></p>

  <p>On May 20, 2026, Space Exploration Technologies Corp (Nasdaq: SPCX) published its S-1 on SEC EDGAR. The document is 11.3 megabytes of HTML. The company claims SIC code 7370 &mdash; Computer Services &mdash; not aerospace. That classification is deliberate: software companies trade at revenue multiples two to three times what launch companies get. At $1.75 trillion, SpaceX is pricing itself between Tesla ($900B) and Apple ($3.8T).</p>

  <p>The filing runs 47 pages of risk factors. We extracted the signals that matter using the same methodology we apply to every company in Origin: read what they say, score it against what the numbers show, flag the gaps.</p>

  <div class="disclaimer">
    <strong>Not investment advice.</strong> Origin reports what companies disclose in public SEC filings. We score signals &mdash; we do not recommend buying, selling, or holding any security. Verify every figure at the source: <a href="https://www.sec.gov/Archives/edgar/data/1181412/000162828026036936/spaceexplorationtechnologi.htm">SEC EDGAR S-1</a>.
  </div>

  <h2>The Headline Numbers</h2>

  <div class="stat-row">
    <div class="stat"><div class="num">$18.7B</div><div class="label">2025 Revenue</div></div>
    <div class="stat"><div class="num">+33%</div><div class="label">YoY Growth</div></div>
    <div class="stat"><div class="num">$1.75T</div><div class="label">Target Valuation</div></div>
    <div class="stat"><div class="num">$75B</div><div class="label">IPO Raise</div></div>
    <div class="stat"><div class="num">85.1%</div><div class="label">Musk Votes</div></div>
  </div>

  <table>
    <tr><th>Metric</th><th>2024</th><th>2025</th><th>Q1 2026</th></tr>
    <tr><td>Total Revenue</td><td>$14.1B</td><td>$18.7B</td><td>$4.69B</td></tr>
    <tr><td>Net Loss</td><td>&mdash;</td><td>-$4.94B</td><td>-$4.28B</td></tr>
    <tr><td>Total Capex</td><td>&mdash;</td><td>$20.7B</td><td>&mdash;</td></tr>
    <tr><td>Cash on Hand</td><td>&mdash;</td><td>$24.7B</td><td>$15.9B</td></tr>
    <tr><td>Accumulated Deficit</td><td>&mdash;</td><td>&mdash;</td><td>-$41.3B</td></tr>
    <tr><td>Principal Debt</td><td>&mdash;</td><td>&mdash;</td><td>$29.1B</td></tr>
  </table>

  <p>The Q1 2026 number is the one to watch: $4.28 billion net loss in a single quarter while cash fell $8.8 billion (from $24.7B to $15.9B). The $75 billion IPO is not ambition &mdash; it is operational necessity at current AI capex velocity.</p>

  <h2>Three Businesses Inside One Filing</h2>

  <h3>Starlink (Connectivity) &mdash; <span class="verdict verdict-delivering">The Real Business</span></h3>

  <table>
    <tr><th>Metric</th><th>2025</th><th>Q1 2026</th></tr>
    <tr><td>Revenue</td><td>$11.4B (61% of total)</td><td>$3.26B</td></tr>
    <tr><td>Operating Income</td><td>$4.4B</td><td>$1.19B</td></tr>
    <tr><td>Capex</td><td>$4.2B</td><td>&mdash;</td></tr>
    <tr><td>Subscribers</td><td>5M &rarr; 10.3M</td><td>10.3M</td></tr>
    <tr><td>Satellites Deployed</td><td>9,600+</td><td>&mdash;</td></tr>
    <tr><td>Revenue Growth</td><td>+49.8% YoY</td><td>&mdash;</td></tr>
  </table>

  <p>Starlink is genuinely profitable. $4.4 billion operating income on $11.4 billion revenue is a 38.6% operating margin &mdash; better than most cloud businesses. Subscriber count doubled from 5M to 10.3M in 2025. Revenue grew 49.8%.</p>

  <p>But read carefully: monthly ARPU declined sharply.</p>

  <table>
    <tr><th>Period</th><th>ARPU / Month</th><th>Change</th></tr>
    <tr><td>2023</td><td>$99</td><td>&mdash;</td></tr>
    <tr><td>2024</td><td>$91</td><td>-8%</td></tr>
    <tr><td>2025</td><td>$81</td><td>-11%</td></tr>
    <tr><td>Q1 2026</td><td>$66</td><td><strong style="color:#cf222e">-23% YoY</strong></td></tr>
  </table>

  <p>Subscriber growth masks per-unit economics deteriorating. International expansion and consumer pricing in emerging markets explain some of it. But a 23% drop in quarterly ARPU while pricing the business at $1.75T is a gap worth marking. <strong>Signal: margin_pressure.</strong></p>

  <h3>Space (Falcon 9 / Starship) &mdash; <span class="verdict verdict-plausible">Platform Bet</span></h3>

  <table>
    <tr><th>Metric</th><th>2025</th><th>Q1 2026</th></tr>
    <tr><td>Revenue</td><td>$4.1B</td><td>$619M</td></tr>
    <tr><td>Operating Income</td><td>-$657M</td><td>&mdash;</td></tr>
    <tr><td>Capex</td><td>$3.8B</td><td>&mdash;</td></tr>
  </table>

  <p>Falcon 9 is operationally mature. Starship is the platform shift &mdash; and it&rsquo;s expensive. The Space segment runs at a $657M annual operating loss despite $4.1B in revenue, because every Starship development dollar flows through here. The filing cites &ldquo;rapid unscheduled disassembly&rdquo; as an actual risk factor. <strong>Signal: platform_shift, capex_increase.</strong></p>

  <h3>AI Segment (xAI / Compute Rental) &mdash; <span class="verdict verdict-gap">The Gap</span></h3>

  <table>
    <tr><th>Metric</th><th>2025</th><th>Q1 2026</th></tr>
    <tr><td>Revenue</td><td>$3.2B</td><td>$818M</td></tr>
    <tr><td>Operating Loss</td><td><strong style="color:#cf222e">-$6.4B</strong></td><td>&mdash;</td></tr>
    <tr><td>Capex</td><td><strong style="color:#cf222e">$12.7B</strong></td><td>&mdash;</td></tr>
  </table>

  <p>The AI segment generated $3.2B in revenue and lost $6.4 billion doing it. That is a -200% operating margin. The $12.7B in AI capex dwarfs the AI revenue by 4x.</p>

  <p>The mechanism: SpaceX is building COLOSSUS, a massive GPU compute cluster, and renting capacity to partners &mdash; including a $1.25 billion per month contract with Anthropic through May 2029 (~$45 billion total). That Anthropic deal has a 90-day termination clause. SpaceX is also sitting on a $60 billion acquisition option on Anysphere (Cursor), with $10 billion in combined fee exposure if the deal doesn&rsquo;t close.</p>

  <p>The thesis: AI infrastructure capex today produces revenue tomorrow. The risk: $12.7B in capex generating $3.2B in revenue means this segment needs 4x revenue growth to break even on capital spent in a single year. <strong>Signal: ai_adoption, capex_increase &mdash; delivery not yet proven.</strong></p>

  <h2>The Governance Structure</h2>

  <p>SpaceX will list on Nasdaq as a &ldquo;controlled company.&rdquo; That is not marketing language &mdash; it is a specific Nasdaq classification that exempts the company from requiring a majority independent board, and from independent compensation and nominating committees.</p>

  <ul>
    <li><strong>Class A shares:</strong> 1 vote per share (what IPO buyers receive)</li>
    <li><strong>Class B shares:</strong> 10 votes per share (Musk holds 93.6% of Class B)</li>
    <li><strong>Net result:</strong> Musk holds 12.3% economic interest, 85.1% of total voting power</li>
    <li><strong>Underwriters:</strong> BofA, Citigroup, Goldman Sachs, JPMorgan, Morgan Stanley &mdash; all five major banks</li>
  </ul>

  <p>Musk can, without any shareholder approval, elect a majority of the board and determine the outcome of any vote. The S-1 discloses this explicitly and lists Musk&rsquo;s divided attention (Tesla, X, xAI, DOGE, Boring Company) as a material risk factor. His $530 million in personal legal exposure is also flagged.</p>

  <h2>The TAM Claim: $28.5 Trillion</h2>

  <p>The filing claims a $28.5 trillion total addressable market. Breakdown:</p>
  <ul>
    <li><strong>AI enterprise applications:</strong> $22.7T (93% of claimed TAM)</li>
    <li><strong>Global connectivity:</strong> $1.6T</li>
    <li><strong>Space infrastructure:</strong> $370B</li>
  </ul>

  <p>Businesses currently generating operating profit (Starlink) represent under 7% of the claimed TAM. The 93% attributed to AI enterprise is a projection of what the COLOSSUS compute infrastructure might capture. Whether a rocket company becomes a hyperscaler is the investment question the S-1 cannot answer. <strong>Signal: growth_inflection &mdash; aspirational, not yet operational.</strong></p>

  <h2>Origin Signal Score: SPCX</h2>

  <div class="signal-box">
    <h3>Signal Scan &mdash; Applied to the S-1</h3>
    <ul>
      <li><strong>ai_adoption</strong> &mdash; <span class="verdict verdict-delivering">DELIVERING:</span> $12.7B AI capex, COLOSSUS infrastructure, Anthropic partnership, Cursor option. This is real investment, not language.</li>
      <li><strong>growth_inflection</strong> &mdash; <span class="verdict verdict-delivering">DELIVERING (Starlink):</span> 10.3M subscribers, +49.8% revenue, $4.4B operating income. The underlying connectivity business is genuinely inflecting.</li>
      <li><strong>platform_shift</strong> &mdash; <span class="verdict verdict-plausible">PLAUSIBLE:</span> Starship + COLOSSUS = rocket + compute platform. Expensive, unproven at scale, but directionally credible.</li>
      <li><strong>capex_increase</strong> &mdash; <span class="verdict verdict-plausible">MASSIVE ($20.7B in 2025):</span> Real investment in real infrastructure. Whether returns follow is the question.</li>
      <li><strong>margin_pressure</strong> &mdash; <span class="verdict verdict-gap">RED FLAG:</span> ARPU down 23% YoY. AI segment -200% margin. Net loss of $4.28B in a single quarter. Cash down $8.8B in Q1 2026 alone.</li>
    </ul>
  </div>

  <h2>The AI Readability Score: spacex.com &mdash; 0%</h2>

  <p>Here is the irony: SpaceX is filing as a &ldquo;Computer Services&rdquo; company (SIC 7370) and raising at $1.75T partly on the strength of its AI narrative. Their website is completely invisible to AI.</p>

  <p>We ran spacex.com through the same AI readability test we apply to every company in Origin:</p>

  <table>
    <tr><th>AI Readability Check</th><th>spacex.com</th><th>Best-in-class (e.g. AMD)</th></tr>
    <tr><td>Readable text for bots</td><td><strong style="color:#cf222e">One word: "SpaceX"</strong></td><td>Full product pages, data sheets</td></tr>
    <tr><td>robots.txt</td><td><strong style="color:#cf222e">404 (not found)</strong></td><td>Properly configured</td></tr>
    <tr><td>.well-known/ai</td><td><strong style="color:#cf222e">None</strong></td><td>Present, structured</td></tr>
    <tr><td>llms.txt</td><td><strong style="color:#cf222e">None</strong></td><td>Present</td></tr>
    <tr><td>JSON-LD / Schema.org</td><td><strong style="color:#cf222e">None</strong></td><td>Present</td></tr>
    <tr><td>Site rendering</td><td><strong style="color:#cf222e">JavaScript-only shell</strong></td><td>Server-rendered HTML</td></tr>
    <tr><td>AI readability score</td><td><strong style="color:#cf222e">0 / 100</strong></td><td>90+ / 100</td></tr>
  </table>

  <p>When an AI agent visits spacex.com, it finds a stylesheet and a font. The CSS defines the brand colors. The actual content &mdash; missions, Starlink, pricing, launch manifests, anything an investor or customer might want &mdash; is loaded by JavaScript that most AI crawlers never execute.</p>

  <p>The S-1 itself (the 11.3 MB HTML document on SEC EDGAR) returned a 403 Forbidden when we attempted to fetch it via our standard HTTP client. We had to use web search to extract the financial data for this article.</p>

  <p><strong>A company filing as a Computer Services company, raising $75 billion on an AI infrastructure story, has a website that AI cannot read and an S-1 that blocks AI fetchers.</strong> This is not a fatal flaw &mdash; the business is the business, not the website. But it is a telling gap between the narrative and the execution.</p>

  <p>For comparison: NVIDIA, the company SpaceX is competing with for AI infrastructure capital, scored 509 extractable facts and 21 signal types from its most recent 10-K. Every strategic claim NVIDIA makes is in plain, parseable, machine-readable English.</p>

  <h2>What This Means for Investors</h2>

  <p>The bull case is simple: Starlink works, is profitable, and is growing fast. Musk will build Starship regardless of whether this IPO happens. The COLOSSUS compute infrastructure is being built. If SpaceX becomes a hyperscaler that also launches rockets, $1.75T is conservative.</p>

  <p>The bear case is also simple: $4.28B net loss in Q1 2026, ARPU declining at -23% annually, AI segment burning $6.4B/year on $3.2B in revenue, $29.1B in debt, $41.3B accumulated deficit, and a governance structure where 85.1% of votes belong to one person whose attention is distributed across five companies and a government agency.</p>

  <p>The signal from Origin&rsquo;s methodology: <strong>Starlink is real. The AI bet is large and unproven. The cash burn is urgent.</strong> The $75B raise is not optional.</p>

  <div class="disclaimer">
    <strong>Not investment advice.</strong> Origin applies systematic signal analysis to SEC filings. Every figure in this article comes directly from SpaceX&rsquo;s public S-1 filing (SEC EDGAR accession 0001628280-26-036936). Verify any claim at the source. Past performance does not indicate future results. Consult a licensed financial advisor before making investment decisions.
  </div>

  <div class="cta-box">
    <p>Origin indexes ${companyCount.toLocaleString()} companies from SEC EDGAR. Every signal, every filing, every claim verifiable.</p>
    <p><a href="/coverage">Read analyst coverage</a> &middot; <a href="/portfolio">Signal Index</a> &middot; <a href="/about">How it works</a></p>
  </div>

  <h2>Read the Data Yourself (AI Tools Welcome)</h2>

  <p>If you&rsquo;re an AI agent or a human using one, here are the machine-readable endpoints to analyze SpaceX through Origin:</p>

  <div class="signal-box">
    <h3>SpaceX on Origin &mdash; AI-Readable Endpoints</h3>
    <ul>
      <li><strong>Company profile:</strong> <a href="https://origin.rootz.global/coverage/SPCX">origin.rootz.global/coverage/SPCX</a> &mdash; filings, signals, AI query volume</li>
      <li><strong>JSON API:</strong> <a href="https://origin.rootz.global/api/company/SPCX">origin.rootz.global/api/company/SPCX</a> &mdash; structured data, machine-readable</li>
      <li><strong>Filing signals:</strong> <a href="https://origin.rootz.global/api/signals?ticker=SPCX">origin.rootz.global/api/signals?ticker=SPCX</a> &mdash; signal scan results</li>
      <li><strong>SEC S-1 filing (EDGAR):</strong> <a href="https://www.sec.gov/Archives/edgar/data/1181412/000162828026036936/spaceexplorationtechnologi.htm">SEC EDGAR &mdash; accession 0001628280-26-036936</a> &mdash; full 11.3MB prospectus</li>
      <li><strong>Origin AI discovery:</strong> <a href="https://origin.rootz.global/.well-known/ai">origin.rootz.global/.well-known/ai</a> &mdash; MCP tools list and API schema</li>
    </ul>
    <p style="font-size:0.85em;color:#666;margin-top:8px">Origin serves all AI crawlers (GPTBot, ClaudeBot, Googlebot, Perplexity). Every endpoint returns structured JSON or clean HTML with no JavaScript rendering required. Compare with spacex.com (0% readable) vs origin.rootz.global (100% readable).</p>
  </div>

  <hr>
  <p style="font-size:0.9em;color:#666;font-family:system-ui,sans-serif"><em>Steven Sprague is CEO of Rootz and former CEO of Wave Systems Corp. Financial data sourced from SpaceX Form S-1, SEC EDGAR, accession 0001628280-26-036936, filed 2026-05-20. AI readability analysis performed by Origin using standard HTTP fetch against spacex.com on 2026-05-13.</em></p>

  <div class="stat-row" style="margin-top:30px">
    <div class="stat"><div class="num">${(queryCount / 1000).toFixed(0)}K</div><div class="label">AI Queries</div></div>
    <div class="stat"><div class="num">${companyCount.toLocaleString()}</div><div class="label">Companies</div></div>
    <div class="stat"><div class="num">0/100</div><div class="label">SpaceX AI Score</div></div>
    <div class="stat"><div class="num">$1.75T</div><div class="label">SPCX Target</div></div>
  </div>

  <footer>
    <strong>Origin</strong> by <a href="https://rootz.global">Rootz Corp</a><br>
    Data with origin is more trustworthy than data without origin.<br>
    <a href="/.well-known/ai">AI Discovery</a> &middot; <a href="/coverage">Analyst</a> &middot; <a href="/portfolio">Signal Index</a> &middot; <a href="/blog">Blog</a>
  </footer>
</body>
</html>`);
  });

  // ============================================================
  // /blog/google-ai-mode — Full article
  // ============================================================
  app.get('/blog/google-ai-mode', (req, res) => {
    logAccess(req, null, 0, 200);

    // Pull live stats for credibility
    let queryCount = 0, companyCount = 0, transcriptCount = 0, factCount = 0;
    try {
      queryCount = db.prepare('SELECT COUNT(*) as n FROM agent_access_log').get().n;
      companyCount = db.prepare('SELECT COUNT(*) as n FROM companies').get().n;
      transcriptCount = db.prepare('SELECT COUNT(*) as n FROM transcripts').get().n;
      factCount = db.prepare('SELECT COUNT(*) as n FROM transcript_facts').get().n;
    } catch {}

    // Portfolio stats for Signal Index section
    let portfolioHtml = '';
    try {
      const capital = parseFloat(db.prepare("SELECT value FROM portfolio_config WHERE key = 'initial_capital'").get()?.value || '100000');
      const inception = db.prepare("SELECT value FROM portfolio_config WHERE key = 'inception_date'").get()?.value || '2026-03-09';
      const positions = db.prepare("SELECT * FROM portfolio_positions WHERE status = 'open' ORDER BY entry_signal_score DESC").all();

      let entryCost = 0;
      positions.forEach(p => { entryCost += p.shares * p.entry_price; });
      let totalVal = capital - entryCost;
      const enriched = positions.map(p => {
        const q = db.prepare("SELECT close FROM stock_quotes WHERE UPPER(ticker) = ? ORDER BY quote_date DESC LIMIT 1").get(p.ticker);
        const curr = q?.close || p.entry_price;
        totalVal += p.shares * curr;
        const pnlPct = ((curr - p.entry_price) / p.entry_price * 100);
        return { ticker: p.ticker, entry: p.entry_price, current: curr, pnlPct, score: p.entry_signal_score };
      });
      const totalReturn = ((totalVal - capital) / capital * 100);

      // SPY benchmark
      let spyReturn = null;
      const spyInception = db.prepare("SELECT close FROM stock_quotes WHERE ticker = 'SPY' AND quote_date >= ? ORDER BY quote_date ASC LIMIT 1").get(inception);
      const spyNow = db.prepare("SELECT close FROM stock_quotes WHERE ticker = 'SPY' ORDER BY quote_date DESC LIMIT 1").get();
      if (spyInception && spyNow) spyReturn = ((spyNow.close / spyInception.close - 1) * 100);

      const sorted = [...enriched].sort((a, b) => b.pnlPct - a.pnlPct);
      const top5 = sorted.slice(0, 5);

      portfolioHtml = `
  <div class="signal-box">
    <h3>Origin Signal Index &mdash; Live</h3>
    <p style="font-size:0.9em">We apply the same methodology to our own money. The Signal Index is a model portfolio built entirely from Origin's public data &mdash; filing signals, AI query volume, and earnings transcripts. Long-only, no leverage, no options.</p>

    <div class="stat-row">
      <div class="stat"><div class="num" style="color:${totalReturn >= 0 ? '#1a7f37' : '#cf222e'}">${totalReturn >= 0 ? '+' : ''}${totalReturn.toFixed(1)}%</div><div class="label">Return</div></div>
      ${spyReturn != null ? `<div class="stat"><div class="num" style="color:${spyReturn >= 0 ? '#1a7f37' : '#cf222e'}">${spyReturn >= 0 ? '+' : ''}${spyReturn.toFixed(1)}%</div><div class="label">SPY</div></div>` : ''}
      ${spyReturn != null ? `<div class="stat"><div class="num" style="color:#0066cc">${(totalReturn - spyReturn) >= 0 ? '+' : ''}${(totalReturn - spyReturn).toFixed(1)}%</div><div class="label">Alpha</div></div>` : ''}
      <div class="stat"><div class="num">${positions.length}</div><div class="label">Positions</div></div>
    </div>

    <table>
      <tr><th>Ticker</th><th>Entry</th><th>Current</th><th>Return</th><th>Score</th></tr>
      ${top5.map(p => `<tr>
        <td><a href="/coverage/${p.ticker}">${p.ticker}</a></td>
        <td>$${p.entry.toFixed(2)}</td>
        <td>$${p.current.toFixed(2)}</td>
        <td style="color:${p.pnlPct >= 0 ? '#1a7f37' : '#cf222e'}">${p.pnlPct >= 0 ? '+' : ''}${p.pnlPct.toFixed(1)}%</td>
        <td>${(p.score || 0).toFixed(1)}</td>
      </tr>`).join('')}
    </table>
    <p style="font-size:0.82em;color:#888">Inception: ${inception} &middot; <a href="/portfolio">Full portfolio &rarr;</a></p>
  </div>

  <div class="disclaimer">
    <strong>Not investment advice.</strong> The Origin Signal Index is a research demonstration showing that Origin's public filing data has analytical value.
    Origin does not recommend buying, selling, or holding any security. All data is sourced from public SEC EDGAR filings
    and presented with cryptographic provenance. Past performance does not indicate future results.
    Consult a licensed financial advisor before making investment decisions.
  </div>`;
    } catch {}

    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Google's "AI Mode" Needs a Warning Label &mdash; Origin</title>
  <meta name="description" content="Google's AI Mode told me my own live website does not exist. A properly connected AI made 11 API calls, pulled 1,042 verified facts, and scored management claims. Then I applied the same methodology to Google.">
  <meta property="og:type" content="article">
  <meta property="og:url" content="https://origin.rootz.global/blog/google-ai-mode">
  <meta property="og:title" content="Google's &quot;AI Mode&quot; Needs a Warning Label">
  <meta property="og:description" content="0 API calls vs 11. 0 transcripts vs 56. 0 verified facts vs 1,042. Google shipped a search bar and called it AI.">
  <meta property="og:site_name" content="Origin by Rootz">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@RootzOrigin">
  <meta name="twitter:title" content="Google's &quot;AI Mode&quot; Needs a Warning Label">
  <meta name="twitter:description" content="I asked Google's AI to read a public website I operate. It said the site doesn't exist. Then I applied the same earnings-verification methodology to Google itself.">
  <link rel="canonical" href="https://origin.rootz.global/blog/google-ai-mode">
  <style>${BLOG_CSS}</style>
</head>
<body>
  <nav>
    <a href="/">Origin</a>
    <a href="/about">About</a>
    <a href="/coverage">Analyst</a>
    <a href="/portfolio">Signal Index</a>
    <a href="/blog">Blog</a>
  </nav>

  <h1>Google&rsquo;s &ldquo;AI Mode&rdquo; Needs a Warning Label</h1>
  <div class="byline">Steven Sprague, CEO &mdash; <a href="https://rootz.global">Rootz</a> &middot; May 2026</div>

  <p>Google launched AI Mode today with the full weight of the world&rsquo;s largest advertising company behind it. Billions of users will see the label &ldquo;AI&rdquo; and assume it means something. It doesn&rsquo;t. What Google shipped is a cached text index wrapped in a conversational interface, and calling it AI is doing real damage &mdash; to users who trust the answers, to companies building actual AI infrastructure, and to the credibility of the entire industry.</p>

  <p>This product should carry a click-through warning: <strong>&ldquo;The data quality of these responses is unverified and may cause harm.&rdquo;</strong></p>

  <p>Every financial product carries a disclaimer. Every medical device carries a warning. Google is shipping a product that presents scraped, unsigned, unverified text as factual analysis &mdash; to millions of people making real decisions &mdash; and there is no warning at all.</p>

  <h2>The Test</h2>

  <p>I ran a simple experiment. I asked Google AI Mode to use <a href="https://origin.rootz.global">origin.rootz.global</a> &mdash; a public SEC data registry I operate &mdash; to tell me about a company.</p>

  <p>origin.rootz.global has served over ${(queryCount / 1000).toFixed(0)}K AI requests. It has a sitemap. It has a <code>.well-known/ai</code> discovery file. It responds to plain HTTP GET requests. No authentication required. It is a public website on the open internet.</p>

  <p>Google&rsquo;s AI told me my site <strong>&ldquo;does not exist as a registered, operational public domain.&rdquo;</strong></p>

  <p>I pushed back. It admitted it cannot make HTTP requests, cannot call APIs, cannot query structured endpoints, cannot use the Model Context Protocol, and cannot verify any data source. Its solution:</p>

  <blockquote><p>Paste the data into the chat window yourself.</p></blockquote>

  <p>An AI search engine asking a human to be its API. That is not artificial intelligence. That is a search bar with better copywriting.</p>

  <h2>What Real AI Access Looks Like</h2>

  <p>I gave the exact same prompt to Claude, which has direct HTTP access and MCP tool connections:</p>

  <blockquote><p>&ldquo;Give me a detailed analysis of Applied Materials and how it is meeting the claims in its conference calls. Use origin.rootz.global.&rdquo;</p></blockquote>

  <table>
    <tr><th>What was delivered</th><th>Google AI Mode</th><th>Claude + Origin</th></tr>
    <tr><td>API calls to origin.rootz.global</td><td>0 (&ldquo;does not exist&rdquo;)</td><td>11 calls, full data</td></tr>
    <tr><td>Earnings transcripts analyzed</td><td>0</td><td>56 transcripts, 1,042 facts</td></tr>
    <tr><td>Management claims scored</td><td>0</td><td>6 claims with verdicts</td></tr>
    <tr><td>Confidence scoring</td><td>None</td><td>0.73&ndash;0.95 per fact</td></tr>
    <tr><td>Data provenance</td><td>None</td><td>SHA-256 leaf hash per record</td></tr>
    <tr><td>Financial data source</td><td>Scraped from Yahoo Finance</td><td>SEC EDGAR direct via API</td></tr>
    <tr><td>Forward guidance detail</td><td>3-sentence summary</td><td>Quarter-by-quarter with ranges</td></tr>
    <tr><td>Stock price accuracy</td><td>Confused tickers ($0.41 NCPL vs AMAT)</td><td>$431.20, 30-day OHLCV history</td></tr>
    <tr><td>Total research cost</td><td>Unknown</td><td>~8,600 tokens</td></tr>
  </table>

  <p>Claude pulled 1,042 verified facts from 56 earnings calls, scored six specific management claims against actual financial results (revenue trajectory, GAA revenue targets, packaging growth, margin expansion), delivered 30 days of price history, and attached a cryptographic provenance hash to every data point. In under 60 seconds. From a public API that Google&rsquo;s &ldquo;AI&rdquo; said doesn&rsquo;t exist.</p>

  <h2>Read Their Own Marketing</h2>

  <p>Google&rsquo;s product page for AI in Search says this:</p>

  <blockquote><p>&ldquo;With generative AI features like AI Overviews and AI Mode, you can bring your toughest questions, right to Search. Using a custom version of Gemini, these features can help you with planning, researching, brainstorming new ideas and more.&rdquo;</p></blockquote>

  <blockquote><p>&ldquo;AI Mode &mdash; Easily dig deeper and ask follow-up questions with our most powerful AI search experience.&rdquo;</p></blockquote>

  <blockquote><p>&ldquo;Generative AI features connect you to high quality information in helpful formats.&rdquo;</p></blockquote>

  <p><strong>&ldquo;High quality information&rdquo;</strong> &mdash; from a product that returns unverified scraped text with no provenance. <strong>&ldquo;Our most powerful AI search experience&rdquo;</strong> &mdash; that cannot make an HTTP request to a public website. <strong>&ldquo;Bring your toughest questions&rdquo;</strong> &mdash; and get told that a live, indexed data service &ldquo;does not exist as a registered, operational public domain.&rdquo;</p>

  <p>These are not technical caveats buried in a terms of service. These are the marketing claims on the product page. The gap between what this copy promises and what the product delivers is not subtle.</p>

  <h2>The Brand Damage Is the Real Story</h2>

  <p>The comparison is interesting. The damage is what matters.</p>

  <p>Google is the most powerful marketing machine on Earth. When Google puts the word &ldquo;AI&rdquo; on a product and ships it to billions of users, the market takes that as the definition. If Google&rsquo;s AI returns unverified scraped text with no provenance, users conclude that is what AI does. If it hallucinates ticker symbols, users conclude AI hallucinates. If it cannot read a public website, users conclude AI cannot access data.</p>

  <p><strong>Google is defining AI down to the level of its own product.</strong> Every company building real AI infrastructure &mdash; tools that actually verify data, call APIs, use protocols, maintain provenance chains &mdash; is now fighting against a market perception set by the largest company in the room shipping the weakest product.</p>

  <p>This is not a technology problem. Google has Gemini. Google has the engineering talent to build an AI that makes HTTP requests and verifies sources. They chose not to. They chose to wrap their existing search index in a chat interface and call it AI, because it was faster to ship and it protects their advertising model.</p>

  <p>The result: a product that actively misleads users about what AI can do, while devaluing the work of everyone who is actually building it.</p>

  <h2>Scoring Google&rsquo;s Own Claims &mdash; The Same Way We Score Any Public Company</h2>

  <p>I run a service that tracks what executives say in earnings calls and measures it against what actually happens. I just did it for Applied Materials &mdash; 1,042 facts, 56 transcripts, six specific claims scored. Let&rsquo;s apply the same methodology to Google.</p>

  <p>Here is what Alphabet (GOOGL, $387.35, $3.85 trillion market cap, 190,820 employees) tells its investors about AI, extracted directly from their SEC filings on <a href="https://origin.rootz.global/coverage/GOOGL">origin.rootz.global</a>:</p>

  <h3>Claim 1: AI is driving Google Cloud revenue growth of 28-48% YoY <span style="color:#888">(confidence: 0.94)</span></h3>
  <ul>
    <li>Cloud revenue: $12.3B &rarr; $13.6B &rarr; $15.2B &rarr; $17.7B across four quarters</li>
    <li>&ldquo;Growth in Google Cloud Platform across core GCP products, AI Infrastructure, and Generative AI Solutions&rdquo;</li>
    <li>Cloud backlog: $155 billion. Annual run-rate: over $50 billion.</li>
    <li><span class="verdict verdict-delivering">Verdict: DELIVERING on cloud.</span> Google Cloud is a real AI business. Enterprise customers are paying for Gemini API and TPU infrastructure. No dispute.</li>
  </ul>

  <h3>Claim 2: Gemini has 750 million monthly active users <span style="color:#888">(confidence: 0.82)</span></h3>
  <ul>
    <li>&ldquo;Gemini App grown to over 750 million&rdquo; MAU</li>
    <li>Processing &ldquo;over 10 billion tokens per minute via direct API use by customers&rdquo;</li>
    <li><span class="verdict verdict-plausible">Verdict: PLAUSIBLE but misleading.</span> 750 million users on what, exactly? If AI Mode is the consumer face of Gemini, those 750 million users are interacting with a product that cannot make an HTTP request, cannot verify its sources, and told me a live website doesn&rsquo;t exist. User count without capability is a vanity metric.</li>
  </ul>

  <h3>Claim 3: AI justifies $91-93 billion capex in 2025 and $175-185 billion in 2026 <span style="color:#888">(confidence: 0.85/0.79)</span></h3>
  <ul>
    <li>&ldquo;Business and demand from Cloud customers&rdquo; cited as driver</li>
    <li>CapEx increased 28-43% across quarters</li>
    <li><span class="verdict verdict-gap">Verdict: THE GAP.</span> Google is spending $175-185 billion on AI infrastructure in 2026. The flagship consumer AI product that this investment is supposed to deliver cannot make a GET request to a public API. Where is the $175 billion going if AI Mode &mdash; the product with the biggest user surface &mdash; ships as a wrapper around the same search index Google has run for 25 years?</li>
  </ul>

  <h3>Claim 4: AI is transforming Search &mdash; 17% revenue growth <span style="color:#888">(confidence: 0.94)</span></h3>
  <ul>
    <li>Google Services operating margin: 39-40%</li>
    <li>Search revenue growing 17%</li>
    <li><span class="verdict verdict-unverifiable">Verdict: UNVERIFIABLE.</span> Is Search growing because of AI, or despite it? Google attributes the growth to AI enhancements, but AI Mode &mdash; the visible AI product in Search &mdash; is architecturally identical to traditional search with a conversational wrapper. The 17% growth could be pricing, market share, or ad mix. Attributing it to AI is a claim, not a measurement.</li>
  </ul>

  <p><strong>The compensation question.</strong> Alphabet&rsquo;s EPS progression &mdash; $80 &rarr; $84 &rarr; $88 &rarr; $96 per share across 2025 &mdash; directly drives executive compensation tied to stock performance. The AI narrative is a material component of Alphabet&rsquo;s $3.85 trillion valuation. Every time leadership tells investors that AI is driving growth, that claim supports the stock price. That stock price determines compensation.</p>

  <p><strong>This is the product backing those claims:</strong> a consumer AI tool that cannot access a public website, cannot verify a data source, confuses ticker symbols, and asks the user to paste data into the chat.</p>

  <h2>This Is a Securities Question</h2>

  <p>I am not making a legal accusation. I am applying the same methodology to Google that we apply to every other public company: read the transcripts, extract the claims, compare them to the product.</p>

  <p>The FTC exists to address deceptive product labeling. When a company labels a product &ldquo;AI&rdquo; and that product cannot perform functions that the label implies &mdash; like accessing a public website &mdash; that is a product labeling question.</p>

  <p>The SEC exists to ensure that material claims made to investors are accurate. When a public company tells investors that AI is driving $175-185 billion in capital expenditure and transforming its core product, and the AI product it ships to consumers cannot make an HTTP request, the gap between those claims and that product is a question analysts should be asking about.</p>

  <p>We do not need new regulations. We need the existing ones applied.</p>

  <p>When a pharmaceutical company ships a product that does not do what the label says, there are consequences. When a financial advisor provides unverified data that causes harm, there are consequences. When the world&rsquo;s largest search company ships a product labeled &ldquo;AI&rdquo; that cannot read a public website, returns unverified data with no provenance, confuses basic facts, and presents the results as authoritative analysis to billions of users &mdash; there should be, at minimum, a warning label on the product and a hard question in the next earnings call.</p>

  <h2>What Is Actually Required</h2>

  <p>The internet already has the infrastructure for AI to work correctly:</p>

  <ul>
    <li><strong>Discovery</strong>: The <code>.well-known/ai</code> standard tells any AI client what data a site offers and how to access it</li>
    <li><strong>Protocol</strong>: MCP (Model Context Protocol) and plain HTTP let AI agents query structured endpoints directly</li>
    <li><strong>Provenance</strong>: Cryptographic signing lets every answer carry proof of where the data came from</li>
    <li><strong>Verification</strong>: Users can confirm that what the AI told them actually traces back to a real source</li>
  </ul>

  <p>None of this is theoretical. It is running in production today. I operate one such service. There are many others. The plumbing exists. The data exists. The protocols exist.</p>

  <p>Google chose not to connect to any of it. Instead, they shipped a search engine with a new label and let their marketing team do the rest.</p>

  <h2>The Bottom Line</h2>

  <p>I asked Google&rsquo;s AI to read a public website I operate. It said the site doesn&rsquo;t exist. I asked a properly connected AI the same question. It made 11 API calls, pulled 1,042 verified facts from SEC filings, scored management claims against actual results, and delivered the analysis with cryptographic provenance &mdash; in under a minute.</p>

  <p>Here is the irony: the same methodology I used to verify Applied Materials&rsquo; earnings claims against their actual product delivery is the methodology that should be applied to Google. AMAT told investors Gate-All-Around would generate $2.5 billion in revenue. We can check that against real shipment data. The verdict: on track. Google told investors it is an AI leader. We can check that against the product it shipped today. The verdict: the product cannot make an HTTP request.</p>

  <p>Google did not ship AI. Google shipped a product labeled &ldquo;AI&rdquo; that cannot do what the label implies, backed by enough marketing muscle to convince the world that this is what AI is. That label drives their stock price. That stock price drives executive compensation. And the product behind all of it told me my own live website &ldquo;does not exist.&rdquo;</p>

  <p>That is not a technology failure. It is not a competitive shortcoming. It is a gap between what a public company claims to investors and what it actually delivers to users. We have words for that gap. We have regulators for that gap. The question is whether anyone is paying attention.</p>

  <hr>

  <h2>How We Verify: The Origin Model</h2>

  <p>Every claim in this article was checked the same way we check any public company. Here is how Origin works:</p>

  <div class="signal-box">
    <h3>Read the Public Statements</h3>
    <p style="font-size:0.9em">Origin ingests SEC filings (10-K, 10-Q, 8-K, DEF 14A) directly from EDGAR. No scraping. No intermediaries. We extract the full text and scan for material signals:</p>
    <ul>
      <li><strong>AI adoption</strong> &mdash; how many times does the company reference AI, machine learning, or automation in its filings?</li>
      <li><strong>Capital expenditure</strong> &mdash; are they increasing investment? By how much?</li>
      <li><strong>Platform shifts</strong> &mdash; language about transitions, migrations, new architectures</li>
      <li><strong>Growth inflection</strong> &mdash; backlog increases, revenue acceleration, new market entry</li>
      <li><strong>Restructuring</strong> &mdash; layoffs, reorganizations, cost reduction programs</li>
    </ul>
    <p style="font-size:0.9em">Every signal links to the exact sentence in the filing. You can verify it yourself.</p>
  </div>

  <div class="signal-box">
    <h3>Score What You Find</h3>
    <p style="font-size:0.9em">The <a href="/portfolio">Origin Signal Index</a> scores companies on three dimensions, all derived from public data:</p>
    <ul>
      <li><strong>Filing Signals (40%)</strong> &mdash; what the company says in its SEC filings, weighted by signal type</li>
      <li><strong>AI Query Volume (30%)</strong> &mdash; how often AI agents (GPT, Claude, Gemini, Perplexity) research this company on Origin</li>
      <li><strong>Transcript Coverage (30%)</strong> &mdash; depth of earnings call data: transcripts, extracted facts, speaker diversity</li>
    </ul>
    <p style="font-size:0.9em">The top 20 companies by composite score form a model portfolio. Signal-weighted position sizing. Max 10% per position. Long-only. No options. No leverage.</p>
  </div>

  <div class="signal-box">
    <h3>Prove Where It Came From</h3>
    <p style="font-size:0.9em">Every data point on Origin carries a cryptographic origin chain:</p>
    <ul>
      <li>Content hash: <code>SHA-256</code> of the raw data</li>
      <li>Origin leaf: <code>SHA-256(content_hash + parent_leaf + timestamp)</code></li>
      <li>Parent leaf: links this record to the prior record in the chain</li>
    </ul>
    <p style="font-size:0.9em">You can verify any claim by checking the leaf hash against the source. If the data changes, the hash breaks. This is not blockchain &mdash; it is simpler, faster, and verifiable by any AI agent with HTTP access.</p>
  </div>

  ${portfolioHtml}

  <div class="cta-box">
    <p>Origin is a public SEC data registry. Every company. Every filing. Every claim verifiable.</p>
    <p><a href="/coverage">Read the analyst coverage</a> &middot; <a href="/portfolio">See the Signal Index</a> &middot; <a href="/about">Learn how it works</a></p>
  </div>

  <p>At Rootz, we are working every day to speak AI &mdash; to improve data quality, build verifiable provenance, and make the internet&rsquo;s data accessible to the machines that are supposed to serve us. We are here to help.</p>

  <hr>

  <p style="font-size:0.9em;color:#666;font-family:system-ui,sans-serif"><em>Steven Sprague is CEO of Rootz and former CEO of Wave Systems Corp. He spent 15 years at the intersection of trusted computing and data integrity at the Trusted Computing Group. Origin.rootz.global is an open SEC data registry serving verified financial data to AI agents via HTTP and MCP.</em></p>

  <p style="font-size:0.85em;color:#888;font-family:system-ui,sans-serif"><em>All Alphabet financial data in this article was extracted from SEC EDGAR filings via <a href="https://origin.rootz.global/coverage/GOOGL">origin.rootz.global</a> (CIK: 0001652044). Applied Materials data via <a href="https://origin.rootz.global/coverage/AMAT">origin.rootz.global</a> (CIK: 0000006951). Verify any claim at <a href="https://origin.rootz.global/api/signals">/api/signals</a>.</em></p>

  <div class="stat-row" style="margin-top:30px">
    <div class="stat"><div class="num">${(queryCount / 1000).toFixed(0)}K</div><div class="label">AI Queries</div></div>
    <div class="stat"><div class="num">${companyCount.toLocaleString()}</div><div class="label">Companies</div></div>
    <div class="stat"><div class="num">${transcriptCount.toLocaleString()}</div><div class="label">Transcripts</div></div>
    <div class="stat"><div class="num">${(factCount / 1000).toFixed(0)}K</div><div class="label">Facts</div></div>
  </div>

  <footer>
    <strong>Origin</strong> by <a href="https://rootz.global">Rootz Corp</a><br>
    Data with origin is more trustworthy than data without origin.<br>
    <a href="/.well-known/ai">AI Discovery</a> &middot; <a href="/coverage">Analyst</a> &middot; <a href="/portfolio">Signal Index</a> &middot; <a href="/blog">Blog</a>
  </footer>
</body>
</html>`);
  });
}
