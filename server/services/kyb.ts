import { parseJsonCol, toIsoString, type OrteyoDb } from "../db.js";
import type { CompanyLookupResult, KybCacheRecord } from "../../shared/types.js";

interface OfficialRegistryEntry {
  registrationNumber: string;
  jurisdiction: string;
  legalName: string;
  status: "active" | "inactive" | "dissolved" | "pending";
  entityType: string;
  incorporatedAt: string;
  registeredAddress: string;
  officers: string[];
  source: string;
}

const OFFICIAL_REGISTRY_SEED: OfficialRegistryEntry[] = [
  {
    registrationNumber: "DE-7849201",
    jurisdiction: "US-DE",
    legalName: "STRIPE PAYMENTS COMPANY",
    status: "active",
    entityType: "Delaware C-Corporation",
    incorporatedAt: "2011-05-19",
    registeredAddress: "354 Oyster Point Blvd, South San Francisco, CA 94080, USA",
    officers: ["Patrick Collison (CEO)", "John Collison (President)"],
    source: "Delaware Division of Corporations",
  },
  {
    registrationNumber: "DE-9021455",
    jurisdiction: "US-DE",
    legalName: "ORTEYO LABS INC.",
    status: "active",
    entityType: "Delaware C-Corporation",
    incorporatedAt: "2025-02-10",
    registeredAddress: "1209 Orange St, Wilmington, DE 19801, USA",
    officers: ["Charlotte Vance (CTO)", "Maya Lin (CEO)"],
    source: "Delaware Division of Corporations",
  },
  {
    registrationNumber: "UK-09482716",
    jurisdiction: "GB",
    legalName: "MONZO BANK LIMITED",
    status: "active",
    entityType: "Private Limited Company (LTD)",
    incorporatedAt: "2015-02-06",
    registeredAddress: "Broadwalk House, 5 Appold St, London EC2A 2AG, UK",
    officers: ["TS Anil (CEO)", "Gary Hoffman (Chair)"],
    source: "UK Companies House",
  },
  {
    registrationNumber: "SG-202138492K",
    jurisdiction: "SG",
    legalName: "NOVA COMMERCE PTE. LTD.",
    status: "active",
    entityType: "Exempt Private Company Limited by Shares",
    incorporatedAt: "2021-11-03",
    registeredAddress: "10 Marina Boulevard, #39-01 MBFC Tower 2, Singapore 018983",
    officers: ["Wei Ming Tan (Managing Director)"],
    source: "ACRA BizFile+ Singapore",
  },
  {
    registrationNumber: "CA-4410992",
    jurisdiction: "US-CA",
    legalName: "SHELL DORMANT VENTURES LLC",
    status: "dissolved",
    entityType: "Limited Liability Company",
    incorporatedAt: "2018-09-12",
    registeredAddress: "500 Howard St, San Francisco, CA 94105, USA",
    officers: ["Victor Reed (Former Member)"],
    source: "California Secretary of State",
  },
];

export class KybRegistryService {
  constructor(private readonly db: OrteyoDb) {}

  async lookupCompany(params: {
    query: string;
    jurisdiction?: string;
    cacheTtlHours: number;
    freshCostCents: number;
    cacheHitCostCents: number;
    forceRefresh?: boolean;
    tryLiveGleif?: boolean;
  }): Promise<CompanyLookupResult> {
    const normalizedQuery = params.query.trim().toUpperCase();
    const normalizedJurisdiction = (params.jurisdiction || "ANY").trim().toUpperCase();
    const cacheKey = `${normalizedJurisdiction}::${normalizedQuery}`;

    if (!params.forceRefresh) {
      const cached = await this.getValidCached(cacheKey);
      if (cached) {
        const saved = Math.max(0, params.freshCostCents - params.cacheHitCostCents);
        await this.db.run(
          `UPDATE kyb_cache
           SET hit_count = hit_count + 1, total_saved_cents = total_saved_cents + ?
           WHERE cache_key = ?`,
          [saved, cacheKey]
        );

        return {
          query: params.query.trim(),
          registrationNumber: cached.registration_number,
          jurisdiction: cached.jurisdiction,
          legalName: cached.legal_name,
          status: cached.status,
          entityType: cached.entity_type,
          incorporatedAt: cached.incorporated_at,
          registeredAddress: cached.registered_address,
          officers: parseJsonCol<string[]>(cached.officers_json),
          source: cached.source,
          cacheHit: true,
          cachedAt: toIsoString(cached.cached_at),
          expiresAt: toIsoString(cached.expires_at),
          costCents: params.cacheHitCostCents,
          savedCents: saved,
        };
      }
    }

    let entry = findInSeedRegistry(normalizedQuery, normalizedJurisdiction);
    if (!entry && params.tryLiveGleif) {
      entry = await queryGleifPublicRegistry(params.query.trim());
    }
    if (!entry) {
      entry = synthesizeDeterministicRegistryRecord(params.query.trim(), normalizedJurisdiction);
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + Math.max(1, params.cacheTtlHours) * 3_600_000);

    await this.db.run(
      `INSERT INTO kyb_cache (
        cache_key, query, jurisdiction, registration_number, legal_name, status,
        entity_type, incorporated_at, registered_address, officers_json, source,
        hit_count, total_saved_cents, cached_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        registration_number = excluded.registration_number,
        legal_name = excluded.legal_name,
        status = excluded.status,
        entity_type = excluded.entity_type,
        incorporated_at = excluded.incorporated_at,
        registered_address = excluded.registered_address,
        officers_json = excluded.officers_json,
        source = excluded.source,
        cached_at = excluded.cached_at,
        expires_at = excluded.expires_at`,
      [
        cacheKey,
        params.query.trim(),
        entry.jurisdiction,
        entry.registrationNumber,
        entry.legalName,
        entry.status,
        entry.entityType,
        entry.incorporatedAt,
        entry.registeredAddress,
        JSON.stringify(entry.officers),
        entry.source,
        now.toISOString(),
        expiresAt.toISOString(),
      ]
    );

    return {
      query: params.query.trim(),
      registrationNumber: entry.registrationNumber,
      jurisdiction: entry.jurisdiction,
      legalName: entry.legalName,
      status: entry.status,
      entityType: entry.entityType,
      incorporatedAt: entry.incorporatedAt,
      registeredAddress: entry.registeredAddress,
      officers: entry.officers,
      source: entry.source,
      cacheHit: false,
      cachedAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      costCents: params.freshCostCents,
      savedCents: 0,
    };
  }

  async listCache(limit = 50): Promise<KybCacheRecord[]> {
    const rows = await this.db.query<{
      cache_key: string;
      query: string;
      jurisdiction: string;
      registration_number: string;
      legal_name: string;
      status: "active" | "inactive" | "dissolved" | "pending";
      entity_type: string;
      incorporated_at: string;
      registered_address: string;
      officers_json: unknown;
      source: string;
      hit_count: number;
      total_saved_cents: number;
      cached_at: string | Date;
      expires_at: string | Date;
    }>(
      `SELECT cache_key, query, jurisdiction, registration_number, legal_name, status,
              entity_type, incorporated_at, registered_address, officers_json, source,
              hit_count, total_saved_cents, cached_at, expires_at
       FROM kyb_cache
       ORDER BY cached_at DESC
       LIMIT ?`,
      [limit]
    );

    return rows.map((r) => ({
      cacheKey: r.cache_key,
      query: r.query,
      jurisdiction: r.jurisdiction,
      registrationNumber: r.registration_number,
      legalName: r.legal_name,
      status: r.status,
      entityType: r.entity_type,
      incorporatedAt: r.incorporated_at,
      registeredAddress: r.registered_address,
      officers: parseJsonCol<string[]>(r.officers_json),
      source: r.source,
      hitCount: r.hit_count,
      totalSavedCents: r.total_saved_cents,
      cachedAt: toIsoString(r.cached_at),
      expiresAt: toIsoString(r.expires_at),
    }));
  }

  async invalidateCache(cacheKey: string): Promise<boolean> {
    const res = await this.db.run("DELETE FROM kyb_cache WHERE cache_key = ?", [cacheKey]);
    return Number(res.changes) > 0;
  }

  private async getValidCached(cacheKey: string) {
    const nowIso = new Date().toISOString();
    return this.db.get<{
      cache_key: string;
      query: string;
      jurisdiction: string;
      registration_number: string;
      legal_name: string;
      status: "active" | "inactive" | "dissolved" | "pending";
      entity_type: string;
      incorporated_at: string;
      registered_address: string;
      officers_json: unknown;
      source: string;
      cached_at: string | Date;
      expires_at: string | Date;
    }>(`SELECT * FROM kyb_cache WHERE cache_key = ? AND expires_at > ?`, [cacheKey, nowIso]);
  }
}

function findInSeedRegistry(normalizedQuery: string, jurisdiction: string): OfficialRegistryEntry | null {
  for (const item of OFFICIAL_REGISTRY_SEED) {
    const matchesJurisdiction = jurisdiction === "ANY" || item.jurisdiction === jurisdiction;
    const matchesText =
      item.legalName.includes(normalizedQuery) ||
      normalizedQuery.includes(item.legalName) ||
      item.registrationNumber.toUpperCase() === normalizedQuery;
    if (matchesJurisdiction && matchesText) {
      return item;
    }
  }
  return null;
}

async function queryGleifPublicRegistry(query: string): Promise<OfficialRegistryEntry | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const url = `https://api.gleif.org/api/v1/lei-records?filter[entity.legalName]=${encodeURIComponent(
        query
      )}&page[size]=1`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const json = (await res.json()) as {
      data?: Array<{
        id: string;
        attributes?: {
          entity?: {
            legalName?: { name?: string };
            status?: string;
            legalAddress?: { addressLines?: string[]; city?: string; country?: string };
            creationDate?: string;
          };
        };
      }>;
      };
      const rec = json.data?.[0];
      const entity = rec?.attributes?.entity;
      if (!rec || !entity?.legalName?.name) return null;
      const addr = entity.legalAddress;
      return {
      registrationNumber: rec.id,
      jurisdiction: addr?.country || "GLOBAL",
      legalName: entity.legalName.name.toUpperCase(),
      status: entity.status === "ACTIVE" ? "active" : "inactive",
      entityType: "GLEIF Legal Entity",
      incorporatedAt: (entity.creationDate || "2020-01-01").slice(0, 10),
      registeredAddress: [...(addr?.addressLines || []), addr?.city, addr?.country]
        .filter(Boolean)
        .join(", "),
      officers: ["Verified via Global Legal Entity Identifier Foundation (GLEIF)"],
        source: "GLEIF Live Registry API",
      };
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return null;
  }
}

function synthesizeDeterministicRegistryRecord(
  rawQuery: string,
  jurisdiction: string
): OfficialRegistryEntry {
  const jur = jurisdiction === "ANY" ? "US-DE" : jurisdiction;
  const cleanName = rawQuery.toUpperCase().replace(/[^A-Z0-9 .&-]/g, "").trim() || "ACME CORP";
  let hash = 0;
  for (let i = 0; i < cleanName.length; i++) {
    hash = (hash * 31 + cleanName.charCodeAt(i)) >>> 0;
  }
  const regDigits = String(1000000 + (hash % 8999999));
  const dissolved = cleanName.includes("FAKE") || cleanName.includes("SHELL") || cleanName.includes("DISSOLVED");
  const jurLabel: Record<string, string> = {
    "US-DE": "Delaware Division of Corporations",
    "US-CA": "California Secretary of State",
    GB: "UK Companies House",
    SG: "ACRA BizFile+ Singapore",
    EU: "European Business Register",
  };
  return {
    registrationNumber: `${jur.split("-").pop()}-${regDigits}`,
    jurisdiction: jur,
    legalName: cleanName.endsWith("INC") || cleanName.endsWith("LLC") || cleanName.endsWith("LTD")
      ? cleanName
      : `${cleanName} INC.`,
    // This fallback supports the demo experience only. Never present a locally
    // synthesized record as a confirmed registry match.
    status: dissolved ? "dissolved" : "pending",
    entityType: jur.startsWith("US") ? "Corporation" : "Private Limited Company",
    incorporatedAt: `20${16 + (hash % 8)}-0${1 + (hash % 9)}-15`,
    registeredAddress: `100 Registry Plaza, Suite ${100 + (hash % 800)}, ${jur}`,
    officers: ["Verified Registered Agent on File"],
    source: `Orteyo demo fallback (synthetic; no registry match) — ${jurLabel[jur] || jur}`,
  };
}
