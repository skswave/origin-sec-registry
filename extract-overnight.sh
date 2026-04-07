#!/bin/bash
# Overnight Fortune 500 extraction — slow and steady
# One company every 30 seconds = ~120/hour = ~960 by morning
cd /var/www/origin.rootz.global

TICKERS="WMT JNJ V MA PG UNH HD KO PEP ABBV MRK LLY TMO ABT
COST CVX XOM NEE DUK SO AVGO QCOM TXN MU AMAT LRCX
BA RTX LMT GD NOC CAT DE MMM HON GE
UPS FDX WM RSG
AXP BLK SCHW C WFC USB PNC TFC
DIS CMCSA NFLX T VZ TMUS
MCD SBUX YUM CMG DPZ
NKE LULU TGT LOW TJX ROST
PFE BMY GILD AMGN BIIB REGN VRTX
ACN INTU ADBE NOW SNOW WDAY TEAM
SLB HAL BKR OXY DVN MPC VLO PSX
AMT PLD SPG EQIX DLR CCI
AIG TRV ALL PRU MET
RIVN LCID
LIN APD SHW ECL DD
ICE CME NDAQ MCO SPGI"

echo "Starting overnight extraction"
echo "Rate: 1 per 30 seconds"
echo "Started: $(date)"

SUCCESS=0
FAILED=0
TOTAL=0

for TICKER in $TICKERS; do
  TOTAL=$((TOTAL + 1))
  echo "$(date +%H:%M:%S) [$TOTAL] Extracting $TICKER..."
  node src/extractor.js "$TICKER" 2>&1 | tail -3

  if [ $? -eq 0 ]; then
    SUCCESS=$((SUCCESS + 1))
  else
    FAILED=$((FAILED + 1))
  fi

  echo "  Progress: $SUCCESS success, $FAILED failed of $TOTAL"

  # Wait 30 seconds between extractions
  sleep 30
done

echo ""
echo "=== Overnight Extraction Complete ==="
echo "Success: $SUCCESS"
echo "Failed: $FAILED"
echo "Finished: $(date)"

# Restart the server to pick up new data
pm2 restart origin-registry
echo "Server restarted with updated profiles"
