import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import crypto from "node:crypto";
import { Pool } from "pg";
import type { FlowBlock, FlowPricing, FlowTheme, VerificationFlow } from "../shared/types.js";

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), "data");

export interface OrteyoDb {
  readonly dialect: "postgres" | "sqlite";
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

export function parseJsonCol<T>(val: unknown): T {
  if (typeof val === "string") {
    return JSON.parse(val) as T;
  }
  return val as T;
}

export function toIsoString(val: unknown): string {
  if (val instanceof Date) {
    return val.toISOString();
  }
  return String(val);
}

function toPgPlaceholders(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

class PostgresDb implements OrteyoDb {
  readonly dialect = "postgres" as const;
  private readonly pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString: connectionString.replace("sslmode=require", "sslmode=verify-full"),
      connectionTimeoutMillis: 5_000,
      max: 10,
    });
    // Prevent idle scale-to-zero disconnects from crashing the Express server
    this.pool.on("error", (err) => {
      console.error("[neon-pg] idle client error:", err);
    });
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.pool.query(toPgPlaceholders(sql), params);
    return res.rows as T[];
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
    const res = await this.pool.query(toPgPlaceholders(sql), params);
    return { changes: res.rowCount ?? 0 };
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

class SqliteDb implements OrteyoDb {
  readonly dialect = "sqlite" as const;
  private readonly raw: DatabaseSync;

  constructor(resolvedPath: string) {
    this.raw = new DatabaseSync(resolvedPath);
  }

  private normalizeParams(params: unknown[]): SQLInputValue[] {
    return params.map((p) => (typeof p === "boolean" ? (p ? 1 : 0) : (p as SQLInputValue)));
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.raw.prepare(sql).all(...this.normalizeParams(params)) as T[];
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const row = this.raw.prepare(sql).get(...this.normalizeParams(params)) as T | undefined;
    return row ?? null;
  }

  async run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
    const res = this.raw.prepare(sql).run(...this.normalizeParams(params));
    return { changes: Number(res.changes) };
  }

  async exec(sql: string): Promise<void> {
    this.raw.exec(sql);
  }

  async close(): Promise<void> {
    this.raw.close();
  }
}

const POSTGRES_SCHEMA = `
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
`;

const SQLITE_SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS flows (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    theme_json TEXT NOT NULL,
    blocks_json TEXT NOT NULL,
    pricing_json TEXT NOT NULL,
    retention_minutes INTEGER NOT NULL DEFAULT 60,
    kyb_cache_ttl_hours INTEGER NOT NULL DEFAULT 168,
    strict_liveness_threshold INTEGER NOT NULL DEFAULT 80,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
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
    id_result_json TEXT,
    liveness_result_json TEXT,
    company_result_json TEXT,
    payment_paid INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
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
    officers_json TEXT NOT NULL,
    source TEXT NOT NULL,
    hit_count INTEGER NOT NULL DEFAULT 0,
    total_saved_cents INTEGER NOT NULL DEFAULT 0,
    cached_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS vault_items (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    algorithm TEXT NOT NULL,
    iv BLOB NOT NULL,
    auth_tag BLOB NOT NULL,
    ciphertext BLOB,
    estimated_storage_cost_cents INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    purged_at TEXT
  );

  CREATE TABLE IF NOT EXISTS webhook_endpoints (
    id TEXT PRIMARY KEY,
    url TEXT NOT NULL,
    secret TEXT NOT NULL,
    events_json TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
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
    delivered INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );
`;

export async function createDatabase(dbPath?: string): Promise<OrteyoDb> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  let db: OrteyoDb;

  if (!dbPath && databaseUrl) {
    db = new PostgresDb(databaseUrl);
    try {
      await db.exec(POSTGRES_SCHEMA);
    } catch (err) {
      await db.close().catch(() => undefined);
      const message = err instanceof Error ? err.message : "Unknown database error";
      const safeMessage = message.replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi, "$1[redacted]@");
      throw new Error(`PostgreSQL initialization failed: ${safeMessage}`);
    }
  } else {
    if (!dbPath && process.env.NODE_ENV === "production") {
      throw new Error("DATABASE_URL is required in production; configure a PostgreSQL connection string before starting Orteyo.");
    }
    const resolvedPath = dbPath ?? path.join(DEFAULT_DATA_DIR, "orteyo.db");
    if (resolvedPath !== ":memory:") {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }
    db = new SqliteDb(resolvedPath);
    await db.exec(SQLITE_SCHEMA);
  }

  try {
    await seedDefaults(db);
  } catch (err) {
    await db.close().catch(() => undefined);
    const message = err instanceof Error ? err.message : "Unknown database error";
    const safeMessage = message.replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi, "$1[redacted]@");
    throw new Error(`Database initialization failed while preparing Orteyo data: ${safeMessage}`);
  }
  return db;
}

export function getDefaultBlocks(): FlowBlock[] {
  return [
    {
      id: "blk_welcome",
      type: "welcome",
      title: "Verify your identity & business",
      subtitle: "Takes under 90 seconds. Encrypted and auto-deleted after verification.",
      enabled: true,
      required: true,
      config: { ctaText: "Start verification", showRetentionBadge: true },
    },
    {
      id: "blk_id",
      type: "id_document",
      title: "Government-issued ID",
      subtitle: "Upload or scan your passport, driver's license, or national ID.",
      enabled: true,
      required: true,
      config: { acceptedTypes: ["passport", "drivers_license", "national_id"], requireMrzCheck: true },
    },
    {
      id: "blk_selfie",
      type: "selfie_liveness",
      title: "Live selfie check",
      subtitle: "Quick liveness check to verify you're a real person—not a photo or replay video.",
      enabled: true,
      required: true,
      config: { challenge: "Look directly at the camera and blink once", rejectSpoofs: true },
    },
    {
      id: "blk_company",
      type: "company_lookup",
      title: "Official company check",
      subtitle: "Verify active registration from official corporate registries (cached for instant repeat checks).",
      enabled: true,
      required: false,
      config: { defaultJurisdiction: "US-DE", allowCache: true },
    },
    {
      id: "blk_payment",
      type: "payment",
      title: "Verification fee",
      subtitle: "Review and pay the builder-configured verification fee to complete onboarding.",
      enabled: true,
      required: true,
      config: { paymentMethods: ["card", "apple_pay"] },
    },
    {
      id: "blk_review",
      type: "review_submit",
      title: "Instant decision",
      subtitle: "We send real-time results back to the host app via webhook.",
      enabled: true,
      required: true,
      config: { autoRedirect: false },
    },
  ];
}

export function getDefaultTheme(): FlowTheme {
  return {
    brandName: "Orteyo Demo Fintech",
    primaryColor: "#4f46e5",
    backgroundColor: "#0b1020",
    borderRadius: "rounded",
    logoText: "OD",
  };
}

export function getDefaultPricing(): FlowPricing {
  return {
    currency: "USD",
    chargeEndUser: true,
    userFeeCents: 499,
    baseKycCostCents: 45,
    baseLivenessCostCents: 30,
    baseKybCostCents: 120,
    baseKybCacheHitCostCents: 10,
    storageCostPerMbHourCents: 1,
  };
}

async function seedDefaults(db: OrteyoDb): Promise<void> {
  const existingFlow = await db.get("SELECT id FROM flows LIMIT 1");
  const now = new Date().toISOString();

  if (!existingFlow) {
    const defaultFlow: VerificationFlow = {
      id: "flow_default",
      name: "B2B Merchant Onboarding",
      slug: "b2b-merchant-onboarding",
      description: "Full KYC + Live Selfie + Cached KYB + End-user pass-through fee.",
      theme: getDefaultTheme(),
      blocks: getDefaultBlocks(),
      pricing: getDefaultPricing(),
      retentionMinutes: 60,
      kybCacheTtlHours: 168,
      strictLivenessThreshold: 80,
      createdAt: now,
      updatedAt: now,
    };

    await db.run(
      `INSERT INTO flows (
        id, name, slug, description, theme_json, blocks_json, pricing_json,
        retention_minutes, kyb_cache_ttl_hours, strict_liveness_threshold, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        defaultFlow.id,
        defaultFlow.name,
        defaultFlow.slug,
        defaultFlow.description,
        JSON.stringify(defaultFlow.theme),
        JSON.stringify(defaultFlow.blocks),
        JSON.stringify(defaultFlow.pricing),
        defaultFlow.retentionMinutes,
        defaultFlow.kybCacheTtlHours,
        defaultFlow.strictLivenessThreshold,
        defaultFlow.createdAt,
        defaultFlow.updatedAt,
      ]
    );
  }

  const existingWebhook = await db.get("SELECT id FROM webhook_endpoints LIMIT 1");
  if (!existingWebhook) {
    const secret = `whsec_${crypto.randomBytes(16).toString("hex")}`;
    await db.run(
      `INSERT INTO webhook_endpoints (id, url, secret, events_json, enabled, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        "wh_local_sink",
        "http://localhost:4100/api/webhooks/sink",
        secret,
        JSON.stringify([
          "verification.created",
          "verification.id_verified",
          "verification.liveness_checked",
          "verification.company_checked",
          "verification.completed",
        ]),
        true,
        now,
      ]
    );
  }
}
