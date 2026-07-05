#!/bin/bash
# ============================================================
# Origin Overnight Build — Data Pipeline
# "Keep the chain alive."
#
# Runs all $0-cost data enrichment:
#   1. Stock quotes for F500 tickers (~55 min)
#   2. Ticker details (market cap, employees) (~55 min)
#   3. IR downloader for all 25 configured companies (~1 hr)
#   4. Fortune 500 IR site discovery + batch scrape (~1 hr)
#   5. Transcript parser — process all new PDFs (~40 min)
#   6. Export + sync transcript data to server (~1 min)
#
# Total: ~4 hours. All local. $0 AI cost.
#
# Usage:
#   bash overnight-build.sh           # run all steps
#   bash overnight-build.sh --from 3  # resume from step 3
# ============================================================

set -e
cd "$(dirname "$0")"

START_FROM=${2:-1}  # default: start from step 1
LOG="data/overnight-$(date +%Y%m%d-%H%M).log"

log() {
  echo "[$(date '+%H:%M:%S')] $1" | tee -a "$LOG"
}

log "=== ORIGIN OVERNIGHT BUILD STARTED ==="
log "Starting from step $START_FROM"

# Step 1: Stock quotes
if [ "$START_FROM" -le 1 ]; then
  log "STEP 1: Pulling stock quotes for F500 tickers..."
  node src/quote-puller.js 2>&1 | tee -a "$LOG"
  log "STEP 1 COMPLETE: Quotes pulled"
fi

# Step 2: Ticker details
if [ "$START_FROM" -le 2 ]; then
  log "STEP 2: Pulling ticker details (market cap, employees, description)..."
  node src/quote-puller.js --details 2>&1 | tee -a "$LOG"
  log "STEP 2 COMPLETE: Ticker details pulled"
fi

# Step 3: IR downloader for all configured companies
if [ "$START_FROM" -le 3 ]; then
  log "STEP 3: Scraping IR sites for all 25 configured companies..."
  # Run for the 11 that have profiles but no transcripts first
  for TICKER in MSFT IBM TSLA DELL GS CRWD PANW COIN CRM ORCL; do
    log "  Downloading IR content for $TICKER..."
    node src/ir-downloader.js "$TICKER" 2>&1 | tail -5 | tee -a "$LOG" || log "  WARNING: $TICKER failed, continuing..."
  done
  log "STEP 3 COMPLETE: IR download finished"
fi

# Step 4: Fortune 500 discover + batch scrape
if [ "$START_FROM" -le 4 ]; then
  log "STEP 4: Fortune 500 IR site discovery..."
  node src/fortune500-builder.js --discover 2>&1 | tail -20 | tee -a "$LOG" || log "  WARNING: F500 discover had issues"
  log "STEP 4a: Batch scraping discovered sites..."
  node src/fortune500-builder.js --batch 25 --parse 2>&1 | tail -20 | tee -a "$LOG" || log "  WARNING: F500 batch had issues"
  log "STEP 4 COMPLETE: F500 discovery + batch done"
fi

# Step 5: Parse all new transcript PDFs
if [ "$START_FROM" -le 5 ]; then
  log "STEP 5: Parsing new transcript PDFs..."
  node src/transcript-parser.js 2>&1 | tail -30 | tee -a "$LOG"
  log "STEP 5 COMPLETE: Transcripts parsed"
fi

# Step 6: Export and sync to server
if [ "$START_FROM" -le 6 ]; then
  log "STEP 6: Exporting transcript data..."
  node src/sync-to-server.js --export 2>&1 | tee -a "$LOG"

  log "STEP 6a: Uploading to server..."
  scp -i ~/.ssh/rootz_deploy data/transcript-sync.json ubuntu@141.148.25.214:/var/www/origin.rootz.global/data/ 2>&1 | tee -a "$LOG"

  log "STEP 6b: Importing on server..."
  ssh -i ~/.ssh/rootz_deploy ubuntu@141.148.25.214 "cd /var/www/origin.rootz.global && pm2 stop origin-registry && node src/sync-to-server.js --import && pm2 start origin-registry" 2>&1 | tee -a "$LOG"

  log "STEP 6 COMPLETE: Server synced"
fi

# Final stats
log ""
log "=== OVERNIGHT BUILD COMPLETE ==="
node --input-type=module -e "
import db from './src/db.js';
const q = db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM stock_quotes').get().n;
const td = db.prepare('SELECT COUNT(*) as n FROM ticker_details').get().n;
const t = db.prepare('SELECT COUNT(*) as n FROM transcripts').get().n;
const f = db.prepare('SELECT COUNT(*) as n FROM transcript_facts').get().n;
const s = db.prepare('SELECT COUNT(DISTINCT normalized_name) as n FROM transcript_speakers').get().n;
const tk = db.prepare('SELECT COUNT(DISTINCT ticker) as n FROM transcripts').get().n;
console.log('Stock quote tickers: ' + q);
console.log('Ticker details: ' + td);
console.log('Transcripts: ' + t + ' (' + tk + ' tickers)');
console.log('Facts: ' + f);
console.log('Speakers: ' + s);
" 2>&1 | tee -a "$LOG"
log "Log saved to: $LOG"
