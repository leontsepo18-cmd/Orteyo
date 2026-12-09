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

Recommended for production vault storage:

- `ORTEYO_VAULT_KEY`: stable secret used to encrypt vault images. Use a randomly generated value with at least 32 bytes of entropy and keep it stable across deploys so stored images remain decryptable. If omitted, the server warns and uses a temporary per-process key; avoid storing production images in that mode.

Optional integrations:

- `NEON_AUTH_BASE_URL` and `NEON_AUTH_JWKS_URL`: both are needed to enable Neon Auth. If either is missing, Auth stays disabled.
- `NEON_REALTIME_SECRET`, `NEON_REALTIME_URL`, and `DATABASE_URL`: all are needed to enable the Realtime endpoint. If any are missing, Realtime stays disabled.

Render's `/api/health` check is local to the service and reports the already initialized database provider without making a separate external health request.
