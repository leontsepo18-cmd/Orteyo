import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
const DEFAULT_DATA_DIR = path.resolve(process.cwd(), "data");
export function createDatabase(dbPath) {
    const resolvedPath = dbPath ?? path.join(DEFAULT_DATA_DIR, "orteyo.db");
    if (resolvedPath !== ":memory:") {
        fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }
    const db = new DatabaseSync(resolvedPath);
    db.exec(`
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
  `);
    seedDefaults(db);
    return db;
}
export function getDefaultBlocks() {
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
export function getDefaultTheme() {
    return {
        brandName: "Orteyo Demo Fintech",
        primaryColor: "#4f46e5",
        backgroundColor: "#0b1020",
        borderRadius: "rounded",
        logoText: "OD",
    };
}
export function getDefaultPricing() {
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
function seedDefaults(db) {
    const existingFlow = db.prepare("SELECT id FROM flows LIMIT 1").get();
    const now = new Date().toISOString();
    if (!existingFlow) {
        const defaultFlow = {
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
        db.prepare(`
      INSERT INTO flows (
        id, name, slug, description, theme_json, blocks_json, pricing_json,
        retention_minutes, kyb_cache_ttl_hours, strict_liveness_threshold, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(defaultFlow.id, defaultFlow.name, defaultFlow.slug, defaultFlow.description, JSON.stringify(defaultFlow.theme), JSON.stringify(defaultFlow.blocks), JSON.stringify(defaultFlow.pricing), defaultFlow.retentionMinutes, defaultFlow.kybCacheTtlHours, defaultFlow.strictLivenessThreshold, defaultFlow.createdAt, defaultFlow.updatedAt);
    }
    const existingWebhook = db.prepare("SELECT id FROM webhook_endpoints LIMIT 1").get();
    if (!existingWebhook) {
        const secret = `whsec_${crypto.randomBytes(16).toString("hex")}`;
        db.prepare(`
      INSERT INTO webhook_endpoints (id, url, secret, events_json, enabled, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run("wh_local_sink", "http://localhost:4100/api/webhooks/sink", secret, JSON.stringify([
            "verification.created",
            "verification.id_verified",
            "verification.liveness_checked",
            "verification.company_checked",
            "verification.completed",
        ]), 1, now);
    }
}
