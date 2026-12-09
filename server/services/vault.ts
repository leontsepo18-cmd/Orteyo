import crypto from "node:crypto";
import { toIsoString, type OrteyoDb } from "../db.js";
import type { VaultItemMetadata } from "../../shared/types.js";

const configuredVaultKey = process.env.ORTEYO_VAULT_KEY?.trim();
const processVaultKey = crypto.randomBytes(32).toString("base64url");
const DEFAULT_KEY_SEED = configuredVaultKey || processVaultKey;

export class VaultConfigurationError extends Error {
  constructor() {
    super("Vault encryption is unavailable because ORTEYO_VAULT_KEY is not configured");
    this.name = "VaultConfigurationError";
  }
}

if (!configuredVaultKey) {
  console.warn(
    "[vault] ORTEYO_VAULT_KEY is unset; using a temporary process key. Configure a stable secret before storing production identity images."
  );
}

function deriveAesKey(seed: string): Buffer {
  return crypto.createHash("sha256").update(seed).digest();
}

export class EphemeralVaultService {
  private readonly key: Buffer;

  constructor(private readonly db: OrteyoDb, keySeed = DEFAULT_KEY_SEED) {
    this.key = deriveAesKey(keySeed);
  }

  async storeImage(params: {
    sessionId: string;
    kind: "id_front" | "id_back" | "selfie";
    dataUrlOrBase64: string;
    mimeType?: string;
    retentionMinutes: number;
    storageCostPerMbHourCents?: number;
  }): Promise<VaultItemMetadata> {
    if (!configuredVaultKey && process.env.NODE_ENV === "production") {
      throw new VaultConfigurationError();
    }
    const parsed = parseBase64Payload(params.dataUrlOrBase64, params.mimeType ?? "image/png");
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(parsed.buffer), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const sha256 = crypto.createHash("sha256").update(parsed.buffer).digest("hex");

    const id = `vlt_${crypto.randomBytes(8).toString("hex")}`;
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + Math.max(1, params.retentionMinutes) * 60_000);

    // Low-cost ephemeral storage estimate (minimum 1 cent if non-empty for visibility, scaled by MB * hours)
    const sizeMb = Math.max(0.01, parsed.buffer.byteLength / (1024 * 1024));
    const hours = Math.max(0.25, params.retentionMinutes / 60);
    const rate = params.storageCostPerMbHourCents ?? 1;
    const estimatedStorageCostCents = Math.max(1, Math.round(sizeMb * hours * rate));

    await this.db.run(
      `INSERT INTO vault_items (
        id, session_id, kind, mime_type, byte_size, sha256, algorithm,
        iv, auth_tag, ciphertext, estimated_storage_cost_cents, created_at, expires_at, purged_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        id,
        params.sessionId,
        params.kind,
        parsed.mimeType,
        parsed.buffer.byteLength,
        sha256,
        "aes-256-gcm",
        iv,
        authTag,
        ciphertext,
        estimatedStorageCostCents,
        createdAt.toISOString(),
        expiresAt.toISOString(),
      ]
    );

    return {
      id,
      sessionId: params.sessionId,
      kind: params.kind,
      mimeType: parsed.mimeType,
      byteSize: parsed.buffer.byteLength,
      sha256,
      algorithm: "aes-256-gcm",
      createdAt: createdAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      purgedAt: null,
      estimatedStorageCostCents,
    };
  }

  async decryptItem(id: string): Promise<{ mimeType: string; buffer: Buffer } | null> {
    await this.purgeExpired();
    const row = await this.db.get<{
      mime_type: string;
      iv: Uint8Array;
      auth_tag: Uint8Array;
      ciphertext: Uint8Array | null;
      purged_at: string | Date | null;
      expires_at: string | Date;
    }>(
      `SELECT mime_type, iv, auth_tag, ciphertext, purged_at, expires_at
       FROM vault_items WHERE id = ?`,
      [id]
    );

    if (!row || row.purged_at || !row.ciphertext) {
      return null;
    }
    if (new Date(toIsoString(row.expires_at)).getTime() <= Date.now()) {
      await this.purgeItem(id);
      return null;
    }

    const decipher = crypto.createDecipheriv("aes-256-gcm", this.key, Buffer.from(row.iv));
    decipher.setAuthTag(Buffer.from(row.auth_tag));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(row.ciphertext)), decipher.final()]);
    return { mimeType: row.mime_type, buffer: plaintext };
  }

  async purgeItem(id: string): Promise<boolean> {
    const now = new Date().toISOString();
    const result = await this.db.run(
      `UPDATE vault_items
       SET ciphertext = NULL, purged_at = ?
       WHERE id = ? AND purged_at IS NULL`,
      [now, id]
    );
    return Number(result.changes) > 0;
  }

  async purgeExpired(now = new Date()): Promise<number> {
    const iso = now.toISOString();
    const result = await this.db.run(
      `UPDATE vault_items
       SET ciphertext = NULL, purged_at = ?
       WHERE purged_at IS NULL AND expires_at <= ?`,
      [iso, iso]
    );
    return Number(result.changes);
  }

  async listItems(limit = 50): Promise<VaultItemMetadata[]> {
    await this.purgeExpired();
    const rows = await this.db.query<{
      id: string;
      session_id: string;
      kind: "id_front" | "id_back" | "selfie";
      mime_type: string;
      byte_size: number;
      sha256: string;
      algorithm: "aes-256-gcm";
      estimated_storage_cost_cents: number;
      created_at: string | Date;
      expires_at: string | Date;
      purged_at: string | Date | null;
    }>(
      `SELECT id, session_id, kind, mime_type, byte_size, sha256, algorithm,
              estimated_storage_cost_cents, created_at, expires_at, purged_at
       FROM vault_items
       ORDER BY created_at DESC
       LIMIT ?`,
      [limit]
    );

    return rows.map((r) => ({
      id: r.id,
      sessionId: r.session_id,
      kind: r.kind,
      mimeType: r.mime_type,
      byteSize: r.byte_size,
      sha256: r.sha256,
      algorithm: r.algorithm,
      estimatedStorageCostCents: r.estimated_storage_cost_cents,
      createdAt: toIsoString(r.created_at),
      expiresAt: toIsoString(r.expires_at),
      purgedAt: r.purged_at ? toIsoString(r.purged_at) : null,
    }));
  }
}

function parseBase64Payload(input: string, fallbackMime: string): { mimeType: string; buffer: Buffer } {
  const dataUrlMatch = /^data:([^;]+);base64,(.+)$/s.exec(input.trim());
  if (dataUrlMatch) {
    return {
      mimeType: dataUrlMatch[1],
      buffer: Buffer.from(dataUrlMatch[2], "base64"),
    };
  }
  const clean = input.trim();
  // Support raw base64 or plain synthetic text payloads in tests
  const isBase64 = /^[A-Za-z0-9+/=\r\n]+$/.test(clean) && clean.length >= 8;
  return {
    mimeType: fallbackMime,
    buffer: isBase64 ? Buffer.from(clean, "base64") : Buffer.from(clean, "utf8"),
  };
}
