/**
 * Filing Puller — Downloads SEC filings (10-K, 10-Q, 8-K) and converts to markdown.
 * Each filing is written to disk immediately — safe to interrupt at any point.
 * Every extraction is logged to filing_extraction_log for audit trail.
 *
 * Usage:
 *   node src/filing-puller.js NVDA                  — Pull latest 10-K for one ticker
 *   node src/filing-puller.js NVDA --10q             — Pull latest 10-Q
 *   node src/filing-puller.js NVDA --8k              — Pull latest 8-K
 *   node src/filing-puller.js --quality-check 25      — Extract 25 + full quality report
 *   node src/filing-puller.js --batch 50              — Pull next 50 unconverted (checkpoint per filing)
 *   node src/filing-puller.js --all-10k               — All quoted companies' latest 10-K
 *   node src/filing-puller.js --all-10q               — All quoted companies' latest 10-Q
 *   node src/filing-puller.js --all-8k                — All quoted companies' latest 8-K
 *   node src/filing-puller.js --verify                — Verify all stored filings
 *   node src/filing-puller.js --report                — Audit report from extraction log
 *   node src/filing-puller.js --status                — Show coverage stats
 *
 * Rate limit: SEC allows 10 req/sec, we use 8 req/sec (150ms between requests)
 * Each filing is saved to disk + DB immediately — resumable from any point.
 */
import db from './db.js';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createHash, randomUUID } from 'crypto';
import { computeQualityReport, verifyHash } from './filing-quality.js';
import { getBrandData } from './brand-colors.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data', 'filings');
const STATIC_DIR = join(__dirname, '..', 'data', 'static', 'filing');
const SEC_DELAY = 150;

mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(STATIC_DIR, { recursive: true });

// Ensure columns exist
try { db.exec('ALTER TABLE filings ADD COLUMN markdown_path TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE filings ADD COLUMN markdown_hash TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE filings ADD COLUMN markdown_words INTEGER'); } catch (e) {}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function secFetch(url) {
  await sleep(SEC_DELAY);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Origin SEC Registry discover@rootz.global' }
  });
  if (res.status === 429) {
    console.log('    SEC rate limit hit — waiting 30s...');
    await sleep(30000);
    return secFetch(url);
  }
  if (!res.ok) throw new Error(`SEC ${res.status}: ${url}`);
  return res;
}

// ============================================================
// Find primary document filename from EDGAR filing index
// ============================================================
async function findPrimaryDocument(accession, cik, formType = '') {
  const cleanCik = cik.replace(/^0+/, '');
  const accessionClean = accession.replace(/-/g, '');
  const indexUrl = `https://www.sec.gov/Archives/edgar/data/${cleanCik}/${accessionClean}/index.json`;
  try {
    const res = await secFetch(indexUrl);
    const data = await res.json();
    const items = data.directory?.item || [];
    const htmFiles = items
      .filter(i => i.name.endsWith('.htm') && !i.name.startsWith('R') && !i.name.includes('-index'))
      .map(i => ({ name: i.name, size: parseInt(i.size) || 0 }))
      .sort((a, b) => b.size - a.size);

    // For 8-K filings: prefer earnings exhibits (ex99*) over cover pages
    // The cover page is usually tiny (<5KB), the real content is in exhibits
    if (formType.includes('8-K') && htmFiles.length > 1) {
      const exhibit = htmFiles.find(f =>
        f.name.match(/ex99|ex-99|exhibit99|earnings|press|financial|supplement/i) && f.size > 5000
      );
      if (exhibit) return exhibit.name;
      // If no named exhibit, pick the largest file that's >5KB (skip tiny cover pages)
      const substantial = htmFiles.find(f => f.size > 5000);
      if (substantial) return substantial.name;
    }

    if (htmFiles.length > 0) return htmFiles[0].name;
  } catch (e) { /* fallback below */ }

  const htmlUrl = `https://www.sec.gov/Archives/edgar/data/${cleanCik}/${accessionClean}/`;
  const res = await secFetch(htmlUrl);
  const html = await res.text();
  const docMatch = html.match(/href="([^"]+\.htm)"/);
  if (docMatch) return docMatch[1];
  return null;
}

// ============================================================
// Convert SEC HTML to clean markdown
// ============================================================
function htmlToMarkdown(html) {
  let md = html;

  // Remove hidden XBRL context blocks
  md = md.replace(/<div[^>]*display\s*:\s*none[^>]*>[\s\S]*?<\/div>/gi, '');
  md = md.replace(/<ix:hidden[^>]*>[\s\S]*?<\/ix:hidden>/gi, '');

  // Strip XBRL tags but keep text content
  md = md.replace(/<ix:[^>]*>/gi, '');
  md = md.replace(/<\/ix:[^>]*>/gi, '');
  md = md.replace(/<xbrli?:[^>]*>[\s\S]*?<\/xbrli?:[^>]*>/gi, '');
  md = md.replace(/<xbrli?:[^>]*\/>/gi, '');
  md = md.replace(/<link:[^>]*>/gi, '');
  md = md.replace(/<\/link:[^>]*>/gi, '');

  // Remove style, script, meta, head
  md = md.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
  md = md.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
  md = md.replace(/<head[^>]*>[\s\S]*?<\/head>/gi, '');
  md = md.replace(/<meta[^>]*>/gi, '');
  md = md.replace(/<link[^>]*>/gi, '');
  md = md.replace(/<!--[\s\S]*?-->/g, '');

  // Headings
  md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, t) => `\n# ${stripTags(t).trim()}\n`);
  md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, t) => `\n## ${stripTags(t).trim()}\n`);
  md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, t) => `\n### ${stripTags(t).trim()}\n`);
  md = md.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, (_, t) => `\n#### ${stripTags(t).trim()}\n`);

  // Tables
  md = md.replace(/<table[^>]*>/gi, '\n');
  md = md.replace(/<\/table>/gi, '\n');
  md = md.replace(/<thead[^>]*>/gi, '');
  md = md.replace(/<\/thead>/gi, '');
  md = md.replace(/<tbody[^>]*>/gi, '');
  md = md.replace(/<\/tbody>/gi, '');
  md = md.replace(/<tr[^>]*>/gi, '| ');
  md = md.replace(/<\/tr>/gi, ' |\n');
  md = md.replace(/<th[^>]*>([\s\S]*?)<\/th>/gi, (_, t) => `${stripTags(t).trim()} | `);
  md = md.replace(/<td[^>]*>([\s\S]*?)<\/td>/gi, (_, t) => `${stripTags(t).trim()} | `);

  // Lists
  md = md.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `- ${stripTags(t).trim()}\n`);
  md = md.replace(/<[uo]l[^>]*>/gi, '\n');
  md = md.replace(/<\/[uo]l>/gi, '\n');

  // Block elements
  md = md.replace(/<p[^>]*>/gi, '\n');
  md = md.replace(/<\/p>/gi, '\n');
  md = md.replace(/<div[^>]*>/gi, '\n');
  md = md.replace(/<\/div>/gi, '\n');
  md = md.replace(/<br\s*\/?>/gi, '\n');

  // Inline formatting
  md = md.replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, (_, t) => `**${stripTags(t).trim()}**`);
  md = md.replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, (_, t) => `**${stripTags(t).trim()}**`);
  md = md.replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, (_, t) => `*${stripTags(t).trim()}*`);
  md = md.replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, (_, t) => `*${stripTags(t).trim()}*`);
  md = md.replace(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, url, text) => `[${stripTags(text).trim()}](${url})`);

  // Strip remaining HTML
  md = md.replace(/<[^>]+>/g, '');

  // Decode entities
  md = md.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  md = md.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
  md = md.replace(/&#\d+;/g, '').replace(/&[a-z]+;/gi, '');

  // XBRL residue cleanup
  md = md.replace(/\d{10}[a-z:A-Z\-\.]+\d{4}-\d{2}-\d{2}[^\n]*/g, '');
  md = md.replace(/^[a-z0-9]+:[A-Za-z]+Member.*$/gm, '');
  md = md.replace(/^(false|true|P\dY|iso4217|xbrli)[^\n]*$/gm, '');

  // Whitespace
  md = md.replace(/[ \t]+/g, ' ');
  md = md.replace(/\n\s*\n\s*\n/g, '\n\n');
  md = md.replace(/^\s+/gm, '');
  md = md.trim();

  return md;
}

function stripTags(html) { return html.replace(/<[^>]+>/g, ''); }

// ============================================================
// Origin leaf
// ============================================================
function createFilingLeaf(content, accession) {
  const timestamp = new Date().toISOString();
  const contentHash = createHash('sha256').update(content).digest('hex');
  const parentHash = createHash('sha256').update(accession).update('sec.gov/edgar').digest('hex');
  const leafHash = createHash('sha256').update(contentHash).update(parentHash).update(timestamp).digest('hex');
  return { leaf: leafHash, parent: parentHash, contentHash, timestamp };
}

// ============================================================
// Log extraction to filing_extraction_log
// ============================================================
function logExtraction(entry) {
  db.prepare(`
    INSERT INTO filing_extraction_log
    (ticker, cik, accession, form_type, filed_date, status, error_message,
     word_count, html_size, markdown_size, xbrl_residue_score, section_coverage_score,
     table_count, sections_found, sections_missing, quality_flags,
     markdown_hash, origin_leaf, extraction_time_ms, batch_id, batch_sequence)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    entry.ticker, entry.cik, entry.accession, entry.formType, entry.filedDate,
    entry.status, entry.errorMessage || null,
    entry.wordCount || null, entry.htmlSize || null, entry.markdownSize || null,
    entry.xbrlScore || null, entry.sectionCoverage || null,
    entry.tableCount || null,
    entry.sectionsFound ? JSON.stringify(entry.sectionsFound) : null,
    entry.sectionsMissing ? JSON.stringify(entry.sectionsMissing) : null,
    entry.qualityFlags ? JSON.stringify(entry.qualityFlags) : null,
    entry.markdownHash || null, entry.originLeaf || null,
    entry.extractionTimeMs || null, entry.batchId || null, entry.batchSequence || null
  );
}

// ============================================================
// Pull and convert one filing — writes to disk immediately
// ============================================================
async function pullFiling(ticker, formType = '10-K', { batchId = null, batchSequence = 0, generateStaticHtml = true } = {}) {
  const startTime = Date.now();
  const company = db.prepare('SELECT cik, name FROM companies WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  if (!company) {
    console.log(`  ${ticker}: not found`);
    return null;
  }

  const filing = db.prepare(`
    SELECT id, accession, filed_date, period_ending, edgar_url, cik
    FROM filings WHERE cik = ? AND form_type = ? ORDER BY filed_date DESC LIMIT 1
  `).get(company.cik, formType);
  if (!filing) {
    console.log(`  ${ticker}: no ${formType} filing`);
    return null;
  }

  // Already converted? Skip.
  const tickerDir = join(DATA_DIR, ticker.toUpperCase());
  const mdPath = join(tickerDir, `${filing.accession}.md`);
  if (existsSync(mdPath)) {
    return { ticker, accession: filing.accession, status: 'skipped', exists: true };
  }

  // Recently failed? Skip unless --force
  const recentFail = db.prepare(
    "SELECT id FROM filing_extraction_log WHERE accession = ? AND status = 'failed' AND created_at > datetime('now', '-24 hours')"
  ).get(filing.accession);
  if (recentFail && !process.argv.includes('--force')) {
    return { ticker, accession: filing.accession, status: 'skipped', recentFail: true };
  }

  console.log(`  ${ticker}: fetching ${formType} ${filing.accession} (filed ${filing.filed_date})...`);

  try {
    // Find primary document
    const docName = await findPrimaryDocument(filing.accession, filing.cik, formType);
    if (!docName) {
      logExtraction({ ticker, cik: filing.cik, accession: filing.accession, formType, filedDate: filing.filed_date, status: 'failed', errorMessage: 'Primary document not found in index', batchId, batchSequence, extractionTimeMs: Date.now() - startTime });
      console.log(`  ${ticker}: couldn't find primary document`);
      return { ticker, accession: filing.accession, status: 'failed' };
    }

    const cleanCik = filing.cik.replace(/^0+/, '');
    const accessionClean = filing.accession.replace(/-/g, '');
    const docUrl = `https://www.sec.gov/Archives/edgar/data/${cleanCik}/${accessionClean}/${docName}`;

    console.log(`  ${ticker}: downloading ${docName}...`);
    const res = await secFetch(docUrl);
    const html = await res.text();
    const htmlSize = html.length;
    console.log(`  ${ticker}: ${(htmlSize / 1024).toFixed(0)}KB HTML`);

    // Convert
    const md = htmlToMarkdown(html);
    const wordCount = md.split(/\s+/).length;

    // Quality check
    const quality = computeQualityReport(md, formType);

    // Origin leaf
    const origin = createFilingLeaf(md, filing.accession);

    // Brand data
    const brand = getBrandData(ticker);

    // Build markdown header
    const header = `# ${company.name} (${ticker}) — ${formType}

**Filed:** ${filing.filed_date}
**Period ending:** ${filing.period_ending || 'N/A'}
**Accession:** ${filing.accession}
**Source:** [SEC EDGAR](${filing.edgar_url || docUrl})
**Origin leaf:** ${origin.leaf}
**Words:** ${wordCount.toLocaleString()}
${brand?.logoUrl ? `**Logo:** ${brand.logoUrl}` : ''}
${brand?.colors?.primary ? `**Brand Colors:** ${brand.colors.primary} (primary), ${brand.colors.secondary || ''} (secondary)` : ''}

---

`;
    const fullMd = header + md;

    // WRITE TO DISK IMMEDIATELY — checkpoint
    mkdirSync(tickerDir, { recursive: true });
    writeFileSync(mdPath, fullMd);

    // Static HTML wrapper (only for quoted companies by default)
    if (generateStaticHtml) {
      const primaryColor = brand?.colors?.primary || '#0066cc';
      const staticHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${company.name} (${ticker}) ${formType} — Filed ${filing.filed_date} | Origin</title>
<meta name="description" content="${company.name} ${formType} filed ${filing.filed_date}. ${wordCount.toLocaleString()} words. SEC accession ${filing.accession}. Full text with cryptographic provenance.">
<style>
body{font-family:system-ui,sans-serif;max-width:900px;margin:0 auto;padding:30px 20px;color:#1a1a1a;line-height:1.6}
h1{font-size:1.6em;border-left:4px solid ${primaryColor};padding-left:12px}
h2{margin-top:30px;border-bottom:1px solid #eee;padding-bottom:4px}
table{width:100%;border-collapse:collapse;margin:10px 0}
th,td{padding:5px 8px;border-bottom:1px solid #f0f0f0;text-align:left;font-size:0.9em}
a{color:#0066cc}
pre{white-space:pre-wrap;font-size:0.85em;background:#f8f8f8;padding:15px;border-radius:5px;overflow-x:auto}
.origin{margin:20px 0;padding:12px;background:#f8f9fa;border:1px solid #e0e0e0;border-radius:6px;font-family:monospace;font-size:0.78em;word-break:break-all}
nav{border-bottom:1px solid #ddd;padding:10px 0;margin-bottom:25px;font-size:0.9em}
footer{margin-top:40px;color:#999;font-size:0.85em;border-top:1px solid #eee;padding-top:10px}
.brand-bar{display:flex;align-items:center;gap:10px;margin-bottom:15px}
</style>
</head>
<body>
<nav>
<strong><a href="/about" style="text-decoration:none;color:#1a1a1a">Origin</a></strong> |
<a href="/ir">AI Readiness Scanner</a> |
<a href="/companies">Companies</a> |
<a href="/about">About</a> |
<a href="/ir/onboard">IR for AI Program</a> |
<a href="mailto:discover@rootz.global">Contact</a>
</nav>

${brand?.logoUrl ? `<div class="brand-bar"><img src="${brand.logoUrl}" alt="${ticker} logo" style="height:28px"> <span>${company.name}</span></div>` : ''}

<h1>${company.name} (${ticker}) — ${formType}</h1>
<p>Filed ${filing.filed_date} · Period ending ${filing.period_ending || 'N/A'} · ${wordCount.toLocaleString()} words · <a href="${filing.edgar_url || docUrl}">SEC EDGAR source</a></p>
<p><a href="/static/company/${ticker}.html">&larr; ${ticker} Company Profile</a> · <a href="/api/company/${ticker}">${ticker} JSON API</a></p>

<pre>${md.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>

<div class="origin">
<strong>Origin Provenance</strong><br>
leaf: ${origin.leaf}<br>
parent: ${origin.parent} (SEC accession hash)<br>
content hash: ${origin.contentHash}<br>
signed: ${origin.timestamp}<br>
chain: SEC.gov PEM &rarr; ${filing.accession} &rarr; origin extraction &rarr; this page<br>
verify: sha256(content_hash + parent + timestamp) = leaf
</div>

<footer>
<a href="/about">About</a> · <a href="/ir">AI Readiness Scanner</a> · <a href="/companies">Companies</a> · <a href="/docs/terms">Terms</a> · <a href="/docs/privacy">Privacy</a><br>
<strong>Origin</strong> by <a href="https://rootz.global">Rootz Corp</a> — Data with origin is more trustworthy than data without origin.
</footer>
</body>
</html>`;
      writeFileSync(join(STATIC_DIR, `${filing.accession}.html`), staticHtml);
    }

    // UPDATE DB — checkpoint
    db.prepare('UPDATE filings SET markdown_path = ?, markdown_hash = ?, markdown_words = ? WHERE id = ?')
      .run(mdPath, origin.contentHash, wordCount, filing.id);

    // LOG — checkpoint
    const status = quality.overallStatus === 'fail' ? 'quality_warning' : 'success';
    logExtraction({
      ticker, cik: filing.cik, accession: filing.accession, formType, filedDate: filing.filed_date,
      status, wordCount, htmlSize, markdownSize: fullMd.length,
      xbrlScore: quality.xbrlScore, sectionCoverage: quality.sectionCoverage,
      tableCount: quality.tableCount, sectionsFound: quality.sectionsFound,
      sectionsMissing: quality.sectionsMissing, qualityFlags: quality.flags,
      markdownHash: origin.contentHash, originLeaf: origin.leaf,
      extractionTimeMs: Date.now() - startTime, batchId, batchSequence,
    });

    const flag = quality.flags.length > 0 ? ` [${quality.flags.join(', ')}]` : '';
    console.log(`  ${ticker}: ✓ ${formType} → ${wordCount.toLocaleString()} words, XBRL:${quality.xbrlScore}, sections:${quality.sectionCoverage}%${flag}`);
    return { ticker, accession: filing.accession, status, wordCount, quality };

  } catch (e) {
    logExtraction({
      ticker, cik: filing.cik, accession: filing.accession, formType, filedDate: filing.filed_date,
      status: 'failed', errorMessage: e.message,
      extractionTimeMs: Date.now() - startTime, batchId, batchSequence,
    });
    console.log(`  ${ticker}: FAILED — ${e.message}`);
    return { ticker, accession: filing.accession, status: 'failed', error: e.message };
  }
}

// ============================================================
// Batch runner — processes in chunks, checkpoints per filing
// ============================================================
async function runBatch(filings, formType, { batchSize = 50, generateStaticHtml = true } = {}) {
  const batchId = randomUUID();
  const total = filings.length;
  console.log(`\n=== Batch ${batchId.substring(0, 8)} ===`);
  console.log(`${total} ${formType} filings to process (checkpoint per filing)\n`);

  let success = 0, failed = 0, warnings = 0, skipped = 0;
  let totalWords = 0;
  const needsReview = [];
  const startTime = Date.now();

  for (let i = 0; i < total; i++) {
    const t = filings[i];
    try {
      const result = await pullFiling(t.ticker, formType, { batchId, batchSequence: i + 1, generateStaticHtml });
      if (!result) { skipped++; continue; }
      if (result.status === 'skipped') { skipped++; continue; }
      if (result.status === 'failed') { failed++; needsReview.push(`${t.ticker} (${result.accession}): ${result.error || 'failed'}`); continue; }
      if (result.status === 'quality_warning') { warnings++; needsReview.push(`${t.ticker} (${result.accession}): quality flags`); }
      success++;
      totalWords += result.wordCount || 0;
    } catch (e) {
      failed++;
      needsReview.push(`${t.ticker}: ${e.message}`);
    }

    // Progress checkpoint every 25 filings
    if ((i + 1) % 25 === 0) {
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
      console.log(`\n  --- Progress: ${i + 1}/${total} (${success} ok, ${failed} fail, ${skipped} skip) ${elapsed}s ---\n`);
    }
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n=== Batch ${batchId.substring(0, 8)} Complete ===`);
  console.log(`Total: ${total} | Success: ${success} | Failed: ${failed} | Warnings: ${warnings} | Skipped: ${skipped}`);
  console.log(`Words extracted: ${totalWords.toLocaleString()} | Avg: ${success > 0 ? Math.round(totalWords / success).toLocaleString() : 0}/filing`);
  console.log(`Time: ${elapsed}s | Rate: ${(success / (parseFloat(elapsed) || 1)).toFixed(1)} filings/sec`);
  if (needsReview.length > 0) {
    console.log(`\nNeeds review:`);
    for (const r of needsReview) console.log(`  ${r}`);
  }
}

// ============================================================
// Verify stored filings
// ============================================================
function runVerify() {
  const filings = db.prepare("SELECT accession, markdown_path, markdown_hash, markdown_words, form_type FROM filings WHERE markdown_path IS NOT NULL").all();
  console.log(`\nVerifying ${filings.length} converted filings...\n`);

  let pass = 0, fail = 0;
  for (const f of filings) {
    if (!f.markdown_path || !existsSync(f.markdown_path)) {
      console.log(`  ${f.accession}: FILE MISSING at ${f.markdown_path}`);
      fail++;
      continue;
    }
    const content = readFileSync(f.markdown_path, 'utf-8');
    const hash = verifyHash(content, f.markdown_hash);
    const words = content.split(/\s+/).length;
    const wordDiff = Math.abs(words - (f.markdown_words || 0));

    if (!hash.match) {
      console.log(`  ${f.accession}: HASH MISMATCH (stored: ${f.markdown_hash?.substring(0, 16)}, computed: ${hash.computed.substring(0, 16)})`);
      fail++;
    } else if (wordDiff > 10) {
      console.log(`  ${f.accession}: WORD COUNT DRIFT (stored: ${f.markdown_words}, actual: ${words})`);
      fail++;
    } else {
      pass++;
    }
  }
  console.log(`\nVerification: ${pass} pass, ${fail} fail out of ${filings.length}`);
}

// ============================================================
// Audit report
// ============================================================
function runReport() {
  const total = db.prepare('SELECT COUNT(*) as n FROM filing_extraction_log').get().n;
  const byStatus = db.prepare('SELECT status, COUNT(*) as n FROM filing_extraction_log GROUP BY status ORDER BY n DESC').all();
  const avgWords = db.prepare("SELECT AVG(word_count) as avg FROM filing_extraction_log WHERE status = 'success'").get().avg;
  const avgXbrl = db.prepare("SELECT AVG(xbrl_residue_score) as avg FROM filing_extraction_log WHERE status IN ('success', 'quality_warning')").get().avg;
  const avgSections = db.prepare("SELECT AVG(section_coverage_score) as avg FROM filing_extraction_log WHERE status IN ('success', 'quality_warning')").get().avg;
  const recentBatch = db.prepare('SELECT batch_id, COUNT(*) as n, MIN(created_at) as started, MAX(created_at) as ended FROM filing_extraction_log WHERE batch_id IS NOT NULL GROUP BY batch_id ORDER BY started DESC LIMIT 5').all();

  console.log(`\n=== Filing Extraction Audit Report ===`);
  console.log(`Total extractions logged: ${total}`);
  for (const s of byStatus) console.log(`  ${s.status}: ${s.n}`);
  console.log(`\nAvg word count: ${Math.round(avgWords || 0).toLocaleString()}`);
  console.log(`Avg XBRL residue score: ${(avgXbrl || 0).toFixed(1)}/100`);
  console.log(`Avg section coverage: ${(avgSections || 0).toFixed(1)}%`);

  if (recentBatch.length > 0) {
    console.log(`\nRecent batches:`);
    for (const b of recentBatch) console.log(`  ${b.batch_id?.substring(0, 8)} — ${b.n} filings, ${b.started} to ${b.ended}`);
  }

  const warnings = db.prepare("SELECT ticker, accession, quality_flags FROM filing_extraction_log WHERE status = 'quality_warning' ORDER BY created_at DESC LIMIT 20").all();
  if (warnings.length > 0) {
    console.log(`\nQuality warnings (recent):`);
    for (const w of warnings) console.log(`  ${w.ticker} ${w.accession}: ${w.quality_flags}`);
  }
}

// ============================================================
// Quality check mode — extract N filings with detailed report
// ============================================================
async function runQualityCheck(count) {
  const tickers = db.prepare(`
    SELECT DISTINCT c.ticker FROM companies c
    JOIN filings f ON c.cik = f.cik AND f.form_type = '10-K'
    WHERE c.ticker IS NOT NULL AND f.markdown_words IS NULL
    ORDER BY RANDOM() LIMIT ?
  `).all(count);

  console.log(`\n=== Quality Check: ${tickers.length} filings ===\n`);
  await runBatch(tickers, '10-K');

  // Now show detailed quality for all converted
  const results = db.prepare(`
    SELECT ticker, accession, word_count, xbrl_residue_score, section_coverage_score,
           table_count, sections_missing, quality_flags, status
    FROM filing_extraction_log WHERE batch_id = (SELECT batch_id FROM filing_extraction_log ORDER BY created_at DESC LIMIT 1)
    ORDER BY ticker
  `).all();

  console.log(`\n=== Quality Detail ===`);
  console.log(`${'Ticker'.padEnd(8)} ${'Words'.padStart(8)} ${'XBRL'.padStart(5)} ${'Sect%'.padStart(6)} ${'Tables'.padStart(7)} Status`);
  console.log('-'.repeat(60));
  for (const r of results) {
    console.log(`${(r.ticker || '').padEnd(8)} ${(r.word_count || 0).toLocaleString().padStart(8)} ${(r.xbrl_residue_score || 0).toString().padStart(5)} ${(r.section_coverage_score || 0).toString().padStart(5)}% ${(r.table_count || 0).toString().padStart(7)} ${r.status}`);
  }
}

// ============================================================
// Status
// ============================================================
function showStatus() {
  const formTypes = ['10-K', '10-Q', '8-K'];
  console.log('\n=== Filing Extraction Coverage ===\n');
  for (const ft of formTypes) {
    const total = db.prepare('SELECT COUNT(*) as n FROM filings WHERE form_type = ?').get(ft).n;
    const converted = db.prepare('SELECT COUNT(*) as n FROM filings WHERE form_type = ? AND markdown_words IS NOT NULL').get(ft).n;
    const words = db.prepare('SELECT COALESCE(SUM(markdown_words), 0) as n FROM filings WHERE form_type = ? AND markdown_words IS NOT NULL').get(ft).n;
    console.log(`${ft}: ${converted.toLocaleString()} / ${total.toLocaleString()} converted (${words.toLocaleString()} words)`);
  }
  const logged = db.prepare('SELECT COUNT(*) as n FROM filing_extraction_log').get().n;
  const failures = db.prepare("SELECT COUNT(*) as n FROM filing_extraction_log WHERE status = 'failed'").get().n;
  const warnings = db.prepare("SELECT COUNT(*) as n FROM filing_extraction_log WHERE status = 'quality_warning'").get().n;
  console.log(`\nExtraction log: ${logged} entries (${failures} failures, ${warnings} quality warnings)`);
}

// ============================================================
// Main
// ============================================================
const args = process.argv.slice(2);

if (args[0] === '--status') {
  showStatus();

} else if (args[0] === '--quality-check') {
  const count = parseInt(args[1]) || 25;
  await runQualityCheck(count);

} else if (args[0] === '--verify') {
  runVerify();

} else if (args[0] === '--report') {
  runReport();

} else if (args[0] === '--batch') {
  const limit = parseInt(args[1]) || 50;
  const formIdx = args.indexOf('--form');
  const formType = formIdx >= 0 ? args[formIdx + 1] : args.includes('--10q') ? '10-Q' : args.includes('--8k') ? '8-K' : '10-K';
  const tickers = db.prepare(`
    SELECT DISTINCT c.ticker FROM companies c
    JOIN filings f ON c.cik = f.cik AND f.form_type = ?
    WHERE c.ticker IS NOT NULL AND f.markdown_words IS NULL
    ORDER BY c.ticker LIMIT ?
  `).all(formType, limit);
  await runBatch(tickers, formType, { generateStaticHtml: false });

} else if (args[0] === '--all' || args[0] === '--all-10k' || args[0] === '--all-10q' || args[0] === '--all-8k') {
  const formIdx = args.indexOf('--form');
  const batchSize = parseInt(args.find(a => a.startsWith('--batch-size'))?.split('=')[1] || args[args.indexOf('--batch-size') + 1]) || 100;

  // If --all with no specific form, process ALL form types sequentially
  const formTypes = formIdx >= 0 ? [args[formIdx + 1]]
    : args[0] === '--all-10q' ? ['10-Q']
    : args[0] === '--all-8k' ? ['8-K']
    : args[0] === '--all-10k' ? ['10-K']
    : ['DEF 14A', '20-F', '10-K', '10-Q', '8-K', 'S-1', 'S-1/A', '10-K/A', '8-K/A', '10-Q/A', 'S-3', '6-K'];

  for (const formType of formTypes) {
    const tickers = db.prepare(`
      SELECT DISTINCT c.ticker FROM companies c
      JOIN filings f ON c.cik = f.cik AND f.form_type = ?
      WHERE c.ticker IS NOT NULL AND f.markdown_words IS NULL
      ORDER BY c.ticker
    `).all(formType);

    if (tickers.length === 0) {
      console.log(`\n${formType}: nothing to extract`);
      continue;
    }

    console.log(`\n=== ${formType}: ${tickers.length} companies to process ===`);
    for (let i = 0; i < tickers.length; i += batchSize) {
      const chunk = tickers.slice(i, i + batchSize);
      console.log(`\n--- ${formType} chunk ${Math.floor(i / batchSize) + 1}/${Math.ceil(tickers.length / batchSize)} (${chunk.length} filings) ---`);
      await runBatch(chunk, formType, { batchSize, generateStaticHtml: false });
    }
  }

} else {
  // Single ticker
  const ticker = (args[0] || 'NVDA').toUpperCase();
  const formType = args.includes('--10q') ? '10-Q' : args.includes('--8k') ? '8-K' : '10-K';
  const result = await pullFiling(ticker, formType);
  if (result?.quality) {
    console.log(`\n  Quality: XBRL=${result.quality.xbrlScore}, Sections=${result.quality.sectionCoverage}%, Tables=${result.quality.tableCount}`);
    if (result.quality.flags.length > 0) console.log(`  Flags: ${result.quality.flags.join(', ')}`);
  }
}
