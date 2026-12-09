# Production build and deployment

## Commands

Render uses these exact commands from the repository root:

- Build: `npm ci --include=dev && npm run build`
- Start: `npm start`

The build command includes `devDependencies` because Vite, TypeScript, and their build plugins are build-time tools. The Render service sets `NODE_ENV=production`; `--include=dev` keeps those tools available during the build without shipping them as runtime dependencies.

To reproduce the production build locally, run `npm run build` and then `npm start`. The server listens on `0.0.0.0:$PORT`, using port `4100` when `PORT` is unset.

## Environment variables

Required on Render:

- `DATABASE_URL`: PostgreSQL connection string. Use Neon's pooled connection string for app traffic. Production startup fails with a clear message if it is missing; local development can use SQLite without this variable.

Required to store production vault images:

- `ORTEYO_VAULT_KEY`: stable secret used to encrypt vault images. Use a randomly generated value with at least 32 bytes of entropy and keep it stable across deploys so stored images remain decryptable. Production refuses identity-image storage when it is missing; local development may use a temporary per-process key.

Optional integrations:

- `NEON_AUTH_BASE_URL` and `NEON_AUTH_JWKS_URL`: both are needed to enable Neon Auth. If either is missing, Auth stays disabled.
- `NEON_REALTIME_SECRET`, `NEON_REALTIME_URL`, and `DATABASE_URL`: all are needed to enable the Realtime endpoint. If any are missing, Realtime stays disabled.
- `VITE_NEON_AUTH_URL` and `VITE_NEON_REALTIME_URL`: optional client-side URLs for the corresponding Neon Auth and Realtime integrations. Leave them unset to keep those frontend integrations disabled.

Webhook signing secrets are generated per endpoint and shown only in the create response. Endpoint-list responses never include signing secrets. Set the frontend/server API behind an authenticated gateway before using real identity data: the current demo API does not yet enforce user authentication or per-tenant authorization. Upload routes have in-process IP rate limits and size limits, but those controls are not a substitute for authentication or distributed rate limiting.

See `.env.example` for the complete variable list. There is no shared webhook-secret environment variable.

Render's `/api/health` check is local to the service and reports the already initialized database provider without making a separate external health request.

## MCP and webhook smoke examples

The HTTP MCP endpoint accepts one JSON-RPC request per `POST /api/mcp`. It supports stateless MCP `2026-07-28` requests with per-request metadata and mirrored headers, and the legacy `initialize` handshake for clients using an earlier version. It does not create or require `Mcp-Session-Id` state. See the [MCP 2026-07-28 specification](https://github.com/modelcontextprotocol/modelcontextprotocol/tree/main/docs/specification/2026-07-28) and [README.md](README.md) for copy-paste `curl` and PowerShell examples for health, `server/discover`, `tools/list`, `tools/call`, and webhook HMAC verification.

Modern client-supplied `_meta` is unverified protocol metadata; it is not used for tenant selection, authorization, or routing. The server validates protocol and mirrored method/name values against each request body and does not echo client metadata in response headers. The previous version of this section used initialize-first requests; initialize remains supported only for legacy clients.

```sh
curl -sS https://orteyo-exp8.onrender.com/api/mcp \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"my-app","version":"1.0.0"}}}'

curl -sS https://orteyo-exp8.onrender.com/api/mcp \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'

curl -sS https://orteyo-exp8.onrender.com/api/mcp \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"orteyo_lookup_company","arguments":{"query":"STRIPE PAYMENTS COMPANY","jurisdiction":"US-DE"}}}'
```

`GET /api/mcp/tools` returns tool metadata. `GET /api/mcp` returns `405` with a pointer to the POST endpoint. Invalid JSON is `400`; JSON-RPC request errors use the standard `jsonrpc`, `id`, and `error` fields. A company absent from the demo seed registry is labeled as a synthetic demo fallback and is not a verified registry match. Live GLEIF lookup is optional and times out quickly.

Webhook deliveries use a JSON envelope `{ "id", "type", "createdAt", "data" }`. `X-Orteyo-Signature` uses `t=<unix-seconds>,v1=<hex-hmac>` and signs `<timestamp>.<exact-raw-body>` with HMAC-SHA256. Receivers should compare signatures in constant time and reject timestamps older than five minutes. Configure a public HTTPS destination; delivery follows no redirects and times out after 3.5 seconds.
