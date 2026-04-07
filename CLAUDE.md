# Origin SEC Registry — Build Instructions

## Quick Start
```bash
cd sec-registry
npm install
node src/seed-wave.js          # Create Wave Systems first entry
node src/puller.js sample      # Pull 25 sample companies
node src/puller.js all         # Pull all 8,000+ companies
node src/extractor.js --top25  # Extract Fortune 500 profiles (needs .env with ANTHROPIC_API_KEY)
node src/server.js             # Start API server (port 3300 default)
```

## Deploy to Server
```bash
scp -i ~/.ssh/rootz_deploy src/* ubuntu@141.148.25.214:/var/www/origin.rootz.global/src/
ssh -i ~/.ssh/rootz_deploy ubuntu@141.148.25.214 "pm2 restart origin-registry"
```

## MCP Testing
```bash
# Local stdio test
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | node src/mcp-server.js

# Remote HTTP test
curl -X POST https://origin.rootz.global/mcp -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"origin_company","arguments":{"ticker":"AAPL"}}}'
```

## Key Rules
- SSH key: always use `rootz_deploy` (passwordless), NOT `rootz_server` (passphrase)
- Stop PM2 before overwriting database: `pm2 stop origin-registry` then scp then `pm2 start`
- SEC rate limit: 10 req/sec max, we use 8 req/sec
- API key: in `.env` file, never in git or chat
- Serve HTML to AI web fetchers (claudebot, gptbot), JSON to API clients (curl, scripts)
