import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type {
  AnalyticsSummary,
  VerificationFlow,
  VerificationSession,
  VerificationStatus,
} from "../../shared/types.js";
import { analyzeIdDocument, analyzeSelfieLiveness, type AnalyzeIdInput, type AnalyzeLivenessInput } from "./kyc.js";
import { KybRegistryService } from "./kyb.js";
import { EphemeralVaultService } from "./vault.js";
import { WebhookService } from "./webhooks.js";

export class OrteyoService {
  readonly vault: EphemeralVaultService;
  readonly kyb: KybRegistryService;
  readonly webhooks: WebhookService;

  constructor(
    private readonly db: DatabaseSync,
    localSinkHandler?: (event: string, payload: unknown, signature: string) => void
  ) {
    this.vault = new EphemeralVaultService(db);
    this.kyb = new KybRegistryService(db);
    this.webhooks = new WebhookService(db, localSinkHandler);
  }

  listFlows(): VerificationFlow[] {
    const rows = this.db
      .prepare("SELECT * FROM flows ORDER BY created_at ASC")
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapFlowRow);
  }

  getFlow(idOrSlug: string): VerificationFlow | null {
    const row = this.db
      .prepare("SELECT * FROM flows WHERE id = ? OR slug = ?")
      .get(idOrSlug, idOrSlug) as Record<string, unknown> | undefined;
    return row ? mapFlowRow(row) : null;
  }

  updateFlow(id: string, flow: VerificationFlow): VerificationFlow {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE flows SET
          name = ?, description = ?, theme_json = ?, blocks_json = ?, pricing_json = ?,
          retention_minutes = ?, kyb_cache_ttl_hours = ?, strict_liveness_threshold = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        flow.name,
        flow.description,
        JSON.stringify(flow.theme),
        JSON.stringify(flow.blocks),
        JSON.stringify(flow.pricing),
        flow.retentionMinutes,
        flow.kybCacheTtlHours,
        flow.strictLivenessThreshold,
        now,
        id
      );
    return this.getFlow(id)!;
  }

  async createSession(params: {
    flowId?: string;
    externalUserId: string;
  }): Promise<VerificationSession> {
    const flow = this.getFlow(params.flowId || "flow_default") || this.listFlows()[0];
    if (!flow) throw new Error("No verification flow configured");

    const id = `ver_${crypto.randomBytes(8).toString("hex")}`;
    const now = new Date().toISOString();
    const amountChargedCents = flow.pricing.chargeEndUser ? flow.pricing.userFeeCents : 0;

    this.db
      .prepare(
        `INSERT INTO verification_sessions (
          id, flow_id, external_user_id, status, risk_score,
          amount_charged_cents, wholesale_cost_cents, builder_margin_cents,
          payment_paid, created_at, updated_at
        ) VALUES (?, ?, ?, 'created', 0, ?, 0, ?, 0, ?, ?)`
      )
      .run(id, flow.id, params.externalUserId, amountChargedCents, amountChargedCents, now, now);

    const session = this.getSession(id)!;
    await this.webhooks.dispatch(id, "verification.created", {
      sessionId: id,
      flowId: flow.id,
      externalUserId: params.externalUserId,
      status: session.status,
    });
    return session;
  }

  getSession(id: string): VerificationSession | null {
    const row = this.db
      .prepare("SELECT * FROM verification_sessions WHERE id = ?")
      .get(id) as Record<string, unknown> | undefined;
    return row ? mapSessionRow(row) : null;
  }

  listSessions(limit = 30): VerificationSession[] {
    const rows = this.db
      .prepare("SELECT * FROM verification_sessions ORDER BY created_at DESC LIMIT ?")
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map(mapSessionRow);
  }

  async submitIdStep(
    sessionId: string,
    input: AnalyzeIdInput
  ): Promise<VerificationSession> {
    const session = this.mustGetSession(sessionId);
    const flow = this.getFlow(session.flowId)!;

    let vaultItemId: string | undefined;
    if (input.imageBase64) {
      const stored = this.vault.storeImage({
        sessionId,
        kind: "id_front",
        dataUrlOrBase64: input.imageBase64,
        retentionMinutes: flow.retentionMinutes,
        storageCostPerMbHourCents: flow.pricing.storageCostPerMbHourCents,
      });
      vaultItemId = stored.id;
    }

    const idResult = analyzeIdDocument(input, vaultItemId);
    const nextWholesale = session.wholesaleCostCents + flow.pricing.baseKycCostCents;
    const margin = session.amountChargedCents - nextWholesale;

    this.db
      .prepare(
        `UPDATE verification_sessions
         SET id_result_json = ?, status = 'in_progress', wholesale_cost_cents = ?,
             builder_margin_cents = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(JSON.stringify(idResult), nextWholesale, margin, new Date().toISOString(), sessionId);

    const updated = this.recalculateSessionDecision(sessionId, false);
    await this.webhooks.dispatch(sessionId, "verification.id_verified", {
      sessionId,
      externalUserId: updated.externalUserId,
      idResult,
    });
    return updated;
  }

  async submitLivenessStep(
    sessionId: string,
    input: Omit<AnalyzeLivenessInput, "strictThreshold">
  ): Promise<VerificationSession> {
    const session = this.mustGetSession(sessionId);
    const flow = this.getFlow(session.flowId)!;

    let vaultItemId: string | undefined;
    if (input.imageBase64) {
      const stored = this.vault.storeImage({
        sessionId,
        kind: "selfie",
        dataUrlOrBase64: input.imageBase64,
        retentionMinutes: flow.retentionMinutes,
        storageCostPerMbHourCents: flow.pricing.storageCostPerMbHourCents,
      });
      vaultItemId = stored.id;
    }

    const livenessResult = analyzeSelfieLiveness(
      {
        ...input,
        strictThreshold: flow.strictLivenessThreshold,
      },
      vaultItemId
    );

    const nextWholesale = session.wholesaleCostCents + flow.pricing.baseLivenessCostCents;
    const margin = session.amountChargedCents - nextWholesale;

    this.db
      .prepare(
        `UPDATE verification_sessions
         SET liveness_result_json = ?, status = 'in_progress', wholesale_cost_cents = ?,
             builder_margin_cents = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(JSON.stringify(livenessResult), nextWholesale, margin, new Date().toISOString(), sessionId);

    const updated = this.recalculateSessionDecision(sessionId, false);
    await this.webhooks.dispatch(sessionId, "verification.liveness_checked", {
      sessionId,
      externalUserId: updated.externalUserId,
      livenessResult,
    });
    return updated;
  }

  async submitCompanyStep(
    sessionId: string,
    params: { query: string; jurisdiction?: string; forceRefresh?: boolean; tryLiveGleif?: boolean }
  ): Promise<VerificationSession> {
    const session = this.mustGetSession(sessionId);
    const flow = this.getFlow(session.flowId)!;

    const companyResult = await this.kyb.lookupCompany({
      query: params.query,
      jurisdiction: params.jurisdiction,
      cacheTtlHours: flow.kybCacheTtlHours,
      freshCostCents: flow.pricing.baseKybCostCents,
      cacheHitCostCents: flow.pricing.baseKybCacheHitCostCents,
      forceRefresh: params.forceRefresh,
      tryLiveGleif: params.tryLiveGleif,
    });

    const nextWholesale = session.wholesaleCostCents + companyResult.costCents;
    const margin = session.amountChargedCents - nextWholesale;

    this.db
      .prepare(
        `UPDATE verification_sessions
         SET company_result_json = ?, status = 'in_progress', wholesale_cost_cents = ?,
             builder_margin_cents = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(JSON.stringify(companyResult), nextWholesale, margin, new Date().toISOString(), sessionId);

    const updated = this.recalculateSessionDecision(sessionId, false);
    await this.webhooks.dispatch(sessionId, "verification.company_checked", {
      sessionId,
      externalUserId: updated.externalUserId,
      companyResult,
    });
    return updated;
  }

  async completeSession(
    sessionId: string,
    options?: { markPaid?: boolean }
  ): Promise<VerificationSession> {
    if (options?.markPaid) {
      this.db
        .prepare("UPDATE verification_sessions SET payment_paid = 1, updated_at = ? WHERE id = ?")
        .run(new Date().toISOString(), sessionId);
    }

    const updated = this.recalculateSessionDecision(sessionId, true);
    await this.webhooks.dispatch(sessionId, "verification.completed", {
      sessionId,
      externalUserId: updated.externalUserId,
      status: updated.status,
      riskScore: updated.riskScore,
      amountChargedCents: updated.amountChargedCents,
      wholesaleCostCents: updated.wholesaleCostCents,
      builderMarginCents: updated.builderMarginCents,
    });
    return updated;
  }

  getAnalytics(): AnalyticsSummary {
    const sessStats = this.db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
          SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
          SUM(CASE WHEN status = 'needs_review' THEN 1 ELSE 0 END) AS needs_review,
          COALESCE(SUM(amount_charged_cents), 0) AS revenue,
          COALESCE(SUM(wholesale_cost_cents), 0) AS wholesale,
          COALESCE(SUM(builder_margin_cents), 0) AS margin
         FROM verification_sessions`
      )
      .get() as Record<string, number>;

    const kybStats = this.db
      .prepare(
        `SELECT
          COALESCE(SUM(hit_count), 0) AS hits,
          COALESCE(SUM(total_saved_cents), 0) AS saved
         FROM kyb_cache`
      )
      .get() as Record<string, number>;

    this.vault.purgeExpired();
    const vaultStats = this.db
      .prepare(
        `SELECT
          SUM(CASE WHEN purged_at IS NULL THEN 1 ELSE 0 END) AS active,
          SUM(CASE WHEN purged_at IS NOT NULL THEN 1 ELSE 0 END) AS purged
         FROM vault_items`
      )
      .get() as Record<string, number>;

    const whStats = this.db
      .prepare("SELECT SUM(CASE WHEN delivered = 1 THEN 1 ELSE 0 END) AS delivered FROM webhook_deliveries")
      .get() as Record<string, number>;

    return {
      totalSessions: Number(sessStats.total || 0),
      approvedSessions: Number(sessStats.approved || 0),
      rejectedSessions: Number(sessStats.rejected || 0),
      needsReviewSessions: Number(sessStats.needs_review || 0),
      totalRevenueCents: Number(sessStats.revenue || 0),
      totalWholesaleCostCents: Number(sessStats.wholesale || 0),
      totalBuilderMarginCents: Number(sessStats.margin || 0),
      kybCacheHits: Number(kybStats.hits || 0),
      kybTotalSavedCents: Number(kybStats.saved || 0),
      activeVaultItems: Number(vaultStats.active || 0),
      purgedVaultItems: Number(vaultStats.purged || 0),
      webhooksDelivered: Number(whStats.delivered || 0),
    };
  }

  private mustGetSession(id: string): VerificationSession {
    const s = this.getSession(id);
    if (!s) throw new Error(`Verification session not found: ${id}`);
    return s;
  }

  private recalculateSessionDecision(
    sessionId: string,
    finalize: boolean
  ): VerificationSession {
    const session = this.mustGetSession(sessionId);
    const flow = this.getFlow(session.flowId)!;

    let risk = 5;
    let hardReject = false;
    let needsReview = false;

    if (session.idResult) {
      if (session.idResult.checks.tampered || !session.idResult.checks.readable) {
        risk += 60;
        hardReject = true;
      }
      if (session.idResult.checks.expired) {
        risk += 35;
        needsReview = true;
      }
      if (!session.idResult.mrzValid) {
        risk += 25;
        needsReview = true;
      }
    }

    if (session.livenessResult) {
      if (!session.livenessResult.passed) {
        risk += 55;
        if (session.livenessResult.spoofSignals.length > 0) {
          hardReject = true;
        } else {
          needsReview = true;
        }
      }
    }

    if (session.companyResult) {
      if (session.companyResult.status === "dissolved") {
        risk += 50;
        hardReject = true;
      } else if (session.companyResult.status !== "active") {
        risk += 25;
        needsReview = true;
      }
    }

    risk = Math.min(100, risk);

    let status: VerificationStatus = session.status;
    if (finalize) {
      const paymentOk = !flow.pricing.chargeEndUser || session.paymentPaid;
      if (hardReject) status = "rejected";
      else if (needsReview || !paymentOk) status = "needs_review";
      else status = "approved";
    }

    this.db
      .prepare("UPDATE verification_sessions SET risk_score = ?, status = ?, updated_at = ? WHERE id = ?")
      .run(risk, status, new Date().toISOString(), sessionId);

    return this.mustGetSession(sessionId);
  }
}

function mapFlowRow(row: Record<string, unknown>): VerificationFlow {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    description: String(row.description),
    theme: JSON.parse(String(row.theme_json)),
    blocks: JSON.parse(String(row.blocks_json)),
    pricing: JSON.parse(String(row.pricing_json)),
    retentionMinutes: Number(row.retention_minutes),
    kybCacheTtlHours: Number(row.kyb_cache_ttl_hours),
    strictLivenessThreshold: Number(row.strict_liveness_threshold),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapSessionRow(row: Record<string, unknown>): VerificationSession {
  return {
    id: String(row.id),
    flowId: String(row.flow_id),
    externalUserId: String(row.external_user_id),
    status: String(row.status) as VerificationStatus,
    riskScore: Number(row.risk_score),
    amountChargedCents: Number(row.amount_charged_cents),
    wholesaleCostCents: Number(row.wholesale_cost_cents),
    builderMarginCents: Number(row.builder_margin_cents),
    idResult: row.id_result_json ? JSON.parse(String(row.id_result_json)) : undefined,
    livenessResult: row.liveness_result_json ? JSON.parse(String(row.liveness_result_json)) : undefined,
    companyResult: row.company_result_json ? JSON.parse(String(row.company_result_json)) : undefined,
    paymentPaid: Boolean(row.payment_paid),
    notes: row.notes ? String(row.notes) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
