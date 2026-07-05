/**
 * Filing Quality Module — Pure functions for verifying extracted filing markdown.
 * No database access, no side effects. Importable by filing-puller and verify scripts.
 */
import { createHash } from 'crypto';

// ============================================================
// XBRL Residue Detection
// Score 0-100: 0 = clean, 100 = heavily contaminated
// ============================================================
export function measureXbrlResidue(md) {
  const patterns = [
    { name: 'cik_date', regex: /\b\d{10}[a-z]/g },           // CIK followed by text (XBRL context)
    { name: 'xbrl_ns', regex: /\b(xbrli?|ix):/gi },           // XBRL namespace prefixes
    { name: 'member_ref', regex: /[A-Z][a-z]+Member\b/g },    // XBRL member references
    { name: 'xbrl_type', regex: /\b(iso4217|xbrli|P\dY)\b/g },// XBRL type declarations
    { name: 'hidden_block', regex: /display\s*:\s*none/gi },   // Hidden div remnants
    { name: 'ix_tag', regex: /<\/?ix:/gi },                    // Actual XBRL tags still present
  ];

  let totalMatches = 0;
  const details = {};

  for (const p of patterns) {
    const matches = md.match(p.regex);
    const count = matches ? matches.length : 0;
    details[p.name] = count;
    totalMatches += count;
  }

  // Score: 0-5 matches = 0-2, 5-50 = 5-30, 50-200 = 30-70, 200+ = 70-100
  let score;
  if (totalMatches <= 5) score = Math.round(totalMatches * 0.4);
  else if (totalMatches <= 50) score = Math.round(5 + (totalMatches - 5) * 0.56);
  else if (totalMatches <= 200) score = Math.round(30 + (totalMatches - 50) * 0.27);
  else score = Math.min(100, Math.round(70 + (totalMatches - 200) * 0.1));

  return { score, totalMatches, details };
}

// ============================================================
// Section Detection
// ============================================================
const SECTIONS_10K = [
  { id: 'item1', label: 'Item 1 - Business', pattern: /Item\s+1[\.\s]+\s*Business/i },
  { id: 'item1a', label: 'Item 1A - Risk Factors', pattern: /Item\s+1A[\.\s]+\s*Risk\s+Factors/i },
  { id: 'item7', label: 'Item 7 - MD&A', pattern: /Item\s+7[\.\s].*(?:Management|Discussion|Analysis)/i },
  { id: 'item7a', label: 'Item 7A - Market Risk', pattern: /Item\s+7A[\.\s].*(?:Quantitative|Market\s+Risk)/i },
  { id: 'item8', label: 'Item 8 - Financial Statements', pattern: /Item\s+8[\.\s].*Financial\s+Statements/i },
];

const SECTIONS_10Q = [
  { id: 'item1', label: 'Item 1 - Financial Statements', pattern: /Item\s+1[\.\s]+.*Financial/i },
  { id: 'item2', label: 'Item 2 - MD&A', pattern: /Item\s+2[\.\s]+.*(?:Management|Discussion|Analysis)/i },
  { id: 'item3', label: 'Item 3 - Market Risk', pattern: /Item\s+3[\.\s]+.*(?:Quantitative|Market\s+Risk)/i },
  { id: 'item4', label: 'Item 4 - Controls', pattern: /Item\s+4[\.\s]+.*Controls/i },
];

export function detectSections(md, formType = '10-K') {
  const sections = formType === '10-Q' ? SECTIONS_10Q : SECTIONS_10K;
  const found = [];
  const missing = [];

  for (const s of sections) {
    if (s.pattern.test(md)) {
      found.push(s.id);
    } else {
      missing.push(s.id);
    }
  }

  const coverageScore = Math.round((found.length / sections.length) * 100);
  return { found, missing, coverageScore, total: sections.length };
}

// ============================================================
// Table Detection
// ============================================================
export function countTables(md) {
  const lines = md.split('\n');
  let tableCount = 0;
  let totalRows = 0;
  let inTable = false;
  let currentTableCols = 0;
  let colCounts = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      if (!inTable) {
        inTable = true;
        tableCount++;
      }
      totalRows++;
      const cols = trimmed.split('|').length - 2; // subtract leading and trailing empty
      if (cols > 0) colCounts.push(cols);
    } else {
      inTable = false;
    }
  }

  const avgColumns = colCounts.length > 0 ? Math.round(colCounts.reduce((a, b) => a + b, 0) / colCounts.length) : 0;
  return { tableCount, totalRows, avgColumns };
}

// ============================================================
// Word Count Validation
// ============================================================
export function validateWordCount(wordCount, formType = '10-K') {
  if (formType === '10-K') {
    if (wordCount < 5000) return { status: 'fail', message: `Only ${wordCount} words — likely extraction failure (expected 30K-80K for 10-K)` };
    if (wordCount < 15000) return { status: 'warning', message: `${wordCount} words — unusually short for a 10-K (expected 30K-80K)` };
    if (wordCount > 150000) return { status: 'warning', message: `${wordCount} words — unusually long, may contain XBRL residue or extra documents` };
    return { status: 'pass', message: `${wordCount} words` };
  } else {
    if (wordCount < 3000) return { status: 'fail', message: `Only ${wordCount} words — likely extraction failure (expected 15K-40K for 10-Q)` };
    if (wordCount < 8000) return { status: 'warning', message: `${wordCount} words — unusually short for a 10-Q` };
    if (wordCount > 80000) return { status: 'warning', message: `${wordCount} words — unusually long for a 10-Q` };
    return { status: 'pass', message: `${wordCount} words` };
  }
}

// ============================================================
// Hash Verification
// ============================================================
export function verifyHash(content, storedHash) {
  const computed = createHash('sha256').update(content).digest('hex');
  return { match: computed === storedHash, computed, stored: storedHash };
}

// ============================================================
// Composite Quality Report
// ============================================================
export function computeQualityReport(md, formType = '10-K') {
  const wordCount = md.split(/\s+/).length;
  const wordCheck = validateWordCount(wordCount, formType);
  const xbrl = measureXbrlResidue(md);
  const sections = detectSections(md, formType);
  const tables = countTables(md);

  const flags = [];
  if (wordCheck.status === 'fail') flags.push('word_count_fail');
  if (wordCheck.status === 'warning') flags.push('word_count_warning');
  if (xbrl.score > 50) flags.push('xbrl_residue_high');
  else if (xbrl.score > 10) flags.push('xbrl_residue_moderate');
  if (sections.coverageScore < 40) flags.push('sections_coverage_low');
  else if (sections.coverageScore < 80) flags.push('sections_coverage_moderate');
  if (sections.missing.length > 0) {
    for (const m of sections.missing) flags.push(`missing_${m}`);
  }
  if (tables.tableCount === 0) flags.push('no_tables_detected');

  let overallStatus = 'pass';
  if (flags.some(f => f.includes('fail') || f === 'xbrl_residue_high' || f === 'sections_coverage_low')) {
    overallStatus = 'fail';
  } else if (flags.length > 0) {
    overallStatus = 'warning';
  }

  return {
    wordCount,
    wordCountStatus: wordCheck,
    xbrlScore: xbrl.score,
    xbrlDetails: xbrl.details,
    xbrlMatches: xbrl.totalMatches,
    sectionCoverage: sections.coverageScore,
    sectionsFound: sections.found,
    sectionsMissing: sections.missing,
    tableCount: tables.tableCount,
    tableRows: tables.totalRows,
    overallStatus,
    flags,
  };
}
