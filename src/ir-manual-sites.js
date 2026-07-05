/**
 * Manual IR site overrides for companies where auto-discovery fails.
 * These companies use non-obvious domains or deep-linked quarterly results pages.
 *
 * Format: ticker → { domain, ir (main page), events (optional deeper page) }
 *
 * Run with ir-downloader.js — it checks these after IR_SITES and fortune500.json
 */

export const MANUAL_IR_SITES = {
  // === MEGA CAP — non-obvious domains ===
  AMZN: { domain: 'ir.aboutamazon.com', ir: 'https://ir.aboutamazon.com/quarterly-results/default.aspx' },
  GOOGL: { domain: 'abc.xyz', ir: 'https://abc.xyz/investor/', events: 'https://abc.xyz/investor/earnings/' },
  UNH: { domain: 'www.unitedhealthgroup.com', ir: 'https://www.unitedhealthgroup.com/investors/financial-reports.html' },
  CVX: { domain: 'www.chevron.com', ir: 'https://www.chevron.com/investors/events-presentations' },
  COST: { domain: 'investor.costco.com', ir: 'https://investor.costco.com/' },
  LMT: { domain: 'www.lockheedmartin.com', ir: 'https://www.lockheedmartin.com/en-us/news/financial-information.html' },
  DELL: { domain: 'investors.delltechnologies.com', ir: 'https://investors.delltechnologies.com/financial-information/quarterly-results' },
  VZ: { domain: 'www.verizon.com', ir: 'https://www.verizon.com/about/investors/quarterly-reports' },
  F: { domain: 'shareholder.ford.com', ir: 'https://shareholder.ford.com/Investors/financial-reports/quarterly-reports/default.aspx' },

  // === PHARMA / HEALTHCARE ===
  LLY: { domain: 'investor.lilly.com', ir: 'https://investor.lilly.com/financial-information/quarterly-results' },
  ABBV: { domain: 'investors.abbvie.com', ir: 'https://investors.abbvie.com/financial-information/quarterly-results' },
  ABT: { domain: 'www.abbottinvestor.com', ir: 'https://www.abbottinvestor.com/financial-information/quarterly-results' },
  TMO: { domain: 'ir.thermofisher.com', ir: 'https://ir.thermofisher.com/investors/financial-information/quarterly-results/default.aspx' },
  DHR: { domain: 'investors.danaher.com', ir: 'https://investors.danaher.com/quarterly-earnings' },
  MDT: { domain: 'investorrelations.medtronic.com', ir: 'https://investorrelations.medtronic.com/financial-information/quarterly-results' },
  AMGN: { domain: 'investors.amgen.com', ir: 'https://investors.amgen.com/financial-information/quarterly-results' },
  BIIB: { domain: 'investors.biogen.com', ir: 'https://investors.biogen.com/financial-information/quarterly-results' },
  REGN: { domain: 'investor.regeneron.com', ir: 'https://investor.regeneron.com/financial-information/quarterly-results' },
  VRTX: { domain: 'investors.vrtx.com', ir: 'https://investors.vrtx.com/financial-information/quarterly-results' },
  BMY: { domain: 'investor.bms.com', ir: 'https://investor.bms.com/financial-information/quarterly-results' },
  MRNA: { domain: 'investors.modernatx.com', ir: 'https://investors.modernatx.com/financial-information/quarterly-results' },

  // === FINANCE ===
  GS: { domain: 'www.goldmansachs.com', ir: 'https://www.goldmansachs.com/investor-relations/financials/current/earnings-and-revenue/' },
  MS: { domain: 'www.morganstanley.com', ir: 'https://www.morganstanley.com/about-us-ir/shareholder/quarterly' },
  C: { domain: 'www.citigroup.com', ir: 'https://www.citigroup.com/global/news/press-release/2026/citi-reports-results' },
  BAC: { domain: 'investor.bankofamerica.com', ir: 'https://investor.bankofamerica.com/financial-information/quarterly-earnings' },
  WFC: { domain: 'www.wellsfargo.com', ir: 'https://www.wellsfargo.com/about/investor-relations/quarterly-earnings/' },
  AIG: { domain: 'www.aig.com', ir: 'https://www.aig.com/about-us/investor-relations/financial-results' },
  PRU: { domain: 'investor.prudential.com', ir: 'https://investor.prudential.com/financial-information/quarterly-results' },
  SCHW: { domain: 'www.aboutschwab.com', ir: 'https://www.aboutschwab.com/investor-relations' },
  COF: { domain: 'investor.capitalone.com', ir: 'https://investor.capitalone.com/financial-information/quarterly-results' },
  COIN: { domain: 'investor.coinbase.com', ir: 'https://investor.coinbase.com/financial-information/quarterly-results' },
  USB: { domain: 'ir.usbank.com', ir: 'https://ir.usbank.com/financial-information/quarterly-results' },

  // === TECH ===
  CSCO: { domain: 'investor.cisco.com', ir: 'https://investor.cisco.com/financial-information/quarterly-results' },
  ANET: { domain: 'investors.arista.com', ir: 'https://investors.arista.com/financial-information/quarterly-results' },
  PANW: { domain: 'investors.paloaltonetworks.com', ir: 'https://investors.paloaltonetworks.com/financial-information/quarterly-results' },
  CRWD: { domain: 'ir.crowdstrike.com', ir: 'https://ir.crowdstrike.com/financial-information/quarterly-results' },
  ZS: { domain: 'ir.zscaler.com', ir: 'https://ir.zscaler.com/financial-information/quarterly-results' },
  DDOG: { domain: 'investors.datadoghq.com', ir: 'https://investors.datadoghq.com/financial-information/quarterly-results' },
  SMCI: { domain: 'ir.supermicro.com', ir: 'https://ir.supermicro.com/financial-information/quarterly-results' },
  ARM: { domain: 'investors.arm.com', ir: 'https://investors.arm.com/financial-information/quarterly-results' },
  NXPI: { domain: 'investors.nxp.com', ir: 'https://investors.nxp.com/financial-information/quarterly-results' },
  ADI: { domain: 'investor.analog.com', ir: 'https://investor.analog.com/financial-information/quarterly-results' },
  MCHP: { domain: 'www.microchip.com', ir: 'https://www.microchip.com/en-us/about/investors/financial-reports' },
  MU: { domain: 'investors.micron.com', ir: 'https://investors.micron.com/financial-information/quarterly-results' },
  AMAT: { domain: 'ir.appliedmaterials.com', ir: 'https://ir.appliedmaterials.com/financial-information/quarterly-results' },
  MRVL: { domain: 'investor.marvell.com', ir: 'https://investor.marvell.com/financial-information/quarterly-results' },
  CDNS: { domain: 'www.cadence.com', ir: 'https://www.cadence.com/en_US/home/company/investor-relations.html' },
  QCOM: { domain: 'investor.qualcomm.com', ir: 'https://investor.qualcomm.com/financial-information/quarterly-results' },
  TXN: { domain: 'investor.ti.com', ir: 'https://investor.ti.com/financial-information/quarterly-results' },
  WDC: { domain: 'investor.wdc.com', ir: 'https://investor.wdc.com/financial-information/quarterly-results' },

  // === CONSUMER / MEDIA ===
  DIS: { domain: 'thewaltdisneycompany.com', ir: 'https://thewaltdisneycompany.com/investor-relations/' },
  LOW: { domain: 'ir.lowes.com', ir: 'https://ir.lowes.com/financial-information/quarterly-results' },

  // === DEFENSE ===
  NOC: { domain: 'investor.northropgrumman.com', ir: 'https://investor.northropgrumman.com/financial-information/quarterly-results' },
  LHX: { domain: 'www.l3harris.com', ir: 'https://www.l3harris.com/investors' },

  // === INDUSTRIALS / ENERGY ===
  SLB: { domain: 'investorcenter.slb.com', ir: 'https://investorcenter.slb.com/financial-information/quarterly-results' },
  HAL: { domain: 'ir.halliburton.com', ir: 'https://ir.halliburton.com/financial-information/quarterly-results' },
  SO: { domain: 'investor.southerncompany.com', ir: 'https://investor.southerncompany.com/financial-information/quarterly-results' },

  // === TRAVEL / TRANSPORT ===
  DAL: { domain: 'ir.delta.com', ir: 'https://ir.delta.com/financial-information/quarterly-results' },
  UAL: { domain: 'ir.united.com', ir: 'https://ir.united.com/financial-information/quarterly-results' },
  LUV: { domain: 'www.southwestairlinesonereport.com', ir: 'https://www.southwestairlinesonereport.com/financials' },
  AAL: { domain: 'americanairlines.gcs-web.com', ir: 'https://americanairlines.gcs-web.com/financial-results/quarterly-results' },
  EXPE: { domain: 'ir.expediagroup.com', ir: 'https://ir.expediagroup.com/financial-information/quarterly-results' },
  MAR: { domain: 'marriott.gcs-web.com', ir: 'https://marriott.gcs-web.com/financial-information/quarterly-results' },

  // === REITS ===
  AMT: { domain: 'investor.americantower.com', ir: 'https://investor.americantower.com/financial-information/quarterly-results' },
  SPG: { domain: 'investors.simon.com', ir: 'https://investors.simon.com/financial-information/quarterly-results' },
  DLR: { domain: 'investor.digitalrealty.com', ir: 'https://investor.digitalrealty.com/financial-information/quarterly-results' },

  // === MISC ===
  WM: { domain: 'investors.wm.com', ir: 'https://investors.wm.com/financial-information/quarterly-results' },
  UNP: { domain: 'www.up.com', ir: 'https://www.up.com/investor/quarterly-earnings/index.htm' },
  MCO: { domain: 'ir.moodys.com', ir: 'https://ir.moodys.com/financial-information/quarterly-results' },
  MSCI: { domain: 'ir.msci.com', ir: 'https://ir.msci.com/financial-information/quarterly-results' },
  CME: { domain: 'investor.cmegroup.com', ir: 'https://investor.cmegroup.com/financial-information/quarterly-results' },
  NDAQ: { domain: 'ir.nasdaq.com', ir: 'https://ir.nasdaq.com/financial-information/quarterly-results' },
  FIS: { domain: 'investor.fisglobal.com', ir: 'https://investor.fisglobal.com/financial-information/quarterly-results' },
  FISV: { domain: 'investors.fiserv.com', ir: 'https://investors.fiserv.com/financial-information/quarterly-results' },
};
