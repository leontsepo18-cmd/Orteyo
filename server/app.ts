import crypto from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import cors from "cors";
import express, { type Request, type Response } from "express";
import { z } from "zod";
import { createDatabase } from "./db.js";
import { handleMcpJsonRpc, MCP_PROTOCOL_VERSION, MCP_SERVER_INFO, MCP_TOOLS, type JsonRpcRequest } from "./mcp/protocol.js";
import {
  isNeonAuthConfigured,
  isNeonRealtimeConfigured,
  sealSessionsLiveQuery,
  verifyNeonAuthHeader,
} from "./neon.js";
import { runCharlotteAssistant } from "./services/charlotte.js";
import { OrteyoService } from "./services/sessions.js";
import { VaultConfigurationError } from "./services/vault.js";

export interface SinkEvent {
  id: string;
  event: string;
  signature: string;
  payload: unknown;
  receivedAt: string;
}

function isJsonRpcRequest(value: unknown): value is JsonRpcRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const request = value as Record<string, unknown>;
  const hasValidId =
    !Object.hasOwn(request, "id") ||
    request.id === null ||
    typeof request.id === "string" ||
    (typeof request.id === "number" && Number.isFinite(request.id));
  const hasValidParams =
    !Object.hasOwn(request, "params") ||
    (request.params !== null && typeof request.params === "object" && !Array.isArray(request.params));

  return request.jsonrpc === "2.0" && typeof request.method === "string" && request.method.length > 0 && hasValidId && hasValidParams;
}

function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const windows = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: express.NextFunction) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || "unknown";
    let window = windows.get(key);

    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + options.windowMs };
      windows.set(key, window);
    }
    window.count += 1;

    if (windows.size > 10_000) {
      for (const [entryKey, entry] of windows) {
        if (entry.resetAt <= now) windows.delete(entryKey);
      }
    }

    res.setHeader("RateLimit-Limit", String(options.maxRequests));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, options.maxRequests - window.count)));
    if (window.count > options.maxRequests) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((window.resetAt - now) / 1000))));
      return res.status(429).json({ error: "Too many requests. Please try again shortly." });
    }
    next();
  };
}

const uploadRateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 12 });
const apiRateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 300 });

function sendSessionError(err: unknown, req: Request, res: Response): void {
  if (err instanceof VaultConfigurationError) {
    res.status(503).json({ error: "Identity image storage is not configured on this service" });
    return;
  }
  const message = err instanceof Error ? err.message : "";
  if (message.startsWith("Verification session not found:")) {
    res.status(404).json({ error: "Verification session not found" });
    return;
  }
  console.error(`[sessions] ${req.method} ${req.path} failed:`, err);
  res.status(500).json({ error: "Unable to process verification step" });
}

export async function createOrteyoApp(options?: { dbPath?: string }) {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(cors());
  app.use(express.json({ limit: "8mb" }));
  app.use("/api", apiRateLimit);

  const db = await createDatabase(options?.dbPath);
  const localSinkEvents: SinkEvent[] = [];
  const sseClients = new Set<Response>();

  const broadcastSse = (event: string, data: unknown) => {
    const serialized = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of sseClients) {
      res.write(serialized);
    }
  };

  const service = new OrteyoService(db, (event, payload, signature) => {
    const entry: SinkEvent = {
      id: `sink_${crypto.randomBytes(5).toString("hex")}`,
      event,
      signature,
      payload,
      receivedAt: new Date().toISOString(),
    };
    localSinkEvents.unshift(entry);
    if (localSinkEvents.length > 50) localSinkEvents.pop();
    broadcastSse("webhook", entry);
  });

  // Periodic background sweep of expired ephemeral vault items
  const sweepTimer = setInterval(() => {
    void service.vault.purgeExpired().catch((err) => {
      console.error("[vault] purge sweep error:", err);
    });
  }, 30_000);
  sweepTimer.unref();

  app.get("/api/health", (_req, res) => {
    const dbUrl = process.env.DATABASE_URL || "";
    const provider =
      db.dialect === "sqlite"
        ? "sqlite-local"
        : dbUrl.includes("neon.tech")
          ? "neon-postgresql"
          : dbUrl.includes("supabase")
            ? "supabase-postgresql"
            : "postgresql";
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      service: "orteyo",
      database: db.dialect === "postgres" ? "postgresql" : "sqlite",
      provider,
      neonAuth: isNeonAuthConfigured(),
      neonRealtime: isNeonRealtimeConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  // Neon Auth protected identity check
  app.get("/api/auth/me", async (req, res) => {
    try {
      const user = await verifyNeonAuthHeader(req.headers.authorization);
      if (!user) {
        return res.status(401).json({ error: "Unauthorized" });
      }
      res.json({ user: { id: user.userId, email: user.email, name: user.name } });
    } catch {
      res.status(401).json({ error: "Invalid or expired token" });
    }
  });

  // Neon Realtime sealed live query for verification sessions
  app.post("/api/realtime/sessions/live", async (_req, res) => {
    if (!isNeonRealtimeConfigured()) {
      return res.status(503).json({ error: "Neon Realtime is not configured" });
    }
    try {
      const sealed = await sealSessionsLiveQuery(30);
      res.json(sealed);
    } catch (err) {
      console.error("[realtime] unable to seal live query:", err);
      res.status(503).json({ error: "Neon Realtime is temporarily unavailable" });
    }
  });

  app.get("/api/events", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    sseClients.add(res);
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    req.on("close", () => {
      sseClients.delete(res);
    });
  });

  // Flows & Charlotte AI
  app.get("/api/flows", async (_req, res) => {
    res.json(await service.listFlows());
  });

  app.get("/api/flows/:id", async (req, res) => {
    const flow = await service.getFlow(req.params.id);
    if (!flow) return res.status(404).json({ error: "Flow not found" });
    res.json(flow);
  });

  app.put("/api/flows/:id", async (req, res) => {
    const existing = await service.getFlow(req.params.id);
    if (!existing) return res.status(404).json({ error: "Flow not found" });
    const updated = await service.updateFlow(existing.id, {
      ...existing,
      ...req.body,
      id: existing.id,
      slug: existing.slug,
    });
    res.json(updated);
  });

  app.post("/api/flows/:id/charlotte", async (req, res) => {
    const existing = await service.getFlow(req.params.id);
    if (!existing) return res.status(404).json({ error: "Flow not found" });
    const parsed = z.object({ prompt: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Prompt is required" });

    const suggestion = runCharlotteAssistant(existing, parsed.data.prompt);
    const saved = await service.updateFlow(existing.id, suggestion.updatedFlow);
    res.json({
      reply: suggestion.reply,
      actionsApplied: suggestion.actionsApplied,
      flow: saved,
    });
  });

  // Verification Sessions
  app.get("/api/sessions", async (_req, res) => {
    res.json(await service.listSessions());
  });

  app.post("/api/sessions", async (req, res) => {
    const parsed = z
      .object({
        flowId: z.string().optional(),
        externalUserId: z.string().trim().min(1).max(160).default(`user_${Date.now().toString().slice(-5)}`),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    const session = await service.createSession(parsed.data);
    broadcastSse("session_updated", session);
    res.status(201).json(session);
  });

  app.get("/api/sessions/:id", async (req, res) => {
    const session = await service.getSession(req.params.id);
    if (!session) return res.status(404).json({ error: "Session not found" });
    res.json(session);
  });

  app.post("/api/sessions/:id/id-document", uploadRateLimit, async (req, res) => {
    try {
      const parsed = z
        .object({
          documentType: z.enum(["passport", "drivers_license", "national_id"]).default("passport"),
          mrzText: z.string().max(512).optional(),
          claimedFullName: z.string().max(160).optional(),
          claimedDocumentNumber: z.string().max(64).optional(),
          claimedNationality: z.string().max(3).optional(),
          claimedDateOfBirth: z.string().max(32).optional(),
          claimedExpiryDate: z.string().max(32).optional(),
          imageBase64: z.string().max(7 * 1024 * 1024).optional(),
          simulateTamper: z.boolean().optional(),
        })
        .safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

      const updated = await service.submitIdStep(String(req.params.id), parsed.data);
      broadcastSse("session_updated", updated);
      res.json(updated);
    } catch (err) {
      sendSessionError(err, req, res);
    }
  });

  app.post("/api/sessions/:id/liveness", uploadRateLimit, async (req, res) => {
    try {
      const parsed = z
        .object({
          mode: z.enum(["webcam", "upload", "simulation"]).default("webcam"),
          challengePrompt: z.string().max(240).default("Look directly at the camera and blink once"),
          frameCount: z.number().int().min(0).max(120).optional(),
          motionVariance: z.number().min(0).max(100).optional(),
          imageBase64: z.string().max(7 * 1024 * 1024).optional(),
          spoofScenario: z
            .enum(["none", "printed_photo", "video_replay", "deepfake_mask"])
            .default("none"),
        })
        .safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

      const updated = await service.submitLivenessStep(String(req.params.id), parsed.data);
      broadcastSse("session_updated", updated);
      res.json(updated);
    } catch (err) {
      sendSessionError(err, req, res);
    }
  });

  app.post("/api/sessions/:id/company", async (req, res) => {
    try {
      const parsed = z
        .object({
          query: z.string().trim().min(1, "Company name or registration number is required").max(200),
          jurisdiction: z.string().trim().min(1).max(16).optional(),
          forceRefresh: z.boolean().optional(),
          tryLiveGleif: z.boolean().optional(),
        })
        .safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

      const updated = await service.submitCompanyStep(req.params.id, parsed.data);
      broadcastSse("session_updated", updated);
      res.json(updated);
    } catch (err) {
      sendSessionError(err, req, res);
    }
  });

  app.post("/api/sessions/:id/complete", async (req, res) => {
    try {
      const parsed = z.object({ markPaid: z.boolean().default(true) }).safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: "markPaid must be true or false" });
      const markPaid = parsed.data.markPaid;
      const updated = await service.completeSession(req.params.id, { markPaid });
      broadcastSse("session_updated", updated);
      res.json(updated);
    } catch (err) {
      sendSessionError(err, req, res);
    }
  });

  // Direct KYB lookup & cache inspection
  app.get("/api/kyb/cache", async (_req, res) => {
    res.json(await service.kyb.listCache());
  });

  app.post("/api/kyb/lookup", async (req, res) => {
    const parsed = z
      .object({
        query: z.string().trim().min(1, "Company name or registration number is required").max(200),
        jurisdiction: z.string().trim().min(1).max(16).optional(),
        forceRefresh: z.boolean().optional(),
        tryLiveGleif: z.boolean().optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    const flow = (await service.getFlow("flow_default"))!;
    const result = await service.kyb.lookupCompany({
      query: parsed.data.query,
      jurisdiction: parsed.data.jurisdiction,
      cacheTtlHours: flow.kybCacheTtlHours,
      freshCostCents: flow.pricing.baseKybCostCents,
      cacheHitCostCents: flow.pricing.baseKybCacheHitCostCents,
      forceRefresh: parsed.data.forceRefresh,
      tryLiveGleif: parsed.data.tryLiveGleif,
    });
    res.json(result);
  });

  app.delete("/api/kyb/cache/:key", async (req, res) => {
    const deleted = await service.kyb.invalidateCache(decodeURIComponent(req.params.key));
    res.json({ deleted });
  });

  // Ephemeral Encrypted Vault
  app.get("/api/vault", async (_req, res) => {
    res.json(await service.vault.listItems());
  });

  app.post("/api/vault/:id/purge", async (req, res) => {
    const purged = await service.vault.purgeItem(req.params.id);
    res.json({ purged });
  });

  app.post("/api/vault/purge-expired", async (_req, res) => {
    const count = await service.vault.purgeExpired();
    res.json({ purgedCount: count });
  });

  app.get("/api/vault/:id/preview", async (req, res) => {
    const item = await service.vault.decryptItem(req.params.id);
    if (!item) return res.status(410).json({ error: "Vault item expired or purged" });
    res.setHeader("Content-Type", item.mimeType);
    res.send(item.buffer);
  });

  // Webhooks
  app.get("/api/webhooks/endpoints", async (_req, res) => {
    const endpoints = await service.webhooks.listEndpoints();
    res.json(endpoints.map(({ secret: _secret, ...endpoint }) => endpoint));
  });

  app.post("/api/webhooks/endpoints", async (req, res) => {
    const parsed = z
      .object({
        url: z.string().url().refine((value) => {
          try {
            const target = new URL(value);
            const host = target.hostname.toLowerCase();
            const isLocal = host === "localhost" || host.endsWith(".localhost") || host === "::1" ||
              /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) ||
              /^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
            return target.protocol === "https:" && !isLocal && !target.username && !target.password;
          } catch {
            return false;
          }
        }, "Webhook URL must use HTTPS and a public hostname"),
        events: z.array(z.string().trim().min(1).max(100)).min(1).max(30).default(["*"]),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const endpoint = await service.webhooks.createEndpoint(parsed.data);
    res.status(201).json(endpoint);
  });

  app.patch("/api/webhooks/endpoints/:id", async (req, res) => {
    const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: "enabled must be true or false" });
    const updated = await service.webhooks.toggleEndpoint(req.params.id, parsed.data.enabled);
    res.json({ updated });
  });

  app.delete("/api/webhooks/endpoints/:id", async (req, res) => {
    const deleted = await service.webhooks.deleteEndpoint(req.params.id);
    res.json({ deleted });
  });

  app.get("/api/webhooks/deliveries", async (_req, res) => {
    res.json(await service.webhooks.listDeliveries());
  });

  app.get("/api/webhooks/sink", (_req, res) => {
    res.json(localSinkEvents);
  });

  app.post("/api/webhooks/sink", (req: Request, res: Response) => {
    const entry: SinkEvent = {
      id: `sink_${crypto.randomBytes(5).toString("hex")}`,
      event: String(req.headers["x-orteyo-event"] || "unknown"),
      signature: String(req.headers["x-orteyo-signature"] || ""),
      payload: req.body,
      receivedAt: new Date().toISOString(),
    };
    localSinkEvents.unshift(entry);
    if (localSinkEvents.length > 50) localSinkEvents.pop();
    broadcastSse("webhook", entry);
    res.json({ received: true });
  });

  // Analytics
  app.get("/api/analytics", async (_req, res) => {
    res.json(await service.getAnalytics());
  });

  // MCP over HTTP JSON-RPC (for ChatGPT / Claude remote MCP connectors & in-app Inspector)
  app.get("/api/mcp/tools", (_req, res) => {
    res.json({ tools: MCP_TOOLS });
  });

  app.get("/api/mcp", (_req, res) => {
    res.setHeader("Allow", "POST, OPTIONS");
    res.status(405).json({
      error: "Method not allowed",
      message: "Send a JSON-RPC request with POST /api/mcp. Tool metadata is available at GET /api/mcp/tools.",
      allowedMethods: ["POST", "OPTIONS"],
    });
  });

  app.post("/api/mcp", async (req, res) => {
    const rpcReq: unknown = req.body;
    if (!isJsonRpcRequest(rpcReq)) {
      const invalidRequest = rpcReq && typeof rpcReq === "object" ? (rpcReq as Record<string, unknown>) : {};
      const requestId =
        invalidRequest.id === null ||
        typeof invalidRequest.id === "string" ||
        (typeof invalidRequest.id === "number" && Number.isFinite(invalidRequest.id))
          ? (invalidRequest.id as string | number | null)
          : null;
      return res.status(400).json({
        jsonrpc: "2.0",
        id: requestId,
        error: { code: -32600, message: "Invalid JSON-RPC request" },
      });
    }

    const origin = req.get("origin");
    if (origin) {
      let parsedOrigin: URL | undefined;
      try { parsedOrigin = new URL(origin); } catch { /* rejected below */ }
      const hostname = parsedOrigin?.hostname.toLowerCase() || "";
      const address = hostname.replace(/^\[|\]$/g, "");
      const privateV4 = /^127\./.test(address) || /^10\./.test(address) || /^192\.168\./.test(address) ||
        /^169\.254\./.test(address) || /^172\.(1[6-9]|2\d|3[01])\./.test(address) || address === "0.0.0.0";
      const privateV6 = address === "::1" || /^f[cd][0-9a-f]{2}:/i.test(address) || /^fe[89ab][0-9a-f]:/i.test(address);
      const privateOrigin = hostname === "localhost" || hostname.endsWith(".localhost") || privateV4 || privateV6;
      const requestHost = req.hostname.toLowerCase();
      const privateRequestHost = requestHost === "localhost" || requestHost.endsWith(".localhost") ||
        /^127\./.test(requestHost) || requestHost === "::1" || requestHost === "[::1]";
      const sameLocalOrigin = privateOrigin && privateRequestHost && hostname === requestHost;
      if (!parsedOrigin || !["http:", "https:"].includes(parsedOrigin.protocol) || (privateOrigin && !sameLocalOrigin) || parsedOrigin.username || parsedOrigin.password) {
        return res.status(403).json({ jsonrpc: "2.0", id: rpcReq.id ?? null, error: { code: -32600, message: "Origin is not allowed" } });
      }
    }

    const protocolHeader = req.get("mcp-protocol-version");
    if (protocolHeader && protocolHeader !== MCP_PROTOCOL_VERSION && protocolHeader !== "2025-11-25" && protocolHeader !== "2025-06-18") {
      return res.status(400).json({ jsonrpc: "2.0", id: rpcReq.id ?? null, error: { code: -32022, message: "Unsupported MCP protocol version", data: { supported: [MCP_PROTOCOL_VERSION, "2025-11-25", "2025-06-18"] } } });
    }
    const params = (rpcReq.params || {}) as Record<string, unknown>;
    const meta = params._meta && typeof params._meta === "object" && !Array.isArray(params._meta)
      ? params._meta as Record<string, unknown>
      : {};
    const requestVersion = meta["io.modelcontextprotocol/protocolVersion"];
    const isStateless = protocolHeader === MCP_PROTOCOL_VERSION || requestVersion === MCP_PROTOCOL_VERSION;
    if (rpcReq.method === "server/discover" && !isStateless) {
      return res.status(404).json({ jsonrpc: "2.0", id: rpcReq.id ?? null, error: { code: -32601, message: "Method not found: server/discover requires MCP 2026-07-28" } });
    }
    if (isStateless) {
      const clientCapabilities = meta["io.modelcontextprotocol/clientCapabilities"];
      const requiredName = rpcReq.method === "tools/call"
        ? params.name
        : rpcReq.method === "resources/read"
          ? params.uri
          : undefined;
      const versionIsSupported = requestVersion === MCP_PROTOCOL_VERSION;
      const validMeta = !!clientCapabilities &&
        typeof clientCapabilities === "object" && !Array.isArray(clientCapabilities);
      const validHeaders = protocolHeader === requestVersion && req.get("mcp-method") === rpcReq.method &&
        (requiredName === undefined || req.get("mcp-name") === requiredName);
      if (!versionIsSupported) {
        const missingVersion = requestVersion === undefined;
        return res.status(400).json({ jsonrpc: "2.0", id: rpcReq.id ?? null, error: {
          code: missingVersion ? -32602 : -32022,
          message: missingVersion ? "Stateless MCP request is missing protocol version metadata" : "Unsupported MCP protocol version",
          ...(!missingVersion ? { data: { supported: [MCP_PROTOCOL_VERSION] } } : {}),
        } });
      }
      if (!validMeta || !validHeaders) {
        return res.status(400).json({ jsonrpc: "2.0", id: rpcReq.id ?? null, error: {
          code: validMeta ? -32020 : -32602,
          message: validMeta ? "MCP request headers do not match the JSON-RPC body" : "Stateless MCP requests require matching protocol metadata and clientCapabilities in params._meta",
        } });
      }
      if (rpcReq.method === "initialize" || rpcReq.method === "notifications/initialized" || rpcReq.method === "ping") {
        return res.status(404).json({ jsonrpc: "2.0", id: rpcReq.id ?? null, error: { code: -32601, message: `Method not found: ${rpcReq.method}` } });
      }
    }

    const response = await handleMcpJsonRpc(rpcReq, service, `${req.protocol}://${req.get("host")}`);
    if (!response) return res.status(202).end();
    if (isStateless && response.result && typeof response.result === "object" && !Array.isArray(response.result)) {
      const result = response.result as Record<string, unknown>;
      result.resultType = "complete";
      result._meta = { "io.modelcontextprotocol/serverInfo": MCP_SERVER_INFO };
      if (rpcReq.method === "tools/list" || rpcReq.method === "resources/list" || rpcReq.method === "resources/read") {
        result.ttlMs ??= 60_000;
        result.cacheScope ??= "private";
      }
    }
    if (isStateless && response.error?.code === -32601) return res.status(404).json(response);
    res.json(response);
  });

  // Serve built client in production
  const distClient = path.resolve(process.cwd(), "dist");
  if (fs.existsSync(path.join(distClient, "index.html"))) {
    app.use(express.static(distClient));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distClient, "index.html"));
    });
  }

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found" });
  });

  app.use((err: unknown, req: Request, res: Response, _next: express.NextFunction) => {
    if (res.headersSent) return;

    const error = err as { status?: number; type?: string; message?: string };
    const status = Number.isInteger(error.status) ? error.status! : 500;
    const malformedJson = error.type === "entity.parse.failed";
    const payloadTooLarge = error.type === "entity.too.large";

    if (status >= 500) {
      console.error(`[http] ${req.method} ${req.path} failed:`, err);
    }

    res.status(status).json({
      error: malformedJson
        ? "Malformed JSON request body"
        : payloadTooLarge
          ? "Request body is too large"
          : status >= 500
            ? "Internal server error"
            : error.message || "Request failed",
    });
  });

  return { app, db, service };
}
