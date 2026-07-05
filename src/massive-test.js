/**
 * Massive.com (formerly Polygon.io) — API Explorer
 * Tests what the free tier returns for stock data.
 *
 * Setup: Add MASSIVE_API_KEY=your_key to .env
 * Run: node src/massive-test.js [TICKER]
 */
import 'dotenv/config';
import { restClient } from '@massive.com/client-js';

const API_KEY = process.env.MASSIVE_API_KEY;
if (!API_KEY) {
  console.error('\n  No MASSIVE_API_KEY in .env');
  console.error('  1. Sign up free at https://massive.com/dashboard/signup');
  console.error('  2. Add to .env: MASSIVE_API_KEY=your_key_here\n');
  process.exit(1);
}

const client = restClient(API_KEY);
const ticker = process.argv[2] || 'AAPL';

console.log(`\nTesting Massive.com free tier for ${ticker}\n`);
console.log('='.repeat(60));

async function test(name, fn) {
  console.log(`\n--- ${name} ---`);
  try {
    const result = await fn();
    // The SDK returns { data: ... } from axios
    const data = result.data || result;
    console.log(JSON.stringify(data, null, 2));
    return data;
  } catch (e) {
    const status = e.response?.status;
    const msg = e.response?.data?.error || e.response?.data?.message || e.message;
    console.log(`  ERROR ${status || ''}: ${msg}`);
    return null;
  }
}

const results = {};

// Test 1: Previous day's aggregates (OHLCV)
results.previousClose = await test('Previous Day Close', () =>
  client.getPreviousStocksAggregates({ ticker })
);

// Test 2: Daily bars (last 7 days)
const to = new Date().toISOString().split('T')[0];
const from = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
results.dailyBars = await test('Daily Bars (7 days)', () =>
  client.getStocksAggregates({ ticker, multiplier: 1, timespan: 'day', from, to })
);

// Test 3: Open/Close for a specific date (last Friday)
const lastFriday = new Date();
lastFriday.setDate(lastFriday.getDate() - ((lastFriday.getDay() + 2) % 7 || 7));
const dateStr = lastFriday.toISOString().split('T')[0];
results.openClose = await test(`Open/Close (${dateStr})`, () =>
  client.getStocksOpenClose({ ticker, date: dateStr })
);

// Test 4: Ticker details (company reference data)
results.tickerDetails = await test('Ticker Details', () =>
  client.getTicker({ ticker })
);

// Test 5: Snapshot (current price state)
results.snapshot = await test('Snapshot', () =>
  client.getStocksSnapshotTicker({ ticker })
);

// Test 6: Last trade
results.lastTrade = await test('Last Trade', () =>
  client.getLastStocksTrade({ ticker })
);

// Test 7: Last quote (bid/ask)
results.lastQuote = await test('Last Quote', () =>
  client.getLastStocksQuote({ ticker })
);

// Test 8: Dividends
results.dividends = await test('Dividends', () =>
  client.getStocksV1Dividends({ ticker, limit: 3 })
);

// Test 9: SEC Filings index (they have this too!)
results.filingsIndex = await test('SEC Filings Index', () =>
  client.getStocksFilingsVXIndex({ ticker, limit: 3 })
);

// Test 10: Financials - Income Statement
results.income = await test('Income Statement', () =>
  client.getStocksFinancialsV1IncomeStatements({ ticker, limit: 1 })
);

// Summary
console.log('\n' + '='.repeat(60));
console.log('SUMMARY — Free tier results:');
console.log('='.repeat(60));
for (const [name, result] of Object.entries(results)) {
  const ok = result && result.status !== 'ERROR';
  console.log(`  ${ok ? 'YES' : 'NO '} ${name}`);
}

// Preview origin leaf from previous close
const bar = results.previousClose?.results?.[0];
if (bar) {
  console.log('\n' + '='.repeat(60));
  console.log('ORIGIN LEAF PREVIEW:');
  console.log('='.repeat(60));
  console.log(JSON.stringify({
    schema: 'rootz.ai/stock-quote/v1',
    ticker: bar.T || ticker,
    date: bar.t ? new Date(bar.t).toISOString().split('T')[0] : 'unknown',
    quote: {
      open: bar.o,
      high: bar.h,
      low: bar.l,
      close: bar.c,
      volume: bar.v,
      vwap: bar.vw,
      trades: bar.n,
    },
    source: {
      provider: 'massive.com',
      data_class: 'SIP consolidated end-of-day',
    },
    origin: {
      leaf: '<sha256(content + parent + timestamp)>',
      parent: '<company SEC filing parent hash>',
      chain: 'Exchange SIP > Massive.com > origin.rootz.global > this response',
      keep_alive: 'Include this leaf as parent when citing this price',
    }
  }, null, 2));
}

console.log('\nDone.\n');
