import type { OrteyoService } from "../services/sessions.js";
import { runCharlotteAssistant } from "../services/charlotte.js";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export const MCP_SERVER_INFO = { name: "orteyo-mcp", version: "0.1.0" } as const;
export const MCP_PROTOCOL_VERSION = "2026-07-28" as const;

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export const MCP_TOOLS = [
  {
    name: "orteyo_create_verification_session",
    description:
      "Create a hosted KYC/KYB verification session for an end user and return its verification link, active steps, and builder-configured fee.",
    inputSchema: {
      type: "object",
      properties: {
        externalUserId: { type: "string", description: "Your app's user or merchant ID" },
        flowId: { type: "string", description: "Verification flow ID (default: flow_default)" },
      },
      required: ["externalUserId"],
    },
  },
  {
    name: "orteyo_get_verification_status",
    description:
      "Inspect a verification session's real-time status, risk score, ID check, selfie liveness check, KYB company record, and fee/margin breakdown.",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string", description: "Orteyo verification session ID (ver_...)" },
      },
      required: ["sessionId"],
    },
  },
  {
    name: "orteyo_lookup_company",
    description:
      "Look up matching seeded demo records or attempt the optional live GLEIF registry; unmatched names return an explicitly synthetic demo fallback. Repeat lookups reuse cached results.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Company legal name or registration number" },
        jurisdiction: {
          type: "string",
          description: "Jurisdiction code such as US-DE, US-CA, GB, SG, or ANY",
        },
        forceRefresh: {
          type: "boolean",
          description: "Bypass cache and pay full registry lookup cost",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "orteyo_configure_flow_with_charlotte",
    description:
      "Ask Charlotte AI to customize the verification screen, step requirements, user price, ephemeral ID storage TTL, or theme.",
    inputSchema: {
      type: "object",
      properties: {
        flowId: { type: "string", description: "Flow ID (default: flow_default)" },
        instruction: {
          type: "string",
          description: "Natural-language instruction for Charlotte AI",
        },
      },
      required: ["instruction"],
    },
  },
  {
    name: "orteyo_list_vault_items",
    description:
      "List encrypted ephemeral ID and selfie vault records with their AES-256-GCM metadata, expiration window, and storage cost.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Maximum records to return (default 20)" },
      },
    },
  },
  {
    name: "orteyo_purge_vault_item",
    description:
      "Immediately purge an encrypted ID or selfie image from the ephemeral vault before its scheduled TTL expires.",
    inputSchema: {
      type: "object",
      properties: {
        vaultItemId: { type: "string", description: "Vault item ID (vlt_...)" },
      },
      required: ["vaultItemId"],
    },
  },
];

export async function handleMcpJsonRpc(
  req: JsonRpcRequest,
  service: OrteyoService,
  baseUrl = "http://localhost:5173"
): Promise<JsonRpcResponse | null> {
  const id = req.id ?? null;

  if (req.method === "notifications/initialized") {
    return null;
  }

  try {
    if (req.method === "server/discover") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          resultType: "complete",
          supportedVersions: [MCP_PROTOCOL_VERSION],
          capabilities: { tools: {}, resources: {} },
          instructions: "Each request is independent. Use tools/list to discover tools and tools/call to invoke them.",
          ttlMs: 60_000,
          cacheScope: "public",
          _meta: { "io.modelcontextprotocol/serverInfo": MCP_SERVER_INFO },
        },
      };
    }

    if (req.method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          capabilities: {
            tools: {},
            resources: {},
          },
          protocolVersion: typeof req.params?.protocolVersion === "string"
            ? req.params.protocolVersion
            : "2025-11-25",
          serverInfo: MCP_SERVER_INFO,
        },
      };
    }

    if (req.method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }

    if (req.method === "tools/list") {
      return {
        jsonrpc: "2.0",
        id,
        result: { tools: MCP_TOOLS },
      };
    }

    if (req.method === "resources/list") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          resources: [
            {
              uri: "orteyo://analytics/summary",
              name: "Orteyo Verification & Savings Summary",
              mimeType: "application/json",
            },
            {
              uri: "orteyo://flows/default",
              name: "Default Verification Flow Configuration",
              mimeType: "application/json",
            },
          ],
        },
      };
    }

    if (req.method === "resources/read") {
      const uri = String(req.params?.uri || "");
      if (uri === "orteyo://analytics/summary") {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: "application/json",
                text: JSON.stringify(await service.getAnalytics(), null, 2),
              },
            ],
          },
        };
      }
      if (uri === "orteyo://flows/default") {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: "application/json",
                text: JSON.stringify(await service.getFlow("flow_default"), null, 2),
              },
            ],
          },
        };
      }
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Unknown resource URI: ${uri}` },
      };
    }

    if (req.method === "tools/call") {
      const name = String(req.params?.name || "");
      const rawArgs = req.params?.arguments;
      if (rawArgs !== undefined && (!rawArgs || typeof rawArgs !== "object" || Array.isArray(rawArgs))) {
        return { jsonrpc: "2.0", id, error: { code: -32602, message: "Tool arguments must be a JSON object" } };
      }
      const args = (rawArgs as Record<string, unknown>) || {};
      const payload = await executeMcpTool(name, args, service, baseUrl);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        },
      };
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${req.method}` },
    };
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : "";
    const isExpected = /required|not found|unknown (tool|resource|flow)|invalid|must be/i.test(rawMessage);
    return {
      jsonrpc: "2.0",
      id,
      error: {
        code: -32000,
        message: isExpected ? rawMessage : "MCP request failed. Check the request fields and service health, then retry.",
      },
    };
  }
}

async function executeMcpTool(
  name: string,
  args: Record<string, unknown>,
  service: OrteyoService,
  baseUrl: string
): Promise<unknown> {
  switch (name) {
    case "orteyo_create_verification_session": {
      const externalUserId = String(args.externalUserId || "").trim();
      if (!externalUserId) throw new Error("externalUserId is required");
      if (externalUserId.length > 160) throw new Error("externalUserId must be 160 characters or fewer");
      const flowId = args.flowId ? String(args.flowId) : "flow_default";
      const session = await service.createSession({ flowId, externalUserId });
      return {
        session,
        hostedVerifyUrl: `${baseUrl}/?tab=verify&session=${session.id}`,
      };
    }
    case "orteyo_get_verification_status": {
      const sessionId = String(args.sessionId || "").trim();
      const session = await service.getSession(sessionId);
      if (!session) throw new Error(`Session not found: ${sessionId}`);
      return session;
    }
    case "orteyo_lookup_company": {
      const query = String(args.query || "").trim();
      if (!query) throw new Error("query is required");
      if (query.length > 200) throw new Error("query must be 200 characters or fewer");
      const flow = (await service.getFlow("flow_default"))!;
      return await service.kyb.lookupCompany({
        query,
        jurisdiction: args.jurisdiction ? String(args.jurisdiction) : "ANY",
        cacheTtlHours: flow.kybCacheTtlHours,
        freshCostCents: flow.pricing.baseKybCostCents,
        cacheHitCostCents: flow.pricing.baseKybCacheHitCostCents,
        forceRefresh: Boolean(args.forceRefresh),
      });
    }
    case "orteyo_configure_flow_with_charlotte": {
      const flowId = args.flowId ? String(args.flowId) : "flow_default";
      const instruction = String(args.instruction || "").trim();
      if (!instruction) throw new Error("instruction is required");
      const flow = await service.getFlow(flowId);
      if (!flow) throw new Error(`Flow not found: ${flowId}`);
      const res = runCharlotteAssistant(flow, instruction);
      const saved = await service.updateFlow(flow.id, res.updatedFlow);
      return {
        reply: res.reply,
        actionsApplied: res.actionsApplied,
        flow: saved,
      };
    }
    case "orteyo_list_vault_items": {
      const requestedLimit = Number(args.limit ?? 20);
      if (!Number.isFinite(requestedLimit)) throw new Error("limit must be a number between 1 and 100");
      const limit = Math.min(100, Math.max(1, Math.floor(requestedLimit)));
      return await service.vault.listItems(limit);
    }
    case "orteyo_purge_vault_item": {
      const vaultItemId = String(args.vaultItemId || "").trim();
      const purged = await service.vault.purgeItem(vaultItemId);
      return { vaultItemId, purged };
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
