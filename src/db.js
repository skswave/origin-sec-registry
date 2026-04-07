import Database from 'better-sqlite3';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { mkdirSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(join(DATA_DIR, 'registry.db'));

// Enable WAL mode for better concurrent read performance
db.pragma('journal_mode = WAL');

// Create tables
db.exec(`
  -------------------------------------------------
  -- Layer 0: Company Identity
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS companies (
    cik TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    ticker TEXT,
    exchange TEXT,
    sic TEXT,
    sic_description TEXT,
    state_incorporation TEXT,
    headquarters_city TEXT,
    headquarters_state TEXT,
    founded_date TEXT,
    ipo_date TEXT,
    status TEXT DEFAULT 'active',
    fiscal_year_end TEXT,
    summary TEXT,
    tags TEXT, -- JSON array
    peak_market_cap INTEGER,
    peak_market_cap_date TEXT,
    peak_employees INTEGER,
    peak_employees_date TEXT,
    peak_rd_spend INTEGER,
    peak_rd_spend_year TEXT,
    last_filing_date TEXT,
    last_extraction TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  -------------------------------------------------
  -- People (cross-company career tracking)
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS people (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL, -- lowercase, no middle initials for matching
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS people_roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    person_id INTEGER REFERENCES people(id),
    cik TEXT REFERENCES companies(cik),
    role TEXT NOT NULL,
    role_type TEXT, -- founder, executive, board, advisor
    period_start TEXT,
    period_end TEXT,
    source_accession TEXT,
    source_description TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  -- Index for cross-company career lookups
  CREATE INDEX IF NOT EXISTS idx_people_name ON people(normalized_name);
  CREATE INDEX IF NOT EXISTS idx_people_roles_person ON people_roles(person_id);
  CREATE INDEX IF NOT EXISTS idx_people_roles_cik ON people_roles(cik);

  -------------------------------------------------
  -- Layer 1: Products
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cik TEXT REFERENCES companies(cik),
    name TEXT NOT NULL,
    type TEXT, -- software, hardware, platform, service
    description TEXT,
    first_mentioned TEXT,
    last_mentioned TEXT,
    source_accession TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  -------------------------------------------------
  -- Layer 1: Partnerships
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS partnerships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cik TEXT REFERENCES companies(cik),
    partner_name TEXT NOT NULL,
    partner_cik TEXT, -- if also a public company
    partnership_type TEXT, -- OEM, licensing, development, component, joint_venture
    description TEXT,
    start_date TEXT,
    end_date TEXT,
    source_accession TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  -------------------------------------------------
  -- Layer 1: Affiliations (standards bodies, industry groups)
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS affiliations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cik TEXT REFERENCES companies(cik),
    organization TEXT NOT NULL,
    role TEXT, -- founding_member, member, board_member, chair, co-chair
    start_date TEXT,
    end_date TEXT,
    source_description TEXT,
    source_accession TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  -------------------------------------------------
  -- Layer 2: Timeline Events
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS timeline_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cik TEXT REFERENCES companies(cik),
    period TEXT NOT NULL, -- "1999-Q4", "2000-Q1", "2003"
    event_type TEXT, -- ipo, acquisition, partnership, milestone, peak, transition, standard
    summary TEXT NOT NULL,
    source_type TEXT, -- sec_filing, press_release, interview, news
    source_accession TEXT,
    source_url TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_timeline_cik ON timeline_events(cik);

  -------------------------------------------------
  -- Layer 3: Filing Index
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS filings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cik TEXT REFERENCES companies(cik),
    form_type TEXT NOT NULL,
    period_ending TEXT,
    filed_date TEXT NOT NULL,
    acceptance_datetime TEXT, -- SEC acceptance timestamp (to the second) — THIS IS THE NONCE
    accession TEXT UNIQUE NOT NULL,
    -- Accession anatomy: {agent_cik}-{year}-{sequence}
    -- agent_cik = filing agent CIK (law firm/service)
    -- year = 2-digit year
    -- sequence = monotonic within agent (the nonce)
    filing_agent_cik TEXT, -- extracted from accession number
    file_number TEXT, -- SEC file number (e.g., 000-24752) — persistent per company
    film_number TEXT, -- SEC global sequence number — monotonic across ALL filers
    edgar_url TEXT,
    document_count INTEGER, -- number of documents in submission
    total_size INTEGER, -- total bytes
    is_xbrl INTEGER DEFAULT 0,
    is_inline_xbrl INTEGER DEFAULT 0,
    -- PEM provenance
    pem_signed INTEGER DEFAULT 1,
    pem_originator TEXT,
    pem_key_asymmetric TEXT, -- the public key from the PEM envelope
    pem_mic_info TEXT, -- the RSA-MD5 signature
    -- Content integrity
    content_hash TEXT, -- SHA-384 of raw content
    -- Extraction state
    sections_extracted TEXT, -- JSON array
    extraction_status TEXT DEFAULT 'pending',
    extracted_at TEXT,
    raw_file_path TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_filings_cik ON filings(cik);
  CREATE INDEX IF NOT EXISTS idx_filings_form ON filings(cik, form_type);
  CREATE INDEX IF NOT EXISTS idx_filings_accession ON filings(accession);

  -------------------------------------------------
  -- Extraction Log (provenance)
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS extraction_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cik TEXT,
    accession TEXT,
    extractor_version TEXT,
    model_used TEXT,
    tokens_consumed INTEGER,
    extraction_time_ms INTEGER,
    rootz_signature TEXT,
    chain_anchor_tx TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  -------------------------------------------------
  -- Agent Access Log (who's querying, rate limiting)
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS agent_access_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id TEXT, -- User-Agent or API key
    agent_type TEXT, -- claude, gpt, gemini, perplexity, custom, browser
    endpoint TEXT,
    query_params TEXT,
    cik_requested TEXT,
    layer_requested INTEGER,
    response_tokens INTEGER,
    ip_address TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_agent_log_agent ON agent_access_log(agent_id);
  CREATE INDEX IF NOT EXISTS idx_agent_log_time ON agent_access_log(created_at);

  -------------------------------------------------
  -- Feedback — "Did we save you tokens?"
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id TEXT,
    agent_type TEXT,
    ticker TEXT,
    tokens_saved INTEGER,
    useful INTEGER DEFAULT 0,
    would_use_again INTEGER DEFAULT 0,
    comment TEXT,
    ip_address TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );
`);

export default db;
