import { createRealtime, rawSql } from "@neon/realtime/server";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

export interface NeonAuthUser {
  userId: string;
  email?: string;
  name?: string;
  claims: JWTPayload;
}

let cachedJwksUrl: string | null = null;
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getJwks(jwksUrl: string) {
  if (cachedJwks && cachedJwksUrl === jwksUrl) {
    return cachedJwks;
  }
  cachedJwksUrl = jwksUrl;
  cachedJwks = createRemoteJWKSet(new URL(jwksUrl));
  return cachedJwks;
}

export function isNeonAuthConfigured(): boolean {
  return Boolean(process.env.NEON_AUTH_BASE_URL && process.env.NEON_AUTH_JWKS_URL);
}

export async function verifyNeonAuthHeader(authHeader?: string): Promise<NeonAuthUser | null> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!jwksUrl || !baseUrl) {
    return null;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) return null;

  const issuerOrigin = new URL(baseUrl).origin;
  const { payload } = await jwtVerify(token, getJwks(jwksUrl), {
    issuer: [issuerOrigin, baseUrl],
  });

  if (!payload.sub) return null;
  return {
    userId: payload.sub,
    email: typeof payload.email === "string" ? payload.email : undefined,
    name: typeof payload.name === "string" ? payload.name : undefined,
    claims: payload,
  };
}

export interface RealtimeSessionRow {
  id: string;
  flow_id: string;
  external_user_id: string;
  status: string;
  risk_score: number;
  amount_charged_cents: number;
  wholesale_cost_cents: number;
  builder_margin_cents: number;
  payment_paid: boolean;
  created_at: string;
  updated_at: string;
}

let cachedRealtimeSecret: string | null = null;
let cachedRealtime: ReturnType<typeof createRealtime> | null = null;

export function isNeonRealtimeConfigured(): boolean {
  return Boolean(
    process.env.NEON_REALTIME_SECRET &&
      process.env.NEON_REALTIME_URL &&
      process.env.DATABASE_URL
  );
}

export function getNeonRealtime() {
  const secret = process.env.NEON_REALTIME_SECRET;
  const databaseUrl = process.env.DATABASE_URL;
  if (!secret || !databaseUrl) {
    return null;
  }
  if (cachedRealtime && cachedRealtimeSecret === secret) {
    return cachedRealtime;
  }
  const dbName = new URL(databaseUrl).pathname.replace(/^\//, "") || "neondb";
  cachedRealtimeSecret = secret;
  cachedRealtime = createRealtime({
    secret,
    db: dbName,
  });
  return cachedRealtime;
}

export async function sealSessionsLiveQuery(limit = 30) {
  const realtime = getNeonRealtime();
  if (!realtime) {
    throw new Error("Neon Realtime is not configured");
  }
  const query = rawSql<RealtimeSessionRow>(
    `SELECT id, flow_id, external_user_id, status, risk_score, amount_charged_cents, wholesale_cost_cents, builder_margin_cents, payment_paid, created_at, updated_at
     FROM verification_sessions
     ORDER BY created_at DESC
     LIMIT $1`,
    [limit]
  );
  return realtime.seal({ query });
}
