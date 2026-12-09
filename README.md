# Orteyo

Orteyo is a hosted KYC/KYB demo with encrypted short-window ID storage, cached company lookups, webhooks, a flow builder, and an MCP endpoint.

## Quickstart

Requires Node.js 22.13 or newer. Copy `.env.example` to `.env.local`; set `DATABASE_URL` to use PostgreSQL, or leave it unset for local SQLite. Production requires a stable `ORTEYO_VAULT_KEY` before storing identity images.

```powershell
npm ci
npm run dev
```

The API uses `http://localhost:4100` by default. To build and run the production app locally:

```powershell
npm run build
npm start
```

The server listens on `0.0.0.0:$PORT` (default `4100`). Render uses `npm ci --include=dev && npm run build`, `npm start`, and `/api/health`; see [render.yaml](render.yaml) and [DEPLOYMENT.md](DEPLOYMENT.md).

> The hosted demo is not an authenticated production KYC service. Do not submit real identity data. Configure authentication and tenant authorization before connecting real users.

## Health check

```sh
curl -i https://orteyo-exp8.onrender.com/api/health
```

```powershell
Invoke-RestMethod -Uri 'https://orteyo-exp8.onrender.com/api/health' -Method Get
```

Health is a fast process/readiness response and reports the initialized database provider without making a separate upstream call.

## MCP over HTTP

Send one JSON-RPC message per `POST /api/mcp`. The 2026-07-28 transport is stateless: every request carries protocol metadata, with no session ID. Legacy clients can still use `initialize` without the modern protocol header. The 2026 revision replaces that handshake with `server/discover`.

### Discover and list tools (2026-07-28)

```sh
curl -sS https://orteyo-exp8.onrender.com/api/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H 'MCP-Protocol-Version: 2026-07-28' \
  -H 'Mcp-Method: server/discover' \
  -d '{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}'

curl -sS https://orteyo-exp8.onrender.com/api/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H 'MCP-Protocol-Version: 2026-07-28' \
  -H 'Mcp-Method: tools/list' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}'
```

### Look up a company with `tools/call`

```sh
curl -sS https://orteyo-exp8.onrender.com/api/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H 'MCP-Protocol-Version: 2026-07-28' \
  -H 'Mcp-Method: tools/call' \
  -H 'Mcp-Name: orteyo_lookup_company' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"orteyo_lookup_company","arguments":{"query":"STRIPE PAYMENTS COMPANY","jurisdiction":"US-DE"},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}'
```

PowerShell uses the same stateless request envelope:

```powershell
$uri = 'https://orteyo-exp8.onrender.com/api/mcp'
$headers = @{
  'MCP-Protocol-Version' = '2026-07-28'
  'Mcp-Method' = 'tools/call'
  'Mcp-Name' = 'orteyo_lookup_company'
  'Accept' = 'application/json, text/event-stream'
}
$body = @{
  jsonrpc = '2.0'; id = 3; method = 'tools/call'
  params = @{
    name = 'orteyo_lookup_company'
    arguments = @{ query = 'STRIPE PAYMENTS COMPANY'; jurisdiction = 'US-DE' }
    _meta = @{
      'io.modelcontextprotocol/protocolVersion' = '2026-07-28'
      'io.modelcontextprotocol/clientCapabilities' = @{}
    }
  }
} | ConvertTo-Json -Depth 10 -Compress
Invoke-RestMethod -Uri $uri -Method Post -Headers $headers -ContentType 'application/json' -Body $body
```

For a legacy client, post `initialize` with `protocolVersion: "2025-11-25"` and no 2026 transport headers, then send `tools/list` or `tools/call` directly. No MCP session is required or created. Modern `_meta` is protocol metadata only; client identity and custom metadata are unverified and never establish tenant or authorization context. The HTTP mirror headers are checked against the JSON-RPC body.

## Webhook setup and signature verification

Register a public HTTPS receiver. The generated signing secret is returned once; store it as a secret in your receiver environment. Endpoint listing intentionally omits it.

```sh
curl -sS https://orteyo-exp8.onrender.com/api/webhooks/endpoints \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://your-domain.example/hooks/orteyo","events":["verification.completed"]}'
```

PowerShell:

```powershell
$payload = @{ url = 'https://your-domain.example/hooks/orteyo'; events = @('verification.completed') } | ConvertTo-Json -Compress
Invoke-RestMethod -Uri 'https://orteyo-exp8.onrender.com/api/webhooks/endpoints' -Method Post -ContentType 'application/json' -Body $payload
```

Orteyo sends `X-Orteyo-Signature: t=<unix-seconds>,v1=<hex-hmac>`. The HMAC-SHA256 input is the timestamp, a period, and the **exact raw request body bytes**. Reject timestamps more than five minutes from your current time and compare signatures in constant time. In this PowerShell example, set `$WebhookSecret` from your secret store and `$RawBody` to the exact body received by your HTTP handler:

```powershell
$parts = @{}
foreach ($part in $SignatureHeader -split ',') { $kv = $part.Trim() -split '=', 2; $parts[$kv[0]] = $kv[1] }
$timestamp = [long]$parts.t
if ([math]::Abs([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - $timestamp) -gt 300) { throw 'Webhook timestamp expired' }
$hmac = [System.Security.Cryptography.HMACSHA256]::new([Text.Encoding]::UTF8.GetBytes($WebhookSecret))
try {
  $signedBytes = [Text.Encoding]::UTF8.GetBytes("$timestamp.$RawBody")
  $expected = $hmac.ComputeHash($signedBytes)
  $received = [Convert]::FromHexString($parts.v1)
  if (-not [System.Security.Cryptography.CryptographicOperations]::FixedTimeEquals($expected, $received)) { throw 'Invalid webhook signature' }
} finally { $hmac.Dispose() }
```

Webhook body format is `{ "id", "type", "createdAt", "data" }`. Keep secrets and raw identity payloads out of logs. Full deployment variables and behavior are documented in [DEPLOYMENT.md](DEPLOYMENT.md).
