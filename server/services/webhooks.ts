import crypto from "node:crypto";
import { parseJsonCol, toIsoString, type OrteyoDb } from "../db.js";
import type { WebhookDelivery, WebhookEndpoint } from "../../shared/types.js";

export function signWebhookPayload(secret: string, timestamp: number, payloadJson: string): string {
  const signedContent = `${timestamp}.${payloadJson}`;
  const hmac = crypto.createHmac("sha256", secret).update(signedContent).digest("hex");
  return `t=${timestamp},v1=${hmac}`;
}

export function verifyWebhookSignature(
  secret: string,
  signatureHeader: string,
  payloadJson: string,
  toleranceSeconds = 300
): boolean {
  const parts = Object.fromEntries(
    signatureHeader.split(",").map((kv) => {
      const [k, v] = kv.split("=");
      return [k?.trim(), v?.trim()];
    })
  );
  const ts = Number(parts.t);
  const v1 = parts.v1;
  if (!Number.isSafeInteger(ts) || ts <= 0 || !v1 || Math.abs(Math.floor(Date.now() / 1000) - ts) > toleranceSeconds) {
    return false;
  }
  const expected = signWebhookPayload(secret, ts, payloadJson).split("v1=")[1];
  if (!expected || expected.length !== v1.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(v1));
}

export class WebhookService {
  constructor(
    private readonly db: OrteyoDb,
    private readonly localSinkHandler?: (event: string, payload: unknown, signature: string) => void
  ) {}

  async listEndpoints(): Promise<WebhookEndpoint[]> {
    const rows = await this.db.query<{
      id: string;
      url: string;
      secret: string;
      events_json: unknown;
      enabled: boolean | number;
      created_at: string | Date;
    }>(
      "SELECT id, url, secret, events_json, enabled, created_at FROM webhook_endpoints ORDER BY created_at DESC"
    );

    return rows.map((r) => ({
      id: r.id,
      url: r.url,
      secret: r.secret,
      events: parseJsonCol<string[]>(r.events_json),
      enabled: Boolean(r.enabled),
      createdAt: toIsoString(r.created_at),
    }));
  }

  async createEndpoint(params: { url: string; events: string[] }): Promise<WebhookEndpoint> {
    const id = `wh_${crypto.randomBytes(6).toString("hex")}`;
    const secret = `whsec_${crypto.randomBytes(16).toString("hex")}`;
    const createdAt = new Date().toISOString();
    await this.db.run(
      `INSERT INTO webhook_endpoints (id, url, secret, events_json, enabled, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, params.url, secret, JSON.stringify(params.events), true, createdAt]
    );
    return {
      id,
      url: params.url,
      secret,
      events: params.events,
      enabled: true,
      createdAt,
    };
  }

  async toggleEndpoint(id: string, enabled: boolean): Promise<boolean> {
    const res = await this.db.run("UPDATE webhook_endpoints SET enabled = ? WHERE id = ?", [
      enabled,
      id,
    ]);
    return Number(res.changes) > 0;
  }

  async deleteEndpoint(id: string): Promise<boolean> {
    const res = await this.db.run("DELETE FROM webhook_endpoints WHERE id = ?", [id]);
    return Number(res.changes) > 0;
  }

  async listDeliveries(limit = 50): Promise<WebhookDelivery[]> {
    const rows = await this.db.query<{
      id: string;
      endpoint_id: string;
      session_id: string;
      event: string;
      payload: string;
      signature: string;
      status_code: number | null;
      response_body: string | null;
      delivered: boolean | number;
      attempts: number;
      created_at: string | Date;
    }>(
      `SELECT id, endpoint_id, session_id, event, payload, signature,
              status_code, response_body, delivered, attempts, created_at
       FROM webhook_deliveries
       ORDER BY created_at DESC
       LIMIT ?`,
      [limit]
    );

    return rows.map((r) => ({
      id: r.id,
      endpointId: r.endpoint_id,
      sessionId: r.session_id,
      event: r.event,
      payload: r.payload,
      signature: r.signature,
      statusCode: r.status_code,
      responseBody: r.response_body,
      delivered: Boolean(r.delivered),
      attempts: r.attempts,
      createdAt: toIsoString(r.created_at),
    }));
  }

  async dispatch(sessionId: string, event: string, data: unknown): Promise<WebhookDelivery[]> {
    const endpoints = (await this.listEndpoints()).filter(
      (e) => e.enabled && (e.events.includes("*") || e.events.includes(event))
    );
    const deliveries: WebhookDelivery[] = [];

    for (const endpoint of endpoints) {
      const timestamp = Math.floor(Date.now() / 1000);
      const envelope = {
        id: `evt_${crypto.randomBytes(8).toString("hex")}`,
        type: event,
        createdAt: new Date().toISOString(),
        data,
      };
      const payloadJson = JSON.stringify(envelope);
      const signature = signWebhookPayload(endpoint.secret!, timestamp, payloadJson);

      let statusCode: number | null = null;
      let responseBody: string | null = null;
      let delivered = false;

      // Fast in-process delivery if pointing at our built-in local sink so tests & single-process runs work immediately
      if (endpoint.url.endsWith("/api/webhooks/sink") && this.localSinkHandler) {
        this.localSinkHandler(event, envelope, signature);
        statusCode = 200;
        responseBody = JSON.stringify({ received: true, mode: "local-sink" });
        delivered = true;
      } else {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3500);
          try {
            const res = await fetch(endpoint.url, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Orteyo-Signature": signature,
                "X-Orteyo-Event": event,
              },
              body: payloadJson,
              signal: controller.signal,
              redirect: "error",
            });
            statusCode = res.status;
            // Avoid storing arbitrary or sensitive response text returned by third parties.
            responseBody = res.ok ? "Endpoint accepted the event" : `Endpoint returned HTTP ${res.status}`;
            delivered = res.ok;
          } finally {
            clearTimeout(timer);
          }
        } catch (err) {
          statusCode = 0;
          responseBody = err instanceof Error && err.name === "AbortError"
            ? "Delivery timed out"
            : "Unable to reach webhook endpoint";
          delivered = false;
        }
      }

      const deliveryId = `whd_${crypto.randomBytes(8).toString("hex")}`;
      const createdAt = new Date().toISOString();
      await this.db.run(
        `INSERT INTO webhook_deliveries (
          id, endpoint_id, session_id, event, payload, signature,
          status_code, response_body, delivered, attempts, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [
          deliveryId,
          endpoint.id,
          sessionId,
          event,
          payloadJson,
          signature,
          statusCode,
          responseBody,
          delivered,
          createdAt,
        ]
      );

      deliveries.push({
        id: deliveryId,
        endpointId: endpoint.id,
        sessionId,
        event,
        payload: payloadJson,
        signature,
        statusCode,
        responseBody,
        delivered,
        attempts: 1,
        createdAt,
      });
    }

    return deliveries;
  }
}
