/**
 * Brand Colors — Hardcoded brand data for top companies.
 * Populates ticker_details.brand_colors column.
 * AI agents use these for report styling and visual presentation.
 */
import db from './db.js';

// Top 50 companies — well-known, stable brand colors
const KNOWN_BRAND_COLORS = {
  AAPL:  { primary: '#000000', secondary: '#F5F5F7', text: '#1D1D1F' },
  ABNB:  { primary: '#FF5A5F', secondary: '#484848', text: '#FFFFFF' },
  ADBE:  { primary: '#FF0000', secondary: '#2C2C2C', text: '#FFFFFF' },
  AMD:   { primary: '#ED1C24', secondary: '#000000', text: '#FFFFFF' },
  AMZN:  { primary: '#FF9900', secondary: '#232F3E', text: '#FFFFFF' },
  AVGO:  { primary: '#CC092F', secondary: '#1A1A1A', text: '#FFFFFF' },
  BA:    { primary: '#0033A0', secondary: '#FFFFFF', text: '#0033A0' },
  BAC:   { primary: '#012169', secondary: '#DC143C', text: '#FFFFFF' },
  BRK:   { primary: '#330072', secondary: '#FFFFFF', text: '#330072' },
  CAT:   { primary: '#FFCD11', secondary: '#000000', text: '#000000' },
  COIN:  { primary: '#0052FF', secondary: '#FFFFFF', text: '#050F19' },
  CRM:   { primary: '#00A1E0', secondary: '#032D60', text: '#FFFFFF' },
  CSCO:  { primary: '#049FD9', secondary: '#1A1A1A', text: '#FFFFFF' },
  CVX:   { primary: '#0066B2', secondary: '#D22730', text: '#FFFFFF' },
  DIS:   { primary: '#113CCF', secondary: '#000000', text: '#FFFFFF' },
  GOOG:  { primary: '#4285F4', secondary: '#34A853', accent: '#EA4335', text: '#202124' },
  GOOGL: { primary: '#4285F4', secondary: '#34A853', accent: '#EA4335', text: '#202124' },
  GS:    { primary: '#7399C6', secondary: '#1A1A1A', text: '#FFFFFF' },
  HD:    { primary: '#F96302', secondary: '#000000', text: '#FFFFFF' },
  IBM:   { primary: '#0530AD', secondary: '#FFFFFF', text: '#161616' },
  INTC:  { primary: '#0071C5', secondary: '#1A1A1A', text: '#FFFFFF' },
  JNJ:   { primary: '#D51900', secondary: '#FFFFFF', text: '#212121' },
  JPM:   { primary: '#003087', secondary: '#FFFFFF', text: '#003087' },
  KO:    { primary: '#F40009', secondary: '#FFFFFF', text: '#000000' },
  LLY:   { primary: '#D52B1E', secondary: '#FFFFFF', text: '#1A1A1A' },
  MA:    { primary: '#FF5F00', secondary: '#EB001B', text: '#1A1F71' },
  META:  { primary: '#0668E1', secondary: '#F0F2F5', text: '#1C1E21' },
  MRK:   { primary: '#009A9A', secondary: '#FFFFFF', text: '#1A1A1A' },
  MSFT:  { primary: '#00A4EF', secondary: '#737373', text: '#FFFFFF' },
  NFLX:  { primary: '#E50914', secondary: '#141414', text: '#FFFFFF' },
  NKE:   { primary: '#111111', secondary: '#FFFFFF', text: '#111111' },
  NVDA:  { primary: '#76B900', secondary: '#1A1A2E', text: '#FFFFFF' },
  ORCL:  { primary: '#F80000', secondary: '#1A1A1A', text: '#FFFFFF' },
  PEP:   { primary: '#004B93', secondary: '#C4122F', text: '#FFFFFF' },
  PFE:   { primary: '#0093D0', secondary: '#FFFFFF', text: '#1A1A1A' },
  PG:    { primary: '#003DA5', secondary: '#FFFFFF', text: '#003DA5' },
  PYPL:  { primary: '#003087', secondary: '#009CDE', text: '#FFFFFF' },
  QCOM:  { primary: '#3253DC', secondary: '#1A1A1A', text: '#FFFFFF' },
  SHOP:  { primary: '#96BF48', secondary: '#2A2725', text: '#FFFFFF' },
  TSLA:  { primary: '#CC0000', secondary: '#000000', text: '#FFFFFF' },
  UNH:   { primary: '#002677', secondary: '#FFFFFF', text: '#002677' },
  V:     { primary: '#1A1F71', secondary: '#F7B600', text: '#FFFFFF' },
  VZ:    { primary: '#CD040B', secondary: '#000000', text: '#FFFFFF' },
  WAVX:  { primary: '#0066CC', secondary: '#1A1A1A', text: '#FFFFFF' },
  WMT:   { primary: '#0071CE', secondary: '#FFC220', text: '#FFFFFF' },
  XOM:   { primary: '#ED1B2F', secondary: '#0A3D62', text: '#FFFFFF' },
};

// Ensure column exists
try { db.exec('ALTER TABLE ticker_details ADD COLUMN brand_colors TEXT'); } catch (e) { /* exists */ }

/**
 * Populate brand_colors in ticker_details for known companies.
 */
export function populateBrandColors() {
  const stmt = db.prepare('UPDATE ticker_details SET brand_colors = ? WHERE UPPER(ticker) = ?');
  let updated = 0;
  for (const [ticker, colors] of Object.entries(KNOWN_BRAND_COLORS)) {
    const result = stmt.run(JSON.stringify(colors), ticker);
    if (result.changes > 0) updated++;
  }
  return updated;
}

/**
 * Get brand data for a ticker — logo, icon, colors.
 */
export function getBrandData(ticker) {
  const row = db.prepare('SELECT logo_url, icon_url, brand_colors FROM ticker_details WHERE UPPER(ticker) = ?').get(ticker.toUpperCase());
  if (!row) return null;
  let colors = null;
  try { colors = JSON.parse(row.brand_colors); } catch (e) { /* no colors */ }
  // Fall back to hardcoded if DB doesn't have it
  if (!colors) colors = KNOWN_BRAND_COLORS[ticker.toUpperCase()] || null;
  return {
    logoUrl: row.logo_url || null,
    iconUrl: row.icon_url || null,
    colors,
  };
}

// CLI: populate brand colors
if (process.argv[1]?.endsWith('brand-colors.js')) {
  const updated = populateBrandColors();
  console.log(`Brand colors populated: ${updated} companies updated`);
  console.log(`Known brands: ${Object.keys(KNOWN_BRAND_COLORS).length}`);
}

export { KNOWN_BRAND_COLORS };
