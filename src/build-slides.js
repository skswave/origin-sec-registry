/**
 * build-slides.js — Generate Origin IR for AI PowerPoint deck
 * Uses pptxgenjs to create a professional .pptx file
 *
 * Usage: node src/build-slides.js
 * Output: docs/Origin-IR-for-AI.pptx
 */
import PptxGenJS from 'pptxgenjs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT = join(__dirname, '..', 'docs', 'Origin-IR-for-AI.pptx');

const pptx = new PptxGenJS();

// ============================================================
// Theme
// ============================================================
const DARK_BG = '0F1117';
const CARD_BG = '161B22';
const BLUE = '58A6FF';
const GREEN = '56D364';
const ORANGE = 'F0883E';
const RED = 'F85149';
const WHITE = 'F0F6FC';
const GRAY = '8B949E';
const BORDER = '30363D';

pptx.author = 'Rootz Corp';
pptx.company = 'Rootz Corp';
pptx.subject = 'Origin IR for AI';
pptx.title = 'Origin — AI Visibility for Investor Relations';

pptx.defineSlideMaster({
  title: 'ORIGIN_DARK',
  background: { color: DARK_BG },
  objects: [
    { text: { text: 'origin.rootz.global', options: { x: 0.5, y: 6.8, w: 4, h: 0.3, fontSize: 8, color: GRAY, fontFace: 'Arial' } } },
    { text: { text: 'CONFIDENTIAL', options: { x: 7.5, y: 6.8, w: 2, h: 0.3, fontSize: 8, color: GRAY, fontFace: 'Arial', align: 'right' } } },
  ],
});

function addTitle(slide, title, subtitle) {
  slide.addText(title, { x: 0.5, y: 0.3, w: 9, h: 0.6, fontSize: 24, fontFace: 'Arial', bold: true, color: WHITE });
  if (subtitle) {
    slide.addText(subtitle, { x: 0.5, y: 0.9, w: 9, h: 0.4, fontSize: 13, fontFace: 'Arial', color: GRAY });
  }
}

function addBullets(slide, items, opts = {}) {
  const textItems = items.map(item => ({
    text: item,
    options: { fontSize: opts.fontSize || 14, fontFace: 'Arial', color: opts.color || 'C9D1D9', bullet: { code: '2022', color: BLUE }, paraSpaceAfter: 6 },
  }));
  slide.addText(textItems, { x: opts.x || 0.5, y: opts.y || 1.5, w: opts.w || 9, h: opts.h || 4.5, valign: 'top' });
}

// ============================================================
// Slide 1: Title
// ============================================================
let slide = pptx.addSlide({ masterName: 'ORIGIN_DARK' });
slide.addText('Origin', { x: 0.5, y: 1.5, w: 9, h: 1.0, fontSize: 48, fontFace: 'Arial', bold: true, color: BLUE, align: 'center' });
slide.addText('AI Visibility for Investor Relations', { x: 0.5, y: 2.5, w: 9, h: 0.6, fontSize: 22, fontFace: 'Arial', color: WHITE, align: 'center' });
slide.addText('Your investors have AI assistants.\nDo those assistants read YOUR version of the story?', {
  x: 1.5, y: 3.5, w: 7, h: 1.0, fontSize: 14, fontFace: 'Arial', color: GRAY, align: 'center', italic: true,
});
slide.addText('origin.rootz.global', { x: 0.5, y: 5.5, w: 9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: BLUE, align: 'center' });
slide.addText('Rootz Corp  |  discover@rootz.global', { x: 0.5, y: 5.9, w: 9, h: 0.4, fontSize: 11, fontFace: 'Arial', color: GRAY, align: 'center' });

// ============================================================
// Slide 2: The Shift
// ============================================================
slide = pptx.addSlide({ masterName: 'ORIGIN_DARK' });
addTitle(slide, 'The Shift', 'AI investor assistants are the fastest-growing audience for your data');

// Stats boxes
const agents = [
  { label: 'GPT', val: '74K', color: GREEN },
  { label: 'Claude', val: '63K', color: BLUE },
  { label: 'Gemini', val: '12K', color: ORANGE },
  { label: 'Perplexity', val: '6K', color: RED },
  { label: 'Total', val: '233K+', color: WHITE },
];

agents.forEach((a, i) => {
  const x = 0.5 + i * 1.8;
  slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y: 1.6, w: 1.6, h: 1.2, fill: { color: CARD_BG }, line: { color: BORDER, width: 1 }, rectRadius: 0.1 });
  slide.addText(a.val, { x, y: 1.7, w: 1.6, h: 0.6, fontSize: 24, fontFace: 'Arial', bold: true, color: a.color, align: 'center' });
  slide.addText(a.label, { x, y: 2.3, w: 1.6, h: 0.4, fontSize: 11, fontFace: 'Arial', color: GRAY, align: 'center' });
});

addBullets(slide, [
  'Every serious investor now uses AI to research companies',
  '233,000+ queries through Origin last month — zero marketing',
  'AI agents run 24/7, across every time zone, for every fund and retail investor',
  'Your IR team controls the narrative for analysts. Who controls it for AI?',
], { y: 3.2, h: 3.0 });

// ============================================================
// Slide 3: The Problem
// ============================================================
slide = pptx.addSlide({ masterName: 'ORIGIN_DARK' });
addTitle(slide, 'The Problem', 'Your IR site works beautifully for humans. AI has to work much harder.');

// Comparison table
const tableRows = [
  [{ text: '', options: { fill: { color: CARD_BG } } }, { text: 'Scraping IR Site', options: { bold: true, fill: { color: CARD_BG }, color: ORANGE } }, { text: 'Using Origin', options: { bold: true, fill: { color: CARD_BG }, color: GREEN } }],
  [{ text: 'Tokens consumed' }, { text: '~130,000', options: { color: ORANGE } }, { text: '~2,000', options: { color: GREEN } }],
  [{ text: 'Time to answer' }, { text: '45-90 seconds', options: { color: ORANGE } }, { text: '2-4 seconds', options: { color: GREEN } }],
  [{ text: 'Provenance' }, { text: 'None', options: { color: RED } }, { text: 'Chain to SEC.gov', options: { color: GREEN } }],
  [{ text: 'IR team visibility' }, { text: 'None', options: { color: RED } }, { text: 'Full analytics', options: { color: GREEN } }],
  [{ text: 'Cost to AI provider' }, { text: '~$0.13/query', options: { color: ORANGE } }, { text: '~$0.002/query', options: { color: GREEN } }],
];

slide.addTable(tableRows, {
  x: 0.5, y: 1.6, w: 9, h: 3.5,
  fontSize: 13, fontFace: 'Arial', color: 'C9D1D9',
  border: { type: 'solid', pt: 0.5, color: BORDER },
  rowH: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
  colW: [2.5, 3.25, 3.25],
  align: 'center',
  valign: 'middle',
});

slide.addText('AI agents are economically rational — they prefer the cheaper, verified source.', {
  x: 0.5, y: 5.4, w: 9, h: 0.5, fontSize: 13, fontFace: 'Arial', color: GRAY, italic: true, align: 'center',
});

// ============================================================
// Slide 4: What Origin Does
// ============================================================
slide = pptx.addSlide({ masterName: 'ORIGIN_DARK' });
addTitle(slide, 'What Origin Does', 'We make SEC filings easy for AI. Then we show you who\'s reading them.');

const assets = [
  ['Companies indexed', '8,062'],
  ['AI-extracted profiles', '5,392'],
  ['Filing signals detected', '112,610'],
  ['Earnings transcripts', '2,396'],
  ['SEC filings indexed', '1,191,000'],
  ['AI queries processed', '233,000+'],
];

assets.forEach((a, i) => {
  const row = Math.floor(i / 3);
  const col = i % 3;
  const x = 0.5 + col * 3.1;
  const y = 1.6 + row * 1.4;
  slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y, w: 2.9, h: 1.2, fill: { color: CARD_BG }, line: { color: BORDER, width: 1 }, rectRadius: 0.1 });
  slide.addText(a[1], { x, y: y + 0.1, w: 2.9, h: 0.5, fontSize: 20, fontFace: 'Arial', bold: true, color: BLUE, align: 'center' });
  slide.addText(a[0], { x, y: y + 0.6, w: 2.9, h: 0.4, fontSize: 10, fontFace: 'Arial', color: GRAY, align: 'center' });
});

slide.addText('"Data with origin is more trustworthy than data without origin."', {
  x: 0.5, y: 5.0, w: 9, h: 0.5, fontSize: 14, fontFace: 'Arial', color: BLUE, italic: true, align: 'center',
});

// ============================================================
// Slide 5: Integration
// ============================================================
slide = pptx.addSlide({ masterName: 'ORIGIN_DARK' });
addTitle(slide, 'The Integration Is Trivial', '30 minutes. No technology changes. No developers needed.');

const steps = [
  { num: '1', title: 'Add 2 links to your IR page', detail: 'Points to your Origin profile and AI visibility scanner', time: '5 min' },
  { num: '2', title: 'Add a .well-known/ai file', detail: 'One JSON file — tells AI agents where verified data lives', time: '10 min' },
  { num: '3', title: 'We create your Origin Skill', detail: 'Structured guide that teaches any AI how to research your company', time: 'Included' },
];

steps.forEach((s, i) => {
  const y = 1.6 + i * 1.5;
  // Number circle
  slide.addShape(pptx.shapes.OVAL, { x: 0.7, y: y + 0.1, w: 0.7, h: 0.7, fill: { color: BLUE } });
  slide.addText(s.num, { x: 0.7, y: y + 0.1, w: 0.7, h: 0.7, fontSize: 20, fontFace: 'Arial', bold: true, color: DARK_BG, align: 'center', valign: 'middle' });
  // Text
  slide.addText(s.title, { x: 1.7, y, w: 5.5, h: 0.4, fontSize: 16, fontFace: 'Arial', bold: true, color: WHITE });
  slide.addText(s.detail, { x: 1.7, y: y + 0.4, w: 5.5, h: 0.35, fontSize: 12, fontFace: 'Arial', color: GRAY });
  // Time badge
  slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x: 7.8, y: y + 0.1, w: 1.5, h: 0.5, fill: { color: CARD_BG }, line: { color: GREEN, width: 1 }, rectRadius: 0.1 });
  slide.addText(s.time, { x: 7.8, y: y + 0.1, w: 1.5, h: 0.5, fontSize: 11, fontFace: 'Arial', color: GREEN, align: 'center', valign: 'middle' });
});

slide.addText('Your IR site stays exactly as it is. We do the work.', {
  x: 0.5, y: 5.8, w: 9, h: 0.4, fontSize: 14, fontFace: 'Arial', color: WHITE, italic: true, align: 'center',
});

// ============================================================
// Slide 6: What You Get
// ============================================================
slide = pptx.addSlide({ masterName: 'ORIGIN_DARK' });
addTitle(slide, 'What You Get', 'AI visibility you can\'t get anywhere else');

const features = [
  ['AI Traffic Dashboard', 'Which AI agents query your data, what they ask, peer comparison'],
  ['Origin Chain', 'Every fact cryptographically signed back to your SEC filings'],
  ['Filing Signals', '8 signal types from your 10-K, transparent methodology'],
  ['AI Roadshows', 'Your thesis in a format every AI can verify — always live'],
  ['Origin Skill', 'A guide that teaches any AI how to research your company'],
  ['Scanner Page', 'Live AI readiness score — the demo that sells itself'],
];

features.forEach((f, i) => {
  const row = Math.floor(i / 2);
  const col = i % 2;
  const x = 0.5 + col * 4.6;
  const y = 1.5 + row * 1.5;
  slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y, w: 4.4, h: 1.3, fill: { color: CARD_BG }, line: { color: BORDER, width: 1 }, rectRadius: 0.1 });
  slide.addText(f[0], { x: x + 0.2, y: y + 0.1, w: 4, h: 0.4, fontSize: 14, fontFace: 'Arial', bold: true, color: BLUE });
  slide.addText(f[1], { x: x + 0.2, y: y + 0.5, w: 4, h: 0.6, fontSize: 11, fontFace: 'Arial', color: GRAY });
});

// ============================================================
// Slide 7: Signed Output
// ============================================================
slide = pptx.addSlide({ masterName: 'ORIGIN_DARK' });
addTitle(slide, 'The Value of Signed Output', 'In a world of AI noise, signed data is a competitive advantage');

// Chain diagram
const chainSteps = [
  { label: 'SEC.gov PEM\nSignature', color: GREEN },
  { label: 'Origin\nExtraction', color: BLUE },
  { label: 'API\nResponse', color: ORANGE },
  { label: 'AI Output\nVerifiable', color: WHITE },
];

chainSteps.forEach((s, i) => {
  const x = 0.8 + i * 2.3;
  slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y: 1.8, w: 1.8, h: 1.0, fill: { color: CARD_BG }, line: { color: s.color, width: 2 }, rectRadius: 0.1 });
  slide.addText(s.label, { x, y: 1.8, w: 1.8, h: 1.0, fontSize: 11, fontFace: 'Arial', bold: true, color: s.color, align: 'center', valign: 'middle' });
  if (i < 3) {
    slide.addText('→', { x: x + 1.8, y: 1.8, w: 0.5, h: 1.0, fontSize: 24, fontFace: 'Arial', color: GRAY, align: 'center', valign: 'middle' });
  }
});

addBullets(slide, [
  'Every response carries a cryptographic hash chain back to SEC.gov',
  'When AI cites your company, the citation is verifiable — not a hallucination',
  'Built on the same trust architecture as the TPM chip in every computer',
  'Any AI can make a claim. Only Origin-sourced claims can prove where they came from.',
], { y: 3.3, h: 3.0 });

// ============================================================
// Slide 8: Press Release
// ============================================================
slide = pptx.addSlide({ masterName: 'ORIGIN_DARK' });
addTitle(slide, 'The Press Release', 'Every company that joins gets a story');

// Mock headline
slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x: 0.8, y: 1.6, w: 8.4, h: 1.8, fill: { color: CARD_BG }, line: { color: BLUE, width: 1 }, rectRadius: 0.1 });
slide.addText('[Company] Launches AI Visibility\nProgram for Investors', {
  x: 1.0, y: 1.7, w: 8, h: 0.8, fontSize: 20, fontFace: 'Arial', bold: true, color: WHITE, align: 'center',
});
slide.addText('First in [sector] to provide verified, AI-readable investor data\nwith cryptographic provenance to SEC.gov', {
  x: 1.0, y: 2.5, w: 8, h: 0.7, fontSize: 13, fontFace: 'Arial', color: GRAY, italic: true, align: 'center',
});

addBullets(slide, [
  'Positions the company as AI-forward — concrete action, not just talk',
  'Differentiator in earnings calls: "We\'ve implemented AI visibility"',
  'Board-friendly: low cost, low risk, high visibility',
  'Template press release included — ready to customize and distribute',
], { y: 3.8, h: 2.5 });

// ============================================================
// Slide 9: Pricing
// ============================================================
slide = pptx.addSlide({ masterName: 'ORIGIN_DARK' });
addTitle(slide, 'Pricing', 'Less than a single roadshow lunch');

const tiers = [
  { name: 'Essential', cap: 'Under $2B', price: '$5,000/yr', color: GRAY },
  { name: 'Professional', cap: '$2B – $10B', price: '$10,000/yr', color: BLUE },
  { name: 'Enterprise', cap: 'Over $10B', price: '$25,000/yr', color: GREEN },
];

tiers.forEach((t, i) => {
  const x = 0.5 + i * 3.2;
  slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y: 1.6, w: 2.9, h: 2.6, fill: { color: CARD_BG }, line: { color: t.color, width: 2 }, rectRadius: 0.15 });
  slide.addText(t.name, { x, y: 1.7, w: 2.9, h: 0.5, fontSize: 16, fontFace: 'Arial', bold: true, color: t.color, align: 'center' });
  slide.addText(t.cap, { x, y: 2.1, w: 2.9, h: 0.4, fontSize: 10, fontFace: 'Arial', color: GRAY, align: 'center' });
  slide.addText(t.price, { x, y: 2.6, w: 2.9, h: 0.6, fontSize: 26, fontFace: 'Arial', bold: true, color: WHITE, align: 'center' });
  slide.addText('founding price', { x, y: 3.2, w: 2.9, h: 0.3, fontSize: 9, fontFace: 'Arial', color: GRAY, align: 'center' });
});

addBullets(slide, [
  'Founding tier: first 100 companies, price locked for 2 years',
  '90-day money-back guarantee',
  'Compare: Bloomberg Terminal costs $24-32K/year per seat',
  'Price doubles after 100 companies',
], { y: 4.5, h: 2.0, fontSize: 12 });

// ============================================================
// Slide 10: Next Steps
// ============================================================
slide = pptx.addSlide({ masterName: 'ORIGIN_DARK' });
addTitle(slide, 'Next Steps', 'Check any company\'s AI visibility right now');

// Big CTA
slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x: 1.5, y: 1.8, w: 7, h: 1.5, fill: { color: CARD_BG }, line: { color: BLUE, width: 2 }, rectRadius: 0.15 });
slide.addText('origin.rootz.global/ir/TICKER', { x: 1.5, y: 1.9, w: 7, h: 0.7, fontSize: 24, fontFace: 'Arial', bold: true, color: BLUE, align: 'center' });
slide.addText('Free. Instant. No signup required.', { x: 1.5, y: 2.6, w: 7, h: 0.5, fontSize: 14, fontFace: 'Arial', color: GRAY, align: 'center' });

const nextSteps = [
  '1.  Visit the scanner — check any company\'s AI readiness',
  '2.  Share the results with your client\'s IR team',
  '3.  Contact us at discover@rootz.global',
];
nextSteps.forEach((s, i) => {
  slide.addText(s, { x: 2, y: 3.6 + i * 0.6, w: 6, h: 0.5, fontSize: 15, fontFace: 'Arial', color: 'C9D1D9' });
});

slide.addText('"The AI agents are already researching your clients.\nThe question is whether they read the verified version."', {
  x: 1, y: 5.2, w: 8, h: 0.8, fontSize: 13, fontFace: 'Arial', color: GRAY, italic: true, align: 'center',
});

slide.addText('Steven Sprague, Founder  |  discover@rootz.global  |  origin.rootz.global', {
  x: 0.5, y: 6.2, w: 9, h: 0.4, fontSize: 11, fontFace: 'Arial', color: BLUE, align: 'center',
});

// ============================================================
// Write file
// ============================================================
pptx.writeFile({ fileName: OUTPUT }).then(() => {
  console.log(`\n  ✓ PowerPoint created: ${OUTPUT}`);
  console.log(`  10 slides, dark theme, ready to present.\n`);
}).catch(err => {
  console.error('Failed:', err);
});
