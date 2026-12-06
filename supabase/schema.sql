-- Orteyo PostgreSQL Schema (compatible with Neon & Supabase)

CREATE TABLE IF NOT EXISTS flows (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  theme_json JSONB NOT NULL,
  blocks_json JSONB NOT NULL,
  pricing_json JSONB NOT NULL,
  retention_minutes INTEGER NOT NULL DEFAULT 60,
  kyb_cache_ttl_hours INTEGER NOT NULL DEFAULT 168,
  strict_liveness_threshold INTEGER NOT NULL DEFAULT 80,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS verification_sessions (
  id TEXT PRIMARY KEY,
  flow_id TEXT NOT NULL REFERENCES flows(id),
  external_user_id TEXT NOT NULL,
  status TEXT NOT NULL,
  risk_score INTEGER NOT NULL DEFAULT 0,
  amount_charged_cents INTEGER NOT NULL DEFAULT 0,
  wholesale_cost_cents INTEGER NOT NULL DEFAULT 0,
  builder_margin_cents INTEGER NOT NULL DEFAULT 0,
  id_result_json JSONB,
  liveness_result_json JSONB,
  company_result_json JSONB,
  payment_paid BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kyb_cache (
  cache_key TEXT PRIMARY KEY,
  query TEXT NOT NULL,
  jurisdiction TEXT NOT NULL,
  registration_number TEXT NOT NULL,
  legal_name TEXT NOT NULL,
  status TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  incorporated_at TEXT NOT NULL,
  registered_address TEXT NOT NULL,
  officers_json JSONB NOT NULL,
  source TEXT NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 0,
  total_saved_cents INTEGER NOT NULL DEFAULT 0,
  cached_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS vault_items (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  algorithm TEXT NOT NULL,
  iv BYTEA NOT NULL,
  auth_tag BYTEA NOT NULL,
  ciphertext BYTEA,
  estimated_storage_cost_cents INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  purged_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS webhook_endpoints (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  events_json JSONB NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  endpoint_id TEXT NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  event TEXT NOT NULL,
  payload TEXT NOT NULL,
  signature TEXT NOT NULL,
  status_code INTEGER,
  response_body TEXT,
  delivered BOOLEAN NOT NULL DEFAULT FALSE,
  attempts INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
