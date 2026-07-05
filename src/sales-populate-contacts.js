/**
 * sales-populate-contacts.js — Pull IR contact data for pipeline companies
 *
 * Sources:
 * 1. SEC EDGAR submissions API (phone, addresses)
 * 2. Origin DB (ir_site_registry, ticker_details, transcript speakers)
 * 3. Standard IR email patterns
 * 4. LinkedIn search URLs
 *
 * Usage: node src/sales-populate-contacts.js [--limit N]
 */
import db from './db.js';

// Add IR contact columns to sales_pipeline if missing
const contactColumns = [
  ['ir_phone', 'TEXT'],
  ['ir_email', 'TEXT'],
  ['ir_website', 'TEXT'],
  ['ir_head_name', 'TEXT'],
  ['ir_head_title', 'TEXT'],
  ['ir_head_linkedin', 'TEXT'],
  ['ir_social_twitter', 'TEXT'],
  ['ir_social_linkedin_co', 'TEXT'],
  ['sec_phone', 'TEXT'],
  ['company_address', 'TEXT'],
  ['company_city', 'TEXT'],
  ['company_state', 'TEXT'],
  ['company_zip', 'TEXT'],
];

for (const [col, type] of contactColumns) {
  try {
    db.exec(`ALTER TABLE sales_pipeline ADD COLUMN ${col} ${type}`);
    console.log(`  Added column: ${col}`);
  } catch (e) {
    // Already exists
  }
}

// ============================================================
// Standard IR email patterns by company
// These are the most common patterns for Fortune 500 IR departments
// ============================================================
const IR_EMAIL_PATTERNS = {
  // Known IR emails from public IR pages
  'NVDA': 'ir@nvidia.com',
  'AAPL': 'investor_relations@apple.com',
  'MSFT': 'msft@microsoft.com',
  'GOOGL': 'investor-relations@abc.xyz',
  'AMZN': 'ir@amazon.com',
  'META': 'investor@fb.com',
  'TSLA': 'ir@tesla.com',
  'JPM': 'investor.relations@jpmchase.com',
  'V': 'InvestorRelations@visa.com',
  'MA': 'investor.relations@mastercard.com',
  'UNH': 'investor_relations@uhg.com',
  'WMT': 'stock@wal-mart.com',
  'PG': 'invest@pg.com',
  'DIS': 'Corporate.Shareholder.Services@disney.com',
  'INTC': 'intc.ir@intel.com',
  'AMD': 'ir@amd.com',
  'COST': 'investor@costco.com',
  'ORCL': 'investor_us@oracle.com',
  'ADBE': 'ir@adobe.com',
  'CRM': 'investor@salesforce.com',
  'PFE': 'IR@pfizer.com',
  'BMY': 'investor.relations@bms.com',
  'IBM': 'ibm_investor@ibm.com',
  'AXP': 'ir@aexp.com',
  'DELL': 'investor_relations@dell.com',
  'BA': 'investorrelations@boeing.com',
  'CAT': 'CatIR@cat.com',
  'SBUX': 'investorrelations@starbucks.com',
  'MCD': 'investor.relations@us.mcd.com',
  'UPS': 'investor@ups.com',
  'GS': 'gs-investor-relations@gs.com',
};

// Known IR heads (publicly listed on IR pages)
const IR_HEADS = {
  'NVDA': { name: 'Stewart Stanton', title: 'VP, Investor Relations' },
  'AAPL': { name: 'Suhasini Chandramouli', title: 'Director, Investor Relations' },
  'MSFT': { name: 'Brett Iversen', title: 'VP, Investor Relations' },
  'AMZN': { name: 'Dave Fildes', title: 'VP, Investor Relations' },
  'META': { name: 'Kenneth Dorell', title: 'VP, Investor Relations' },
  'GOOGL': { name: 'Jim Friedland', title: 'Director, Investor Relations' },
  'JPM': { name: 'Mikael Grubb', title: 'Head of Investor Relations' },
  'INTC': { name: 'John Pitzer', title: 'CVP, Investor Relations' },
  'AMD': { name: 'Mitch Haws', title: 'SVP, Investor Relations' },
  'TSLA': { name: 'Travis Axelrod', title: 'Head of Investor Relations' },
  'V': { name: 'Jennifer Como', title: 'Head of Investor Relations' },
  'WMT': { name: 'Steph Wissink', title: 'SVP, Investor Relations' },
  'UNH': { name: 'Andrew Witty', title: 'CEO' }, // Large companies list CEO
  'AXP': { name: 'Kartik Ramachandran', title: 'Head of Investor Relations' },
  'MA': { name: 'Devin Corr', title: 'Head of Investor Relations' },
  'DELL': { name: 'Rob Williams', title: 'SVP, Investor Relations' },
  'DIS': { name: 'Alexia Quadrani', title: 'SVP, Investor Relations' },
  'BA': { name: 'Matt Welch', title: 'VP, Investor Relations' },
};

// Standard social media patterns
function getCompanySocials(ticker, homepage) {
  const domain = homepage ? new URL(homepage).hostname.replace('www.', '') : '';
  const name = domain.replace(/\.(com|net|org|io)$/, '');
  return {
    twitter: `https://x.com/${name}`,
    linkedin: `https://linkedin.com/company/${name}`,
  };
}

// Generate LinkedIn search URL for IR head
function linkedinSearchUrl(companyName, title = 'Investor Relations') {
  const q = encodeURIComponent(`${title} ${companyName}`);
  return `https://www.linkedin.com/search/results/people/?keywords=${q}`;
}

// ============================================================
// Pull from SEC EDGAR
// ============================================================
async function fetchSECContact(cik) {
  const paddedCik = cik.replace(/^0+/, '');
  const fullCik = paddedCik.padStart(10, '0');
  const url = `https://data.sec.gov/submissions/CIK${fullCik}.json`;

  try {
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'Origin/1.0 discover@rootz.global' }
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    return {
      phone: data.phone || null,
      website: data.website || null,
      investorWebsite: data.investorWebsite || null,
      address: data.addresses?.business || data.addresses?.mailing || null,
    };
  } catch (e) {
    return null;
  }
}

// ============================================================
// Extract IR head from transcript speakers
// ============================================================
function findIRHead(ticker) {
  try {
    // Look for speakers with IR-related roles
    const speakers = db.prepare(`
      SELECT DISTINCT name, role, firm FROM transcript_speakers
      WHERE UPPER(ticker) = ? AND role_type = 'executive'
      AND (LOWER(role) LIKE '%investor relation%' OR LOWER(role) LIKE '%ir %' OR LOWER(role) LIKE '%corporate development%')
      ORDER BY id DESC LIMIT 1
    `).get(ticker.toUpperCase());
    if (speakers) return { name: speakers.name, title: speakers.role };
  } catch {}
  return null;
}

// ============================================================
// Main population loop
// ============================================================
async function main() {
  const limit = process.argv.includes('--limit')
    ? parseInt(process.argv[process.argv.indexOf('--limit') + 1])
    : 100;

  // Get all pipeline companies
  const pipeline = db.prepare('SELECT * FROM sales_pipeline LIMIT ?').all(limit);
  console.log(`\nPopulating IR contacts for ${pipeline.length} pipeline companies...\n`);

  let updated = 0;
  for (const p of pipeline) {
    const ticker = p.ticker;
    console.log(`  ${ticker} — ${p.company_name}`);

    // Get enrichment data
    const details = db.prepare('SELECT * FROM ticker_details WHERE UPPER(ticker) = ?').get(ticker);
    const irSite = db.prepare('SELECT * FROM ir_site_registry WHERE UPPER(ticker) = ?').get(ticker);
    const company = db.prepare('SELECT cik FROM companies WHERE UPPER(ticker) = ?').get(ticker);

    // Pull SEC EDGAR contact (rate limited - 8 req/sec)
    let secContact = null;
    if (company?.cik && !p.sec_phone) {
      secContact = await fetchSECContact(company.cik);
      if (secContact) {
        await new Promise(r => setTimeout(r, 150)); // Rate limit
      }
    }

    // Find IR head from transcripts or known list
    const irHead = IR_HEADS[ticker] || findIRHead(ticker);

    // Build contact data
    const irEmail = IR_EMAIL_PATTERNS[ticker] || null;
    const irWebsite = irSite?.ir_landing_url || (details?.homepage_url ? details.homepage_url.replace(/\/$/, '') + '/investors' : null);
    const homepage = details?.homepage_url || '';
    const socials = homepage ? getCompanySocials(ticker, homepage) : {};

    const address = secContact?.address;

    // Update pipeline record
    const updates = {};
    if (secContact?.phone && !p.sec_phone) updates.sec_phone = secContact.phone;
    if (irEmail && !p.ir_email) updates.ir_email = irEmail;
    if (irWebsite && !p.ir_website) updates.ir_website = irWebsite;
    if (irHead?.name && !p.ir_head_name) updates.ir_head_name = irHead.name;
    if (irHead?.title && !p.ir_head_title) updates.ir_head_title = irHead.title;
    if (irHead?.name && !p.ir_head_linkedin) {
      updates.ir_head_linkedin = linkedinSearchUrl(p.company_name, irHead.name);
    } else if (!p.ir_head_linkedin) {
      updates.ir_head_linkedin = linkedinSearchUrl(p.company_name);
    }
    if (socials.twitter && !p.ir_social_twitter) updates.ir_social_twitter = socials.twitter;
    if (socials.linkedin && !p.ir_social_linkedin_co) updates.ir_social_linkedin_co = socials.linkedin;
    if (address?.street1 && !p.company_address) updates.company_address = address.street1;
    if (address?.city && !p.company_city) updates.company_city = address.city;
    if (address?.stateOrCountry && !p.company_state) updates.company_state = address.stateOrCountry;
    if (address?.zipCode && !p.company_zip) updates.company_zip = address.zipCode;

    if (Object.keys(updates).length > 0) {
      const setClauses = Object.keys(updates).map(k => `${k} = ?`).join(', ');
      const values = Object.values(updates);
      db.prepare(`UPDATE sales_pipeline SET ${setClauses}, updated_at = datetime('now') WHERE UPPER(ticker) = ?`)
        .run(...values, ticker);
      updated++;

      const fields = Object.keys(updates).join(', ');
      console.log(`    ✓ Updated: ${fields}`);
    } else {
      console.log(`    — No new data`);
    }
  }

  console.log(`\n✓ Updated ${updated} of ${pipeline.length} companies`);
  console.log('\nTo see results: visit origin.rootz.global/sales');
}

main().catch(console.error);
