/**
 * SEC AI Registry — Extraction Pipeline
 *
 * Downloads 10-K filings from EDGAR, extracts business descriptions,
 * and uses AI to structure them into Layer 0/1/2 profiles.
 *
 * Usage:
 *   node src/extractor.js AAPL MSFT GOOGL   — extract specific tickers
 *   node src/extractor.js --top25              — extract the strategic 25
 */
import 'dotenv/config';
import db from './db.js';
import { createHash } from 'crypto';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAW_DIR = join(__dirname, '..', 'data', 'raw');
const EXTRACTED_DIR = join(__dirname, '..', 'data', 'extracted');
mkdirSync(RAW_DIR, { recursive: true });
mkdirSync(EXTRACTED_DIR, { recursive: true });

const USER_AGENT = 'Rootz Corp research@rootz.global';
const RATE_LIMIT_MS = 150;
let lastRequestTime = 0;

// Strategic 25 companies
const TOP_25 = [
  'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META',
  'INTC', 'HPQ', 'HPE', 'IBM', 'AMD',
  'CRWD', 'PANW', 'ZS',
  'COIN', 'PYPL',
  'JPM', 'GS',
  'TSLA', 'F',
  'DELL', 'NVDA',
  'GME', 'PLTR', 'CRM', 'ORCL'
];

// ============================================================
// Rate-limited fetch
// ============================================================
async function secFetch(url) {
  const now = Date.now();
  const elapsed = now - lastRequestTime;
  if (elapsed < RATE_LIMIT_MS) {
    await new Promise(r => setTimeout(r, RATE_LIMIT_MS - elapsed));
  }
  lastRequestTime = Date.now();

  const resp = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/plain,text/html,*/*' }
  });

  if (resp.status === 429) {
    console.log('  Rate limited! Waiting 30 seconds...');
    await new Promise(r => setTimeout(r, 30000));
    return secFetch(url);
  }

  if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
  return resp;
}

// ============================================================
// Step 1: Find the latest 10-K for a company
// ============================================================
function getLatest10K(ticker) {
  const company = db.prepare('SELECT * FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  if (!company) return null;

  const filing = db.prepare(`
    SELECT * FROM filings
    WHERE cik = ? AND form_type = '10-K'
    ORDER BY filed_date DESC LIMIT 1
  `).get(company.cik);

  return { company, filing };
}

// ============================================================
// Step 2: Download the 10-K filing text
// ============================================================
async function downloadFiling(cik, accession) {
  const cikNum = parseInt(cik);
  const accessionClean = accession.replace(/-/g, '');
  const rawPath = join(RAW_DIR, `${cikNum}_${accession}.txt`);

  // Check cache
  if (existsSync(rawPath)) {
    console.log(`    Cached: ${rawPath}`);
    return readFileSync(rawPath, 'utf-8');
  }

  // First get the filing index to find the main document
  const indexUrl = `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accessionClean}/`;
  console.log(`    Fetching index: ${indexUrl}`);

  const indexResp = await secFetch(indexUrl);
  const indexHtml = await indexResp.text();

  // Find the main 10-K document from the index page
  // EDGAR index pages list documents in a table with links
  const docLinks = indexHtml.match(/href="([^"]+)"/gi) || [];
  let mainDoc = null;

  // Strategy: Find the primary 10-K document
  // EDGAR index links are full paths like /Archives/edgar/data/{cik}/{accession}/filename.htm
  const basePath = `/Archives/edgar/data/${cikNum}/${accessionClean}/`;
  const candidates = [];
  for (const match of docLinks) {
    const href = match.match(/href="([^"]+)"/)?.[1];
    if (!href) continue;
    // Only look at documents in this filing's directory
    if (!href.includes(accessionClean)) continue;
    if (href.endsWith('.xml') || href.endsWith('.xsd') || href.endsWith('.json')) continue;
    if (href.endsWith('.jpg') || href.endsWith('.png') || href.endsWith('.gif')) continue;

    // Extract just the filename
    const filename = href.split('/').pop();
    const lower = filename.toLowerCase();

    // Skip exhibits, R (viewer) files, and index pages
    if (lower.match(/^r\d/) || lower.includes('exhibit') || lower.match(/^a?10-?k.*exhibit/)) continue;
    if (lower.includes('-index')) continue;

    if (filename.endsWith('.htm') || filename.endsWith('.html')) {
      // Tag exhibits: broader detection for exhibit filenames
      // Matches: -ex10, _ex10, xex10, /ex-10, ex_10, exhibit, ex10u, etc.
      const isExhibit = /[-_x]ex[x_]?\d|[-_]ex\d|^ex[-_]?\d|exhibit/i.test(lower);
      candidates.push({ filename, href, lower, isExhibit });
    }
  }

  // Priority for main 10-K document:
  // 1. ticker-YYYYMMDD.htm (EXACT match — no suffix beyond .htm)
  // 2. 10-k or 10k in filename (but not exhibits mentioning 10-k)
  // 3. Largest non-exhibit .htm file (the main 10-K is always the largest)
  const tickerLower = (db.prepare('SELECT ticker FROM companies WHERE cik = ?').get(cik)?.ticker || '').toLowerCase();
  const datePattern = new RegExp(`^${tickerLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d{8}\\.htm$`, 'i');
  // Also match any ticker-like prefix with date pattern (some companies use different filing prefixes)
  const anyDatePattern = /^[a-z]+-\d{8}\.htm$/i;
  const nonExhibits = candidates.filter(c => !c.isExhibit && !c.lower.startsWith('r'));
  mainDoc = candidates.find(c => datePattern.test(c.lower) && !c.isExhibit)?.filename
    || candidates.find(c => anyDatePattern.test(c.lower) && !c.isExhibit)?.filename
    || nonExhibits.find(c => c.lower.includes('10-k') || c.lower.includes('10k'))?.filename
    || nonExhibits[0]?.filename;

  if (!mainDoc) {
    // Fallback: use the full submission txt file (accession-number format)
    mainDoc = `${accession}.txt`;
  }

  const docUrl = `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accessionClean}/${mainDoc}`;
  console.log(`    Downloading: ${docUrl}`);

  const docResp = await secFetch(docUrl);
  let text = await docResp.text();

  // Strip HTML tags if it's an HTML file
  if (mainDoc.endsWith('.htm') || mainDoc.endsWith('.html')) {
    text = text
      // Remove XBRL hidden elements (inline XBRL data blocks)
      .replace(/<ix:hidden[^>]*>[\s\S]*?<\/ix:hidden>/gi, '')
      .replace(/<ix:header[^>]*>[\s\S]*?<\/ix:header>/gi, '')
      // Remove style and script blocks
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      // Remove all HTML/XBRL tags but keep text content
      .replace(/<[^>]+>/g, ' ')
      // Clean up HTML entities
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#\d+;/g, '')
      // Remove XBRL namespace URIs and data that leak through
      .replace(/https?:\/\/(?:fasb\.org|xbrl\.org|www\.xbrl\.org|www\.sec\.gov\/cgi)[^\s]*/g, '')
      .replace(/\b(?:us-gaap|dei|srt|xbrli|iso4217):[A-Za-z0-9]+/g, '')
      // Collapse whitespace
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Cache it
  writeFileSync(rawPath, text);
  console.log(`    Saved: ${rawPath} (${(text.length / 1024).toFixed(0)} KB)`);

  return text;
}

// ============================================================
// Step 3: Extract Item 1 (Business Description) from the filing
// ============================================================
function extractBusinessDescription(text) {
  // Strategy: find ALL occurrences of "Item 1. Business", score each by the
  // distance to the next section marker, then pick the one with the LARGEST
  // gap. The real section will be 5K–100K+ chars; TOC entries are typically
  // 100–2000 chars even with verbose formatting or page numbers.

  const patterns = [
    /ITEM\s*1[\.\s]+BUSINESS/gi,
    /Item\s*1[\.\s]+Business/g,
    /PART\s*I[\s\n]+ITEM\s*1/gi,
    /DESCRIPTION\s+OF\s+BUSINESS/gi,
  ];

  // Collect all candidate start positions (deduplicate nearby matches)
  const rawCandidates = [];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(text)) !== null) {
      rawCandidates.push(match.index);
    }
  }
  rawCandidates.sort((a, b) => a - b);

  // Deduplicate: if two candidates are within 200 chars, keep the first
  const candidates = [];
  for (const idx of rawCandidates) {
    if (candidates.length === 0 || idx - candidates[candidates.length - 1] > 200) {
      candidates.push(idx);
    }
  }

  // End patterns — marks where Item 1 ends
  const endPatterns = [
    /ITEM\s*1A[\.\s]+RISK\s*FACTORS/i,
    /ITEM\s*1A[\.\s]/i,
    /ITEM\s*1B/i,
    /ITEM\s*2[\.\s]+PROPERTIES/i,
    /Item\s*1A[\.\s]+Risk/i,
    /Item\s*2[\.\s]+Properties/i,
  ];

  // Score each candidate by gap to the next section marker.
  // Also detect cross-references: "Item 1. BusinessReimbursement" (no space after
  // "Business") vs real headers: "Item 1. BUSINESS\n\nAmgen Inc..." (whitespace).
  const scored = candidates.map(idx => {
    let nextItemDist = Infinity;
    for (const ep of endPatterns) {
      const after = text.substring(idx + 50).search(ep);
      if (after !== -1 && after < nextItemDist) {
        nextItemDist = after;
      }
    }

    // Detect inline cross-references: check the character immediately after the
    // first "business" in the matched text. Real headers have whitespace after
    // "Business"; cross-refs have a letter (subsection name appended directly).
    const afterMatch = text.substring(idx, idx + 80);
    const bizPos = afterMatch.search(/business/i);
    let isCrossRef = false;
    if (bizPos !== -1) {
      const charAfter = afterMatch[bizPos + 8]; // "business" is 8 chars
      isCrossRef = !!charAfter && /[A-Za-z]/.test(charAfter);
    }

    return { idx, gap: nextItemDist, isCrossRef };
  });

  // Priority: non-cross-ref candidates with finite gap > 2000
  const realHeaders = scored.filter(s => !s.isCrossRef && s.gap !== Infinity && s.gap > 2000);
  let bestIdx = -1;
  let bestGap = 0;

  if (realHeaders.length > 0) {
    for (const s of realHeaders) {
      if (s.gap > bestGap) { bestGap = s.gap; bestIdx = s.idx; }
    }
  } else {
    // Fall back to any candidate with finite gap > 2000 (including cross-refs)
    const withFiniteGap = scored.filter(s => s.gap !== Infinity && s.gap > 2000);
    if (withFiniteGap.length > 0) {
      for (const s of withFiniteGap) {
        if (s.gap > bestGap) { bestGap = s.gap; bestIdx = s.idx; }
      }
    } else {
      // Try any finite gap
      const anyFinite = scored.filter(s => s.gap !== Infinity);
      if (anyFinite.length > 0) {
        for (const s of anyFinite) {
          if (s.gap > bestGap) { bestGap = s.gap; bestIdx = s.idx; }
        }
      } else if (scored.length > 0) {
        // All gaps Infinity — take earliest candidate
        bestIdx = scored[0].idx;
      }
    }
  }

  // If still no candidates, try broader "ITEM 1" without "BUSINESS"
  if (bestIdx === -1) {
    const itemOnePattern = /ITEM\s*1[\.\s]/gi;
    let match;
    while ((match = itemOnePattern.exec(text)) !== null) {
      let nextItemDist = Infinity;
      for (const ep of endPatterns) {
        const after = text.substring(match.index + 50).search(ep);
        if (after !== -1 && after < nextItemDist) {
          nextItemDist = after;
        }
      }
      if (nextItemDist > bestGap) {
        bestGap = nextItemDist;
        bestIdx = match.index;
      }
    }
  }

  if (bestIdx === -1) {
    // Last resort: take first 15000 chars
    return text.substring(0, 15000);
  }

  // Find the end of the section
  let endIdx = text.length;
  const searchFrom = bestIdx + 500;
  for (const pattern of endPatterns) {
    const match = text.substring(searchFrom).search(pattern);
    if (match !== -1) {
      const candidate = searchFrom + match;
      if (candidate < endIdx) endIdx = candidate;
    }
  }

  let section = text.substring(bestIdx, endIdx);

  // Sanity check: if extracted section is suspiciously short, it's likely a TOC entry.
  // Fall back to the raw text starting from the best position.
  if (section.replace(/\s+/g, ' ').trim().length < 500 && text.length > 15000) {
    section = text.substring(bestIdx, bestIdx + 15000);
  }

  // Limit to ~15000 chars to keep API costs down
  if (section.length > 15000) {
    section = section.substring(0, 15000) + '\n\n[...truncated for extraction...]';
  }

  return section;
}

// ============================================================
// Step 4: AI Extraction (using Anthropic API)
// ============================================================
async function extractWithAI(companyName, ticker, cik, businessDescription) {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    console.log('    No ANTHROPIC_API_KEY — using basic extraction');
    return basicExtraction(companyName, ticker, businessDescription);
  }

  const prompt = `You are extracting structured company data from an SEC 10-K filing.

Company: ${companyName} (Ticker: ${ticker}, CIK: ${cik})

Here is the Item 1 Business Description section:

---
${businessDescription}
---

Extract the following as JSON (no markdown, just raw JSON):

{
  "summary": "One paragraph (~100 words) describing what this company does. Be factual, cite specific products/services.",
  "headquarters": "City, State if mentioned",
  "founded": "Year if mentioned, or null",
  "products": [{"name": "...", "type": "software|hardware|platform|service", "description": "one line"}],
  "markets": ["market segment 1", "market segment 2"],
  "partnerships": [{"partner": "company name", "type": "OEM|licensing|development|strategic", "description": "one line"}],
  "competitors": ["competitor 1", "competitor 2"],
  "technology_standards": ["standard 1", "standard 2"],
  "employees": number or null,
  "key_events": [{"date": "YYYY or YYYY-MM", "type": "acquisition|partnership|milestone|product_launch", "description": "one line"}]
}

Rules:
- Only include facts stated in the filing. Do not infer or speculate.
- Keep descriptions under 50 words each.
- Output valid JSON only. No markdown fences.`;

  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 2000,
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!resp.ok) {
      const err = await resp.text();
      console.log(`    API error: ${resp.status} — ${err.substring(0, 200)}`);
      return basicExtraction(companyName, ticker, businessDescription);
    }

    const data = await resp.json();
    const text = data.content?.[0]?.text || '';
    const tokens = data.usage?.input_tokens + data.usage?.output_tokens || 0;
    console.log(`    AI extraction: ${tokens} tokens used`);

    // Parse JSON from response
    try {
      // Try to find JSON in the response (handle possible markdown fences)
      let jsonStr = text;
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) jsonStr = jsonMatch[0];
      return JSON.parse(jsonStr);
    } catch (e) {
      console.log(`    JSON parse failed, using basic extraction`);
      return basicExtraction(companyName, ticker, businessDescription);
    }
  } catch (e) {
    console.log(`    API call failed: ${e.message}`);
    return basicExtraction(companyName, ticker, businessDescription);
  }
}

// ============================================================
// Basic extraction (no AI, regex-based)
// ============================================================
function basicExtraction(companyName, ticker, text) {
  // Extract a basic summary from the first ~500 chars, stripping common boilerplate
  const firstParagraph = text
    .replace(/ITEM\s*1[\.\s]+BUSINESS/i, '')
    .replace(/^[\s\S]{0,50}PART\s+I\s*/i, '')
    .replace(/^[\s\S]{0,20}DESCRIPTION\s+OF\s+BUSINESS\s*/i, '')
    .replace(/^\s*Table\s+of\s+Contents?\s*/i, '')
    .trim()
    .substring(0, 800)
    .replace(/\s+/g, ' ')
    .trim();

  // Try to find employee count
  const empMatch = text.match(/(\d[\d,]+)\s*(full-time\s*)?employees/i);
  const employees = empMatch ? parseInt(empMatch[1].replace(/,/g, '')) : null;

  return {
    summary: firstParagraph.substring(0, 500) + (firstParagraph.length > 500 ? '...' : ''),
    headquarters: null,
    founded: null,
    products: [],
    markets: [],
    partnerships: [],
    competitors: [],
    technology_standards: [],
    employees,
    key_events: [],
  };
}

// ============================================================
// Step 5: Store extraction results in database
// ============================================================
function storeExtraction(cik, ticker, extraction, accession) {
  const updateCompany = db.prepare(`
    UPDATE companies SET
      summary = ?,
      headquarters_city = COALESCE(?, headquarters_city),
      headquarters_state = COALESCE(?, headquarters_state),
      founded_date = COALESCE(?, founded_date),
      peak_employees = COALESCE(?, peak_employees),
      tags = ?,
      last_extraction = datetime('now'),
      updated_at = datetime('now')
    WHERE cik = ?
  `);

  // Parse headquarters
  let city = null, state = null;
  if (extraction.headquarters) {
    const parts = extraction.headquarters.split(',').map(s => s.trim());
    if (parts.length >= 2) {
      city = parts[0];
      state = parts[1];
    }
  }

  // Build tags from markets + technology_standards
  const tags = [
    ...(extraction.markets || []),
    ...(extraction.technology_standards || []),
  ].filter(Boolean).map(t => t.toLowerCase().replace(/\s+/g, '-'));

  updateCompany.run(
    extraction.summary || null,
    city,
    state,
    extraction.founded || null,
    extraction.employees || null,
    JSON.stringify(tags),
    cik
  );

  // Store products
  const insertProduct = db.prepare(`
    INSERT OR IGNORE INTO products (cik, name, type, description, source_accession)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const p of (extraction.products || [])) {
    insertProduct.run(cik, p.name, p.type, p.description, accession);
  }

  // Store partnerships
  const insertPartnership = db.prepare(`
    INSERT OR IGNORE INTO partnerships (cik, partner_name, partnership_type, description, source_accession)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const p of (extraction.partnerships || [])) {
    insertPartnership.run(cik, p.partner, p.type, p.description, accession);
  }

  // Update filing status
  db.prepare(`
    UPDATE filings SET extraction_status = 'extracted', extracted_at = datetime('now')
    WHERE accession = ?
  `).run(accession);

  // Save full extraction to file
  const extractedPath = join(EXTRACTED_DIR, `${ticker}_${accession}.json`);
  writeFileSync(extractedPath, JSON.stringify({
    ticker,
    cik,
    accession,
    extracted_at: new Date().toISOString(),
    data: extraction,
  }, null, 2));

  console.log(`    Stored: summary + ${(extraction.products || []).length} products + ${(extraction.partnerships || []).length} partnerships`);
}

// ============================================================
// Main extraction flow for one company
// ============================================================
async function extractCompany(ticker) {
  console.log(`\n=== ${ticker} ===`);

  // Step 1: Find latest 10-K
  const result = getLatest10K(ticker);
  if (!result || !result.filing) {
    console.log(`  No 10-K found for ${ticker}`);
    return false;
  }

  const { company, filing } = result;
  console.log(`  Company: ${company.name}`);
  console.log(`  Latest 10-K: ${filing.period_ending} (filed ${filing.filed_date})`);
  console.log(`  Accession: ${filing.accession}`);

  try {
    // Step 2: Download
    const text = await downloadFiling(company.cik, filing.accession);
    console.log(`  Filing size: ${(text.length / 1024).toFixed(0)} KB`);

    // Step 3: Extract Item 1
    const businessDesc = extractBusinessDescription(text);
    console.log(`  Business description: ${(businessDesc.length / 1024).toFixed(1)} KB`);

    // Step 4: AI structuring
    const extraction = await extractWithAI(company.name, ticker, company.cik, businessDesc);
    console.log(`  Summary: ${(extraction.summary || '').substring(0, 100)}...`);

    // Step 5: Store
    storeExtraction(company.cik, ticker, extraction, filing.accession);

    return true;
  } catch (e) {
    console.log(`  ERROR: ${e.message}`);
    return false;
  }
}

// ============================================================
// Main
// ============================================================
async function main() {
  const args = process.argv.slice(2);
  let tickers;

  if (args.includes('--top25')) {
    tickers = TOP_25;
  } else if (args.length > 0) {
    tickers = args.map(t => t.toUpperCase());
  } else {
    console.log('Usage:');
    console.log('  node src/extractor.js AAPL MSFT GOOGL    — extract specific tickers');
    console.log('  node src/extractor.js --top25             — extract strategic 25');
    process.exit(0);
  }

  console.log(`SEC AI Registry — Extractor`);
  console.log(`Companies to extract: ${tickers.length}`);
  console.log(`AI API: ${process.env.ANTHROPIC_API_KEY ? 'Claude (Sonnet)' : 'Basic (no API key)'}`);
  console.log();

  let success = 0, failed = 0;

  for (const ticker of tickers) {
    try {
      const ok = await extractCompany(ticker);
      if (ok) success++;
      else failed++;
    } catch (e) {
      console.log(`  FATAL: ${e.message}`);
      failed++;
    }
  }

  console.log(`\n=== Extraction Complete ===`);
  console.log(`Success: ${success}, Failed: ${failed}`);

  const stats = db.prepare(`
    SELECT COUNT(*) as total, SUM(CASE WHEN summary IS NOT NULL THEN 1 ELSE 0 END) as populated
    FROM companies
  `).get();
  console.log(`Companies with profiles: ${stats.populated} / ${stats.total}`);
}

main().catch(e => {
  console.error('Fatal:', e);
  process.exit(1);
});
