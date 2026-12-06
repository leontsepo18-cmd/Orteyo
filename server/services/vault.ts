import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { VaultItemMetadata } from "../../shared/types.js";

const DEFAULT_KEY_SEED = process.env.ORTEYO_VAULT_KEY || "orteyo-dev-ephemeral-vault-master-key-32b";

function deriveAesKey(seed: string): Buffer {
  return crypto.createHash("sha256").update(seed).digest();
}

export class EphemeralVaultService {
  private readonly key: Buffer;

  constructor(private readonly db: DatabaseSync, keySeed = DEFAULT_KEY_SEED) {
    this.key = deriveAesKey(keySeed);
  }

  storeImage(params: {
    sessionId: string;
    kind: "id_front" | "id_back" | "selfie";
    dataUrlOrBase64: string;
    mimeType?: string;
    retentionMinutes: number;
    storageCostPerMbHourCents?: number;
  }): VaultItemMetadata {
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

    this.db
      .prepare(
        `INSERT INTO vault_items (
          id, session_id, kind, mime_type, byte_size, sha256, algorithm,
          iv, auth_tag, ciphertext, estimated_storage_cost_cents, created_at, expires_at, purged_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
      )
      .run(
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
        expiresAt.toISOString()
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

  decryptItem(id: string): { mimeType: string; buffer: Buffer } | null {
    this.purgeExpired();
    const row = this.db
      .prepare(
        `SELECT mime_type, iv, auth_tag, ciphertext, purged_at, expires_at
         FROM vault_items WHERE id = ?`
      )
      .get(id) as
      | {
          mime_type: string;
          iv: Uint8Array;
          auth_tag: Uint8Array;
          ciphertext: Uint8Array | null;
          purged_at: string | null;
          expires_at: string;
        }
      | undefined;

    if (!row || row.purged_at || !row.ciphertext) {
      return null;
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      this.purgeItem(id);
      return null;
    }

    const decipher = crypto.createDecipheriv("aes-256-gcm", this.key, Buffer.from(row.iv));
    decipher.setAuthTag(Buffer.from(row.auth_tag));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(row.ciphertext)), decipher.final()]);
    return { mimeType: row.mime_type, buffer: plaintext };
  }

  purgeItem(id: string): boolean {
    const now = new Date().toISOString();
    const result = this.db
      .prepare(
        `UPDATE vault_items
         SET ciphertext = NULL, purged_at = ?
         WHERE id = ? AND purged_at IS NULL`
      )
      .run(now, id);
    return Number(result.changes) > 0;
  }

  purgeExpired(now = new Date()): number {
    const iso = now.toISOString();
    const result = this.db
      .prepare(
        `UPDATE vault_items
         SET ciphertext = NULL, purged_at = ?
         WHERE purged_at IS NULL AND expires_at <= ?`
      )
      .run(iso, iso);
    return Number(result.changes);
  }

  listItems(limit = 50): VaultItemMetadata[] {
    this.purgeExpired();
    const rows = this.db
      .prepare(
        `SELECT id, session_id, kind, mime_type, byte_size, sha256, algorithm,
                estimated_storage_cost_cents, created_at, expires_at, purged_at
         FROM vault_items
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(limit) as Array<{
      id: string;
      session_id: string;
      kind: "id_front" | "id_back" | "selfie";
      mime_type: string;
      byte_size: number;
      sha256: string;
      algorithm: "aes-256-gcm";
      estimated_storage_cost_cents: number;
      created_at: string;
      expires_at: string;
      purged_at: string | null;
    }>;

    return rows.map((r) => ({
      id: r.id,
      sessionId: r.session_id,
      kind: r.kind,
      mimeType: r.mime_type,
      byteSize: r.byte_size,
      sha256: r.sha256,
      algorithm: r.algorithm,
      estimatedStorageCostCents: r.estimated_storage_cost_cents,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      purgedAt: r.purged_at,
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
