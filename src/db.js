import Database from 'better-sqlite3';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { mkdirSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(join(DATA_DIR, 'registry.db'));

// Enable WAL mode for concurrent reads + busy timeout for concurrent writes
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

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
  -- Composite index for rate limiting: COUNT WHERE agent_id = ? AND created_at > ?
  CREATE INDEX IF NOT EXISTS idx_agent_log_ratelimit ON agent_access_log(agent_id, created_at);

  -------------------------------------------------
  -- Transcripts — Earnings calls, linked to identity snapshots
  -- The PDF is the evidence. Extractions are leaves. Keep the chain alive.
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS transcripts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cik TEXT REFERENCES companies(cik),
    ticker TEXT NOT NULL,
    -- Source identification
    title TEXT NOT NULL,                    -- "NVIDIA Q4 FY2026 Earnings Call"
    fiscal_quarter TEXT,                    -- "Q4"
    fiscal_year TEXT,                       -- "FY2026"
    call_date TEXT,                         -- "2026-02-26" (actual earnings call date)
    -- Anchor artifact: the PDF
    pdf_filename TEXT NOT NULL UNIQUE,       -- "NVDA_Q4_2026_transcript.pdf"
    pdf_path TEXT NOT NULL,                 -- relative path from data/ir/transcripts/
    pdf_hash TEXT NOT NULL,                 -- SHA-384 of original PDF bytes (NEVER modify the PDF)
    pdf_size INTEGER,                       -- bytes
    -- Extracted leaves
    json_path TEXT,                         -- path to structured JSON extraction
    json_hash TEXT,                         -- SHA-384 of JSON file (leaf, parent = pdf_hash)
    md_path TEXT,                           -- path to readable MD extraction
    md_hash TEXT,                           -- SHA-384 of MD file (leaf, parent = pdf_hash)
    -- Structured data (denormalized for fast API)
    speaker_count INTEGER,
    speakers TEXT,                          -- JSON array of speaker names
    qa_question_count INTEGER,
    key_metrics TEXT,                       -- JSON array of metrics mentioned
    word_count INTEGER,
    -- Identity snapshot linkage
    identity_snapshot_path TEXT,            -- path to SSL/DNS snapshot JSON
    identity_snapshot_hash TEXT,            -- SHA-384 of snapshot (pdf_hash parent links here)
    -- Origin chain
    origin_leaf TEXT,                       -- sha256(pdf_hash + identity_snapshot_hash + timestamp)
    origin_parent TEXT,                     -- identity_snapshot_hash (the SSL/DNS proof)
    origin_timestamp TEXT,                  -- when we processed this
    -- Source URL (where we got the PDF)
    source_url TEXT,
    source_domain TEXT,
    -- Status
    extraction_status TEXT DEFAULT 'pending', -- pending, extracted, failed
    extracted_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_transcripts_ticker ON transcripts(ticker);
  CREATE INDEX IF NOT EXISTS idx_transcripts_cik ON transcripts(cik);
  CREATE INDEX IF NOT EXISTS idx_transcripts_pdf_hash ON transcripts(pdf_hash);

  -------------------------------------------------
  -- Transcript Speakers — Normalized, cross-company searchable
  -- "Show me every earnings call where Vivek Arya asked a question"
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS transcript_speakers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transcript_id INTEGER REFERENCES transcripts(id),
    ticker TEXT NOT NULL,
    cik TEXT,
    -- Speaker identity
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL,     -- lowercase, trimmed for matching
    title TEXT,                        -- "Analyst, BofA Securities, Inc."
    firm TEXT,                         -- "BofA Securities" (extracted from title)
    speaker_type TEXT NOT NULL,        -- executive, analyst, operator, ir, other
    -- Context
    fiscal_quarter TEXT,               -- "Q4" — when did they speak
    fiscal_year TEXT,                  -- "FY2026"
    call_date TEXT,
    mention_count INTEGER DEFAULT 1,   -- how many times they spoke
    -- Origin
    source_pdf_hash TEXT,              -- links back to the PDF anchor
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_tspeakers_name ON transcript_speakers(normalized_name);
  CREATE INDEX IF NOT EXISTS idx_tspeakers_ticker ON transcript_speakers(ticker);
  CREATE INDEX IF NOT EXISTS idx_tspeakers_type ON transcript_speakers(speaker_type);
  CREATE INDEX IF NOT EXISTS idx_tspeakers_firm ON transcript_speakers(firm);
  CREATE INDEX IF NOT EXISTS idx_tspeakers_transcript ON transcript_speakers(transcript_id);

  -------------------------------------------------
  -- Transcript Q&A — Individual question-answer pairs
  -- "What did analysts ask NVIDIA about data center growth?"
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS transcript_qa (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transcript_id INTEGER REFERENCES transcripts(id),
    ticker TEXT NOT NULL,
    cik TEXT,
    -- Question
    question_speaker TEXT,             -- analyst name
    question_firm TEXT,                -- analyst firm
    question_text TEXT,                -- full question text
    -- Answer
    answer_speaker TEXT,               -- executive name
    answer_title TEXT,                 -- executive title
    answer_text TEXT,                  -- full answer text
    -- Sequence
    qa_index INTEGER,                  -- order in the call (1st question, 2nd, etc.)
    -- Topics extracted from this Q&A pair
    topics TEXT,                       -- JSON array of topic tags
    -- Context
    fiscal_quarter TEXT,
    fiscal_year TEXT,
    call_date TEXT,
    source_pdf_hash TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_tqa_ticker ON transcript_qa(ticker);
  CREATE INDEX IF NOT EXISTS idx_tqa_speaker ON transcript_qa(question_speaker);
  CREATE INDEX IF NOT EXISTS idx_tqa_transcript ON transcript_qa(transcript_id);

  -------------------------------------------------
  -- Transcript Facts — Extracted claims, metrics, topics, first-mentions
  -- "When did each company first mention AI?"
  -- "Which companies mentioned trusted computing?"
  -- "What revenue guidance did NVDA give for Q1?"
  --
  -- Modeled after rootz-archive knowledge_facts:
  --   fact_type + subject + predicate + object + confidence
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS transcript_facts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transcript_id INTEGER REFERENCES transcripts(id),
    ticker TEXT NOT NULL,
    cik TEXT,
    -- Fact structure (archive model)
    fact_type TEXT NOT NULL,           -- metric, guidance, topic_mention, claim,
                                      -- first_mention, product_mention, partnership_mention,
                                      -- risk, outlook, milestone, comparison
    subject TEXT NOT NULL,             -- what the fact is about: "NVIDIA", "data center revenue", "AI"
    predicate TEXT,                    -- the relationship: "reported", "guided", "mentioned", "grew"
    object TEXT,                       -- the value/detail: "$62 billion", "Q1 FY2027", "trusted computing"
    -- Searchable fields
    topic TEXT,                        -- normalized topic tag: "ai", "data_center", "trusted_computing"
    value_numeric REAL,               -- parsed numeric value (62.0 for "$62 billion")
    value_unit TEXT,                   -- "billion", "million", "percent"
    -- Confidence and context
    confidence REAL DEFAULT 0.8,      -- 0.0 to 1.0
    context_preview TEXT,             -- surrounding text (200 chars)
    speaker TEXT,                      -- who said it
    speaker_type TEXT,                 -- executive vs analyst (executive claims > analyst questions)
    -- Time context — critical for "when did X first mention Y"
    fiscal_quarter TEXT,
    fiscal_year TEXT,
    call_date TEXT,
    -- Origin
    source_pdf_hash TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_tfacts_ticker ON transcript_facts(ticker);
  CREATE INDEX IF NOT EXISTS idx_tfacts_type ON transcript_facts(fact_type);
  CREATE INDEX IF NOT EXISTS idx_tfacts_topic ON transcript_facts(topic);
  CREATE INDEX IF NOT EXISTS idx_tfacts_subject ON transcript_facts(subject);
  CREATE INDEX IF NOT EXISTS idx_tfacts_transcript ON transcript_facts(transcript_id);
  -- The killer index: "when did company X first mention topic Y?"
  CREATE INDEX IF NOT EXISTS idx_tfacts_first_mention ON transcript_facts(topic, ticker, call_date);

  -------------------------------------------------
  -- Press Releases — Company announcements, linked to identity snapshots
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS press_releases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cik TEXT REFERENCES companies(cik),
    ticker TEXT NOT NULL,
    -- Content
    title TEXT,
    content_text TEXT,                     -- raw text extracted from HTML/PDF
    publish_date TEXT,                     -- when the company published it
    -- Source
    source_url TEXT NOT NULL,
    source_domain TEXT,
    filename TEXT UNIQUE,
    file_path TEXT,
    content_type TEXT,                     -- text/html, application/pdf
    -- Integrity
    content_hash TEXT NOT NULL,            -- SHA-384 of raw downloaded content
    content_size INTEGER,
    -- Identity snapshot linkage
    identity_snapshot_path TEXT,
    identity_snapshot_hash TEXT,
    -- Origin chain
    origin_leaf TEXT,
    origin_parent TEXT,
    origin_timestamp TEXT,
    -- Status
    extraction_status TEXT DEFAULT 'pending',
    extracted_at TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_pr_ticker ON press_releases(ticker);
  CREATE INDEX IF NOT EXISTS idx_pr_hash ON press_releases(content_hash);
  CREATE INDEX IF NOT EXISTS idx_pr_date ON press_releases(publish_date);

  -------------------------------------------------
  -- IR Downloads — All downloaded content inventory
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS ir_downloads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    source_url TEXT NOT NULL,
    source_domain TEXT,
    link_text TEXT,                         -- anchor text from the IR page
    filename TEXT,
    file_path TEXT,
    content_type TEXT,                      -- pdf, html
    content_hash TEXT NOT NULL,             -- SHA-384
    content_size INTEGER,
    download_type TEXT,                     -- transcript, press_release, presentation, other
    identity_snapshot_hash TEXT,
    downloaded_at TEXT DEFAULT (datetime('now')),
    UNIQUE(source_url, content_hash)
  );

  CREATE INDEX IF NOT EXISTS idx_irdl_ticker ON ir_downloads(ticker);
  CREATE INDEX IF NOT EXISTS idx_irdl_type ON ir_downloads(download_type);

  -------------------------------------------------
  -- IR Site Registry — Remember where we looked and what we found
  -- "Companies change websites but not that often. Remember where we looked last time."
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS ir_site_registry (
    ticker TEXT PRIMARY KEY,
    cik TEXT,
    company_name TEXT,
    -- Where we found them
    ir_domain TEXT,                           -- "investor.nvidia.com"
    ir_landing_url TEXT,                      -- main IR page URL
    ir_quarterly_url TEXT,                    -- quarterly results page (where transcripts live)
    ir_press_url TEXT,                        -- press releases page
    ir_events_url TEXT,                       -- events/presentations page
    -- How we found them
    discovery_method TEXT,                    -- auto_pattern, manual, puppeteer_deep, fortune500_builder
    discovery_date TEXT,                      -- when we first found this IR site
    -- What we found
    has_transcript_pdfs INTEGER DEFAULT 0,    -- do they serve transcript PDFs?
    has_press_releases INTEGER DEFAULT 0,     -- do they serve PRs?
    has_earnings_slides INTEGER DEFAULT 0,    -- do they serve presentation PDFs?
    has_sec_filings INTEGER DEFAULT 0,        -- do they link to SEC filings?
    has_webcasts INTEGER DEFAULT 0,           -- audio/video only (no text)?
    transcript_count INTEGER DEFAULT 0,       -- how many transcripts we downloaded
    pr_count INTEGER DEFAULT 0,              -- how many PRs we downloaded
    -- Difficulty classification
    difficulty TEXT,                          -- easy, moderate, hard, impossible
    difficulty_reason TEXT,                   -- why this classification
    -- IR platform (many use the same vendor)
    ir_platform TEXT,                         -- q4web, nasdaq_ir, businesswire, globenewswire, custom
    -- SSL identity
    ssl_org TEXT,                             -- SSL certificate organization
    ssl_cn TEXT,                              -- SSL certificate common name
    ssl_issuer TEXT,                          -- SSL certificate issuer
    -- Scrape state
    last_scraped TEXT,                        -- last time we scraped this site
    last_scrape_status TEXT,                  -- success, partial, failed, no_content
    last_transcript_found TEXT,               -- date of most recent transcript we found
    total_scrapes INTEGER DEFAULT 0,         -- how many times we've scraped
    -- Notes
    notes TEXT,                              -- anything special about this site
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_irr_domain ON ir_site_registry(ir_domain);
  CREATE INDEX IF NOT EXISTS idx_irr_difficulty ON ir_site_registry(difficulty);
  CREATE INDEX IF NOT EXISTS idx_irr_platform ON ir_site_registry(ir_platform);

  -------------------------------------------------
  -- Stock Quotes — Daily EOD snapshots with origin chain
  -- Source: Massive.com (formerly Polygon.io) SIP consolidated data
  -- "The price is a fact. The origin proves when we observed it."
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS stock_quotes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    quote_date TEXT NOT NULL,              -- "2026-04-04"
    -- OHLCV
    open REAL,
    high REAL,
    low REAL,
    close REAL,
    volume REAL,
    vwap REAL,
    trade_count INTEGER,
    -- Source
    source_provider TEXT DEFAULT 'massive.com',
    source_status TEXT,
    source_request_id TEXT,
    source_timestamp INTEGER,
    -- Origin chain
    content_hash TEXT,
    origin_leaf TEXT,
    origin_parent TEXT,
    origin_timestamp TEXT,
    UNIQUE(ticker, quote_date)
  );

  CREATE INDEX IF NOT EXISTS idx_quotes_ticker ON stock_quotes(ticker);
  CREATE INDEX IF NOT EXISTS idx_quotes_date ON stock_quotes(quote_date);
  CREATE INDEX IF NOT EXISTS idx_quotes_ticker_date ON stock_quotes(ticker, quote_date DESC);

  -------------------------------------------------
  -- Watched Tickers — Every ticker ever requested gets tracked
  -- Nightly cron pulls EOD for ALL watched tickers, not just Fortune 500.
  -- "Request → Fetch → Cache → Remember forever"
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS watched_tickers (
    ticker TEXT PRIMARY KEY,
    source TEXT DEFAULT 'api_request',     -- api_request, fortune500, manual, search
    first_requested_at TEXT DEFAULT (datetime('now')),
    last_requested_at TEXT DEFAULT (datetime('now')),
    request_count INTEGER DEFAULT 1,
    last_quote_date TEXT,                  -- most recent EOD we have
    active INTEGER DEFAULT 1              -- set to 0 to stop pulling
  );

  CREATE INDEX IF NOT EXISTS idx_watched_active ON watched_tickers(active);

  -------------------------------------------------
  -- Ticker Details — Reference data from Massive.com
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS ticker_details (
    ticker TEXT PRIMARY KEY,
    cik TEXT,
    name TEXT,
    market TEXT,
    primary_exchange TEXT,
    active INTEGER,
    market_cap REAL,
    total_employees INTEGER,
    list_date TEXT,
    homepage_url TEXT,
    description TEXT,
    sic_code TEXT,
    composite_figi TEXT,
    shares_outstanding REAL,
    logo_url TEXT,
    icon_url TEXT,
    address_json TEXT,
    source_request_id TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
  );

  -------------------------------------------------
  -- IR Uploads — Company-pushed content
  -- "Don't wait to be crawled. Push your content to Origin."
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS ir_uploads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    -- Content
    content_type TEXT NOT NULL,           -- business_description, faq, presentation, transcript, press_release, annual_report, esg, other
    title TEXT NOT NULL,                  -- "Q4 FY2026 Business Overview"
    content TEXT NOT NULL,                -- markdown or plain text body
    content_format TEXT DEFAULT 'markdown', -- markdown, text, html
    effective_date TEXT NOT NULL,         -- when this content is effective from
    expiry_date TEXT,                     -- optional: when to stop serving (for time-sensitive content)
    -- File attachment (optional)
    filename TEXT,                        -- original filename if uploaded as file
    file_hash TEXT,                       -- SHA-256 of uploaded file
    file_size INTEGER,
    -- Submitter
    submitter_email TEXT NOT NULL,
    submitter_name TEXT,
    -- Verification linkage
    onboarding_id INTEGER,               -- link to ir_onboarding record (verified submitter)
    verified INTEGER DEFAULT 0,          -- is the submitter verified?
    -- Origin chain
    content_hash TEXT,                   -- SHA-256 of content field
    origin_leaf TEXT,                    -- sha256(content_hash + parent + timestamp)
    origin_parent TEXT,                  -- parent hash (SEC filing or prior upload)
    origin_timestamp TEXT,
    -- Status
    status TEXT DEFAULT 'pending',       -- pending, published, archived, rejected
    published_at TEXT,
    -- Metadata
    word_count INTEGER,
    token_estimate INTEGER,
    tags TEXT,                           -- JSON array of topic tags
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_uploads_ticker ON ir_uploads(ticker);
  CREATE INDEX IF NOT EXISTS idx_uploads_type ON ir_uploads(content_type);
  CREATE INDEX IF NOT EXISTS idx_uploads_status ON ir_uploads(status);
  CREATE INDEX IF NOT EXISTS idx_uploads_effective ON ir_uploads(effective_date);

  -------------------------------------------------
  -- IR Onboarding — "Help Us Help You"
  -- IR teams submit their resource locations + verify domain control
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS ir_onboarding (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    company_name TEXT,
    -- Submitter
    submitter_name TEXT,
    submitter_email TEXT NOT NULL,
    submitter_title TEXT,
    -- Resource mapping
    ir_landing_url TEXT,
    transcripts_url TEXT,
    press_releases_url TEXT,
    filings_url TEXT,
    events_url TEXT,
    webcasts_url TEXT,
    other_resources TEXT,               -- JSON or free text
    notes TEXT,
    -- Verification
    verify_token TEXT UNIQUE,           -- random token we generate
    verify_method TEXT,                 -- dns_txt, file, email
    verify_domain TEXT,                 -- the domain being verified
    verified INTEGER DEFAULT 0,
    verified_at TEXT,
    -- Status
    status TEXT DEFAULT 'pending',      -- pending, verified, active, rejected
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_onboard_ticker ON ir_onboarding(ticker);
  CREATE INDEX IF NOT EXISTS idx_onboard_token ON ir_onboarding(verify_token);

  -------------------------------------------------
  -- Filing Extraction Log — audit trail for markdown conversion
  -- Every filing extraction attempt is logged: success, fail, quality warning
  -- Separate from extraction_log (which tracks AI profile extraction)
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS filing_extraction_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    accession TEXT NOT NULL,
    form_type TEXT,
    filed_date TEXT,
    status TEXT NOT NULL,           -- success, failed, skipped, quality_warning
    error_message TEXT,
    word_count INTEGER,
    html_size INTEGER,
    markdown_size INTEGER,
    xbrl_residue_score INTEGER,
    section_coverage_score INTEGER,
    table_count INTEGER,
    sections_found TEXT,            -- JSON array
    sections_missing TEXT,          -- JSON array
    quality_flags TEXT,             -- JSON array
    markdown_hash TEXT,
    origin_leaf TEXT,
    extraction_time_ms INTEGER,
    batch_id TEXT,
    batch_sequence INTEGER,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_felog_ticker ON filing_extraction_log(ticker);
  CREATE INDEX IF NOT EXISTS idx_felog_accession ON filing_extraction_log(accession);
  CREATE INDEX IF NOT EXISTS idx_felog_status ON filing_extraction_log(status);
  CREATE INDEX IF NOT EXISTS idx_felog_batch ON filing_extraction_log(batch_id);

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

  -------------------------------------------------
  -- Accounts — unified for research users and company IR accounts
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT,
    account_type TEXT NOT NULL DEFAULT 'research',
    ticker TEXT,
    company_name TEXT,
    company_cik TEXT,
    onboarding_id INTEGER,
    email_verified INTEGER DEFAULT 0,
    wallet_address TEXT,
    tier TEXT DEFAULT 'free',
    stripe_customer_id TEXT,
    subscription_status TEXT DEFAULT 'none',
    subscription_expires_at TEXT,
    rate_limit_per_hour INTEGER DEFAULT 100,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_accounts_email ON accounts(email);
  CREATE INDEX IF NOT EXISTS idx_accounts_stripe ON accounts(stripe_customer_id);
  CREATE INDEX IF NOT EXISTS idx_accounts_ticker ON accounts(ticker);

  -------------------------------------------------
  -- API Keys — programmatic access tokens
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    key_hash TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    name TEXT DEFAULT 'default',
    scopes TEXT DEFAULT '["read"]',
    last_used_at TEXT,
    expires_at TEXT,
    revoked INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_apikeys_hash ON api_keys(key_hash);
  CREATE INDEX IF NOT EXISTS idx_apikeys_account ON api_keys(account_id);

  -------------------------------------------------
  -- Magic Links — passwordless email authentication
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS magic_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    purpose TEXT DEFAULT 'login',
    account_id TEXT,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    ip_address TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_magic_token ON magic_links(token_hash);
  CREATE INDEX IF NOT EXISTS idx_magic_email ON magic_links(email);

  -------------------------------------------------
  -- Sessions — browser sessions (JWT tracked for revocation)
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    ip_address TEXT,
    user_agent TEXT,
    expires_at TEXT NOT NULL,
    revoked INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(account_id);

  -------------------------------------------------
  -- Team Members — company account team management
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS team_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_account_id TEXT NOT NULL REFERENCES accounts(id),
    member_account_id TEXT REFERENCES accounts(id),
    email TEXT NOT NULL,
    role TEXT DEFAULT 'member',
    invite_status TEXT DEFAULT 'pending',
    invited_at TEXT DEFAULT (datetime('now')),
    accepted_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_team_company ON team_members(company_account_id);
  CREATE INDEX IF NOT EXISTS idx_team_member ON team_members(member_account_id);

  -------------------------------------------------
  -- Subscriptions — Stripe audit trail
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS subscriptions (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    stripe_customer_id TEXT NOT NULL,
    stripe_price_id TEXT NOT NULL,
    tier TEXT NOT NULL,
    billing_period TEXT,
    status TEXT NOT NULL,
    current_period_start TEXT,
    current_period_end TEXT,
    cancel_at TEXT,
    canceled_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_subs_account ON subscriptions(account_id);
  CREATE INDEX IF NOT EXISTS idx_subs_stripe ON subscriptions(stripe_customer_id);

  -------------------------------------------------
  -- Harvest Queue — Work items for the orchestrator
  -- "Detect → Prioritize → Scrape → Parse → Learn → Sync"
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS harvest_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    action TEXT NOT NULL,           -- scrape_ir, download_transcripts, download_prs, parse_transcripts, parse_prs, sync
    priority INTEGER DEFAULT 50,    -- 0=urgent (new 8-K), 10=event, 20=change, 50=routine, 100=low
    trigger_reason TEXT,            -- new_8k_filed, earnings_approaching, content_changed, routine_check, manual
    requires_puppeteer INTEGER DEFAULT 0,
    status TEXT DEFAULT 'pending',  -- pending, running, completed, failed, deferred
    assigned_to TEXT,               -- 'local' or 'server'
    retry_count INTEGER DEFAULT 0,
    max_retries INTEGER DEFAULT 3,
    scheduled_after TEXT,           -- don't run before this time
    created_at TEXT DEFAULT (datetime('now')),
    started_at TEXT,
    completed_at TEXT,
    result TEXT                     -- JSON summary
  );

  CREATE INDEX IF NOT EXISTS idx_hq_status ON harvest_queue(status, priority);
  CREATE INDEX IF NOT EXISTS idx_hq_ticker ON harvest_queue(ticker);
  CREATE INDEX IF NOT EXISTS idx_hq_assigned ON harvest_queue(assigned_to, status);

  -------------------------------------------------
  -- Harvest Log — Audit trail for every harvest action
  -- "Learn once, repeat the pattern. Detect change, relearn."
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS harvest_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    action TEXT NOT NULL,           -- discover, scrape_ir, download, parse, learn, sync, detect, error
    status TEXT NOT NULL,           -- success, partial, failed, skipped, no_change
    trigger_type TEXT,              -- cron, event_8k, event_earnings, manual, routine
    details TEXT,                   -- JSON: what happened, what was found
    items_found INTEGER DEFAULT 0,
    items_new INTEGER DEFAULT 0,
    duration_ms INTEGER,
    error_message TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_hl_ticker ON harvest_log(ticker);
  CREATE INDEX IF NOT EXISTS idx_hl_action ON harvest_log(action);
  CREATE INDEX IF NOT EXISTS idx_hl_time ON harvest_log(created_at);

  -------------------------------------------------
  -- Agent Engagement — Watchlists enrolled by AI agents on behalf of users
  -- The agent is the UI. It enrolls users, manages preferences, reads digests.
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS engagements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    agent_type TEXT,                  -- gpt, claude, gemini, perplexity, etc.
    agent_id TEXT,                    -- user-agent string or API key prefix
    frequency TEXT DEFAULT 'weekly',  -- daily, weekly, monthly
    format TEXT DEFAULT 'summary',    -- summary, detailed, signals_only
    status TEXT DEFAULT 'active',     -- active, paused, unsubscribed
    confirmed INTEGER DEFAULT 0,     -- email confirmed (0=pending, 1=confirmed)
    confirm_token TEXT,               -- email confirmation token
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_engage_email ON engagements(email);
  CREATE INDEX IF NOT EXISTS idx_engage_status ON engagements(status);

  CREATE TABLE IF NOT EXISTS engagement_tickers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    engagement_id INTEGER NOT NULL REFERENCES engagements(id),
    ticker TEXT NOT NULL,
    cik TEXT,
    added_at TEXT DEFAULT (datetime('now')),
    UNIQUE(engagement_id, ticker)
  );

  CREATE INDEX IF NOT EXISTS idx_et_engagement ON engagement_tickers(engagement_id);
  CREATE INDEX IF NOT EXISTS idx_et_ticker ON engagement_tickers(ticker);
`);

// ============================================================
// Harvest recipe columns on ir_site_registry (safe ALTER TABLEs)
// These add recipe learning + scheduling + change detection
// ============================================================
const recipeColumns = [
  ['transcript_link_pattern', 'TEXT'],
  ['pr_link_pattern', 'TEXT'],
  ['file_naming_pattern', 'TEXT'],
  ['scrape_method', "TEXT DEFAULT 'puppeteer'"],
  ['scrape_interval_days', 'INTEGER DEFAULT 7'],
  ['next_scrape_date', 'TEXT'],
  ['consecutive_failures', 'INTEGER DEFAULT 0'],
  ['last_failure_reason', 'TEXT'],
  ['content_hashes', 'TEXT'],
  ['requires_js', 'INTEGER DEFAULT 0'],
  ['bot_blocked', 'INTEGER DEFAULT 0'],
  ['recipe_version', 'INTEGER DEFAULT 1'],
  ['recipe_updated_at', 'TEXT'],
];

for (const [col, type] of recipeColumns) {
  try {
    db.exec(`ALTER TABLE ir_site_registry ADD COLUMN ${col} ${type}`);
  } catch (e) {
    // Column already exists — safe to ignore
  }
}

// ============================================================
// Verification Chain — Identity emerges from verification
// Agent verifies data → gets nonce receipt → carries nonce →
// next verification links to previous → chain grows →
// identity emerges from pattern of verifications.
// The nonce is a simple hex string any AI can store in memory.
// Ethereum-derivable on our side for future wallet claiming.
// ============================================================
db.exec(`
  CREATE TABLE IF NOT EXISTS verification_chain (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nonce TEXT UNIQUE NOT NULL,            -- vrf_ + 16 bytes hex (the agent's bookmark)
    parent_nonce TEXT,                      -- links to previous verification in this chain
    leaf_hash TEXT NOT NULL,                -- what was verified
    ticker TEXT,                            -- resolved from leaf context if possible
    chain_length INTEGER DEFAULT 1,         -- depth in this chain
    chain_root TEXT,                        -- rolling hash: sha256(nonce + parent_nonce)
    -- Agent identification (passive, no registration)
    agent_type TEXT,                        -- claude, gpt, grok, etc.
    agent_ua TEXT,                          -- user-agent snippet
    ip_address TEXT,                        -- for rough correlation
    -- Server signature (proves we issued this receipt)
    signature TEXT NOT NULL,                -- hmac(leaf + nonce + parent_nonce + timestamp, server_key)
    -- Progressive identity → commerce
    account_id TEXT,                        -- NULL until chain claimed by Pro/Enterprise user
    claimed_at TEXT,                        -- when claimed
    -- Merkle anchoring (future)
    anchor_batch TEXT,                      -- daily batch ID
    anchor_tx TEXT,                         -- Polygon tx hash
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_vchain_nonce ON verification_chain(nonce);
  CREATE INDEX IF NOT EXISTS idx_vchain_parent ON verification_chain(parent_nonce);
  CREATE INDEX IF NOT EXISTS idx_vchain_leaf ON verification_chain(leaf_hash);
  CREATE INDEX IF NOT EXISTS idx_vchain_agent ON verification_chain(agent_type);

  -------------------------------------------------
  -- News Sentiment — per-ticker, per-article, signed
  -- Source: Polygon /v2/reference/news (Benzinga partnership)
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS news_sentiment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    article_date TEXT NOT NULL,
    sentiment TEXT NOT NULL,
    sentiment_reasoning TEXT,
    article_title TEXT,
    article_url TEXT,
    publisher TEXT,
    author TEXT,
    tickers_mentioned TEXT,
    content_hash TEXT NOT NULL,
    origin_leaf TEXT NOT NULL,
    origin_parent TEXT,
    origin_timestamp TEXT NOT NULL,
    origin_signature TEXT,
    source_provider TEXT DEFAULT 'polygon',
    source_article_id TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ticker, source_article_id)
  );

  CREATE INDEX IF NOT EXISTS idx_newsent_ticker ON news_sentiment(ticker);
  CREATE INDEX IF NOT EXISTS idx_newsent_date ON news_sentiment(article_date);
  CREATE INDEX IF NOT EXISTS idx_newsent_sentiment ON news_sentiment(sentiment);

  -------------------------------------------------
  -- Social Sentiment — per-ticker, daily snapshot, signed
  -- Source: StockTwits API
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS social_sentiment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    snapshot_date TEXT NOT NULL,
    source TEXT DEFAULT 'stocktwits',
    watcher_count INTEGER,
    message_count INTEGER,
    bullish_count INTEGER,
    bearish_count INTEGER,
    neutral_count INTEGER,
    bullish_pct REAL,
    sample_messages TEXT,
    content_hash TEXT NOT NULL,
    origin_leaf TEXT NOT NULL,
    origin_parent TEXT,
    origin_timestamp TEXT NOT NULL,
    origin_signature TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ticker, snapshot_date, source)
  );

  CREATE INDEX IF NOT EXISTS idx_social_ticker ON social_sentiment(ticker);
  CREATE INDEX IF NOT EXISTS idx_social_date ON social_sentiment(snapshot_date);

  -------------------------------------------------
  -- Company Financials — structured income/balance data, signed
  -- Source: Polygon /vX/reference/financials
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS company_financials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticker TEXT NOT NULL,
    cik TEXT,
    fiscal_period TEXT,
    fiscal_year INTEGER,
    start_date TEXT,
    end_date TEXT,
    timeframe TEXT,
    revenue REAL,
    revenue_unit TEXT DEFAULT 'USD',
    cost_of_revenue REAL,
    gross_profit REAL,
    operating_income REAL,
    net_income REAL,
    eps_basic REAL,
    eps_diluted REAL,
    shares_basic REAL,
    shares_diluted REAL,
    source_provider TEXT DEFAULT 'polygon',
    source_filing_date TEXT,
    content_hash TEXT NOT NULL,
    origin_leaf TEXT NOT NULL,
    origin_parent TEXT,
    origin_timestamp TEXT NOT NULL,
    origin_signature TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(ticker, fiscal_period, fiscal_year, timeframe)
  );

  CREATE INDEX IF NOT EXISTS idx_fin_ticker ON company_financials(ticker);
  CREATE INDEX IF NOT EXISTS idx_fin_period ON company_financials(end_date);

  -------------------------------------------------
  -- Collection State — tracks rotation position
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS collection_state (
    data_type TEXT PRIMARY KEY,
    last_offset INTEGER DEFAULT 0,
    last_run TEXT,
    last_count INTEGER DEFAULT 0,
    total_collected INTEGER DEFAULT 0,
    notes TEXT
  );

  -------------------------------------------------
  -- IR Outreach Emails — every sent email logged with unique ID
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS ir_outreach_emails (
    id TEXT PRIMARY KEY,                  -- ORG-{ticker}-{timestamp}-{6hex}
    ticker TEXT NOT NULL,
    company_name TEXT,
    to_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    rank INTEGER,
    total_queries INTEGER,
    live_queries INTEGER,
    crawler_queries INTEGER,
    subject_variant INTEGER DEFAULT 0,   -- A/B: 0,1,2
    sent_at TEXT DEFAULT (datetime('now')),
    opened_at TEXT,                       -- first pixel fire
    open_count INTEGER DEFAULT 0,
    click_count INTEGER DEFAULT 0,
    replied INTEGER DEFAULT 0,
    unsubscribed INTEGER DEFAULT 0,
    notes TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_outreach_ticker ON ir_outreach_emails(ticker);
  CREATE INDEX IF NOT EXISTS idx_outreach_email ON ir_outreach_emails(to_email);
  CREATE INDEX IF NOT EXISTS idx_outreach_sent ON ir_outreach_emails(sent_at);

  -------------------------------------------------
  -- IR Outreach Clicks — per-link click tracking
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS ir_outreach_clicks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email_id TEXT NOT NULL REFERENCES ir_outreach_emails(id),
    link_key TEXT NOT NULL,               -- 'dashboard', 'report', 'pricing', 'rankings', 'unsub', 'pixel'
    destination TEXT,                     -- actual URL they were sent to
    clicked_at TEXT DEFAULT (datetime('now')),
    ip_address TEXT,
    user_agent TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_clicks_email_id ON ir_outreach_clicks(email_id);
  CREATE INDEX IF NOT EXISTS idx_clicks_key ON ir_outreach_clicks(link_key);
  CREATE INDEX IF NOT EXISTS idx_clicks_time ON ir_outreach_clicks(clicked_at);

  -------------------------------------------------
  -- IR Outreach Unsubscribes — one-click opt-out for IR email outreach
  -------------------------------------------------
  CREATE TABLE IF NOT EXISTS ir_outreach_unsubscribes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    ticker TEXT,                          -- specific ticker they unsubscribed from, NULL = all
    token TEXT NOT NULL,                  -- hmac token from email link
    ip_address TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(email)
  );

  CREATE INDEX IF NOT EXISTS idx_ir_unsub_email ON ir_outreach_unsubscribes(email);
`);

export default db;
