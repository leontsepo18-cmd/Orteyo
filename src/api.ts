import type {
  AnalyticsSummary,
  CompanyLookupResult,
  KybCacheRecord,
  VaultItemMetadata,
  VerificationFlow,
  VerificationSession,
  WebhookDelivery,
  WebhookEndpoint,
} from "../shared/types.js";

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    const errText = await res.text();
    let message = `Request failed (${res.status})`;
    try {
      const payload = JSON.parse(errText) as { error?: unknown; message?: unknown };
      if (typeof payload.error === "string") message = payload.error;
      else if (payload.error && typeof payload.error === "object") {
        const fields = (payload.error as { fieldErrors?: Record<string, string[]> }).fieldErrors;
        const firstError = Object.values(fields || {}).flat()[0];
        if (firstError) message = firstError;
      } else if (typeof payload.message === "string") message = payload.message;
    } catch {
      if (errText.trim()) message = errText.slice(0, 240);
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  getHealth: () =>
    jsonFetch<{
      ok: boolean;
      service: string;
      database: string;
      provider: string;
      neonAuth?: boolean;
      neonRealtime?: boolean;
      timestamp: string;
    }>("/api/health"),
  getAuthMe: (token: string) =>
    jsonFetch<{ user: { id: string; email?: string; name?: string } }>("/api/auth/me", {
      headers: { Authorization: `Bearer ${token}` },
    }),
  sealLiveSessions: () =>
    jsonFetch<unknown>("/api/realtime/sessions/live", { method: "POST" }),
  getAnalytics: () => jsonFetch<AnalyticsSummary>("/api/analytics"),
  listFlows: () => jsonFetch<VerificationFlow[]>("/api/flows"),
  updateFlow: (id: string, flow: VerificationFlow) =>
    jsonFetch<VerificationFlow>(`/api/flows/${id}`, {
      method: "PUT",
      body: JSON.stringify(flow),
    }),
  askCharlotte: (id: string, prompt: string) =>
    jsonFetch<{ reply: string; actionsApplied: string[]; flow: VerificationFlow }>(
      `/api/flows/${id}/charlotte`,
      { method: "POST", body: JSON.stringify({ prompt }) }
    ),

  listSessions: () => jsonFetch<VerificationSession[]>("/api/sessions"),
  createSession: (externalUserId: string, flowId = "flow_default") =>
    jsonFetch<VerificationSession>("/api/sessions", {
      method: "POST",
      body: JSON.stringify({ externalUserId, flowId }),
    }),
  submitId: (sessionId: string, payload: Record<string, unknown>) =>
    jsonFetch<VerificationSession>(`/api/sessions/${sessionId}/id-document`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  submitLiveness: (sessionId: string, payload: Record<string, unknown>) =>
    jsonFetch<VerificationSession>(`/api/sessions/${sessionId}/liveness`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  submitCompany: (sessionId: string, payload: Record<string, unknown>) =>
    jsonFetch<VerificationSession>(`/api/sessions/${sessionId}/company`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  completeSession: (sessionId: string, markPaid = true) =>
    jsonFetch<VerificationSession>(`/api/sessions/${sessionId}/complete`, {
      method: "POST",
      body: JSON.stringify({ markPaid }),
    }),

  listKybCache: () => jsonFetch<KybCacheRecord[]>("/api/kyb/cache"),
  lookupKyb: (payload: {
    query: string;
    jurisdiction?: string;
    forceRefresh?: boolean;
    tryLiveGleif?: boolean;
  }) =>
    jsonFetch<CompanyLookupResult>("/api/kyb/lookup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  invalidateKybCache: (cacheKey: string) =>
    jsonFetch<{ deleted: boolean }>(`/api/kyb/cache/${encodeURIComponent(cacheKey)}`, {
      method: "DELETE",
    }),

  listVault: () => jsonFetch<VaultItemMetadata[]>("/api/vault"),
  purgeVaultItem: (id: string) =>
    jsonFetch<{ purged: boolean }>(`/api/vault/${id}/purge`, { method: "POST" }),
  purgeExpiredVault: () =>
    jsonFetch<{ purgedCount: number }>("/api/vault/purge-expired", { method: "POST" }),

  listWebhookEndpoints: () => jsonFetch<WebhookEndpoint[]>("/api/webhooks/endpoints"),
  createWebhookEndpoint: (url: string, events: string[]) =>
    jsonFetch<WebhookEndpoint>("/api/webhooks/endpoints", {
      method: "POST",
      body: JSON.stringify({ url, events }),
    }),
  toggleWebhookEndpoint: (id: string, enabled: boolean) =>
    jsonFetch<{ updated: boolean }>(`/api/webhooks/endpoints/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    }),
  listWebhookDeliveries: () => jsonFetch<WebhookDelivery[]>("/api/webhooks/deliveries"),
  listWebhookSink: () =>
    jsonFetch<Array<{ id: string; event: string; signature: string; payload: unknown; receivedAt: string }>>(
      "/api/webhooks/sink"
    ),

  callMcp: (method: string, params?: Record<string, unknown>) =>
    jsonFetch<{ jsonrpc: string; id: number; result?: unknown; error?: unknown }>("/api/mcp", {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
    }),
};

export function formatMoney(cents: number, currency = "USD"): string {
  const symbol = currency === "EUR" ? "€" : currency === "GBP" ? "£" : "$";
  const neg = cents < 0 ? "-" : "";
  return `${neg}${symbol}${(Math.abs(cents) / 100).toFixed(2)}`;
}
