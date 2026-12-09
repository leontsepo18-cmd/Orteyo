import { useState } from "react";
import { Check, Copy, Cpu, Plus, Terminal, Webhook } from "lucide-react";
import type { WebhookDelivery, WebhookEndpoint } from "../../shared/types.js";
import { api } from "../api.js";

interface IntegrationsHubProps {
  endpoints: WebhookEndpoint[];
  deliveries: WebhookDelivery[];
  sinkEvents: Array<{ id: string; event: string; signature: string; payload: unknown; receivedAt: string }>;
  onRefresh: () => void;
}

const MCP_PRESETS = [
  {
    label: "Legacy MCP initialize (2025)",
    method: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "orteyo-demo-client", version: "1.0.0" },
    },
  },
  {
    label: "List MCP Tools (tools/list)",
    method: "tools/list",
    params: {},
  },
  {
    label: "Lookup Company via MCP",
    method: "tools/call",
    params: {
      name: "orteyo_lookup_company",
      arguments: { query: "STRIPE PAYMENTS COMPANY", jurisdiction: "US-DE" },
    },
  },
  {
    label: "Create Verification Session via MCP",
    method: "tools/call",
    params: {
      name: "orteyo_create_verification_session",
      arguments: { externalUserId: "claude_agent_user_42" },
    },
  },
  {
    label: "Ask Charlotte AI via MCP",
    method: "tools/call",
    params: {
      name: "orteyo_configure_flow_with_charlotte",
      arguments: { instruction: "Set user fee to $6.50 and keep IDs for 20 minutes" },
    },
  },
];

export function IntegrationsHub({
  endpoints,
  deliveries,
  sinkEvents,
  onRefresh,
}: IntegrationsHubProps) {
  const [newUrl, setNewUrl] = useState("https://example.com/webhooks/orteyo");
  const [copied, setCopied] = useState<string | null>(null);
  const [mcpMethod, setMcpMethod] = useState("tools/list");
  const [mcpParamsText, setMcpParamsText] = useState("{}");
  const [mcpOutput, setMcpOutput] = useState<string>("");
  const [mcpBusy, setMcpBusy] = useState(false);
  const [newWebhookSecret, setNewWebhookSecret] = useState<string | null>(null);

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        orteyo: {
          command: "npx",
          args: ["tsx", "server/mcp/stdio.ts"],
        },
      },
    },
    null,
    2
  );

  const copyText = async (label: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 1500);
  };

  const runMcpCall = async (methodOverride?: string, paramsOverride?: Record<string, unknown>) => {
    setMcpBusy(true);
    try {
      const method = methodOverride ?? mcpMethod;
      const params = paramsOverride ?? (JSON.parse(mcpParamsText || "{}") as Record<string, unknown>);
      const res = await api.callMcp(method, params);
      setMcpOutput(JSON.stringify(res, null, 2));
      onRefresh();
    } catch (err) {
      setMcpOutput(err instanceof Error ? err.message : "Invalid JSON or MCP error");
    } finally {
      setMcpBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left: Real-time Webhooks & Live Sink */}
      <div className="space-y-6 xl:col-span-6">
        <div className="surface-card p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <Webhook className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-white">Instant App Webhooks (HMAC-SHA256)</h2>
              <p className="text-xs text-zinc-400">
                Orteyo pushes signed JSON updates to your app the moment ID, liveness, KYB, or decisions complete.
              </p>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const endpoint = await api.createWebhookEndpoint(newUrl, ["*"]);
                setNewWebhookSecret(endpoint.secret ?? null);
                onRefresh();
              } catch (err) {
                setNewWebhookSecret(err instanceof Error ? `Error: ${err.message}` : "Unable to create endpoint");
              }
            }}
            className="flex gap-2"
          >
            <input
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="https://yourapp.com/api/orteyo-webhook"
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Endpoint
            </button>
          </form>

          {newWebhookSecret?.startsWith("Error:") ? (
            <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-800">
              {newWebhookSecret}
            </div>
          ) : newWebhookSecret && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900">
              <div className="font-semibold">Webhook signing secret — save it now</div>
              <code className="mt-1 block break-all font-mono">{newWebhookSecret}</code>
              <div className="mt-1 text-amber-800">It is shown only once and is not included in endpoint listings.</div>
            </div>
          )}

          <div className="space-y-2">
            {endpoints.map((ep) => (
              <div
                key={ep.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-slate-200">{ep.url}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
                    Secret: {ep.secret ? `${ep.secret.slice(0, 14)}••••` : "hidden · shown once at creation"}
                  </div>
                </div>
                <label className="flex items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={ep.enabled}
                    onChange={async (e) => {
                      await api.toggleWebhookEndpoint(ep.id, e.target.checked);
                      onRefresh();
                    }}
                    className="accent-indigo-500"
                  />
                  Active
                </label>
              </div>
            ))}
          </div>
        </div>

        {/* Live SSE Host App Receiver */}
        <div className="surface-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Live Host App Webhook Receiver</h3>
              <p className="text-xs text-slate-400">
                Real-time SSE feed of events received at <code className="text-indigo-300">/api/webhooks/sink</code>.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              LIVE SSE
            </span>
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto">
            {sinkEvents.length === 0 && deliveries.length === 0 ? (
              <p className="text-xs text-slate-500">
                No webhook events yet. Start or complete a verification session to watch instant updates stream here.
              </p>
            ) : (
              (sinkEvents.length > 0 ? sinkEvents : deliveries).slice(0, 12).map((item) => {
                const isSink = "receivedAt" in item;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-indigo-300">{item.event}</span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(isSink ? item.receivedAt : item.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="mt-1 truncate font-mono text-[10px] text-emerald-400">
                      X-Orteyo-Signature: {item.signature}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right: MCP Server for ChatGPT & Claude */}
      <div className="space-y-6 xl:col-span-6">
        <div className="surface-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-indigo-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Orteyo MCP Server (ChatGPT, Claude &amp; AI Agents)
              </h2>
              <p className="text-xs text-slate-400">
                Connect AI assistants over stdio or HTTP JSON-RPC (<code className="text-indigo-300">/api/mcp</code>).
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">Local MCP Config (run from the Orteyo repo)</span>
              <button
                type="button"
                onClick={() => void copyText("claude", claudeConfig)}
                className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300"
              >
                {copied === "claude" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied === "claude" ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="overflow-x-auto text-[11px] font-mono text-emerald-300">{claudeConfig}</pre>
            <p className="text-[11px] text-slate-500">Legacy clients use initialize. Modern 2026 clients use stateless server/discover and send protocol metadata with each request; see the examples below.</p>
          </div>

          <details className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-300">
            <summary className="cursor-pointer font-semibold text-white">Copyable HTTP examples</summary>
            <p className="mt-2 text-slate-400">2026-07-28 requests are stateless and carry version metadata on every call. Replace the live origin with your local server origin to test locally.</p>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-black/30 p-3 font-mono text-[11px] text-emerald-300">{`curl -sS https://orteyo-exp8.onrender.com/api/mcp \\
  -H 'Content-Type: application/json' \\
  -H 'MCP-Protocol-Version: 2026-07-28' -H 'Mcp-Method: server/discover' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}'

curl -sS https://orteyo-exp8.onrender.com/api/mcp \\
  -H 'Content-Type: application/json' -H 'MCP-Protocol-Version: 2026-07-28' -H 'Mcp-Method: tools/list' \\
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}'

curl -sS https://orteyo-exp8.onrender.com/api/mcp \\
  -H 'Content-Type: application/json' -H 'MCP-Protocol-Version: 2026-07-28' \\
  -H 'Mcp-Method: tools/call' -H 'Mcp-Name: orteyo_lookup_company' \\
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"orteyo_lookup_company","arguments":{"query":"STRIPE PAYMENTS COMPANY","jurisdiction":"US-DE"},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}'`}</pre>
            <p className="mt-2 text-slate-400">Webhook deliveries are JSON envelopes with <code>id</code>, <code>type</code>, <code>createdAt</code>, and <code>data</code>. Verify <code>X-Orteyo-Signature</code> against the exact raw request body using the endpoint secret.</p>
          </details>

          {/* Interactive MCP Inspector */}
          <div className="space-y-3 border-t border-slate-800 pt-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Terminal className="h-4 w-4 text-indigo-400" />
              Interactive MCP Tool Runner
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MCP_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setMcpMethod(preset.method);
                    setMcpParamsText(JSON.stringify(preset.params, null, 2));
                    void runMcpCall(preset.method, preset.params);
                  }}
                  className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 hover:border-indigo-500 hover:text-white"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2">
              <input
                value={mcpMethod}
                onChange={(e) => setMcpMethod(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-white"
              />
              <textarea
                rows={4}
                value={mcpParamsText}
                onChange={(e) => setMcpParamsText(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200"
              />
              <button
                type="button"
                disabled={mcpBusy}
                onClick={() => void runMcpCall()}
                className="rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
              >
                {mcpBusy ? "Waiting for Orteyo…" : "Send JSON-RPC Request"}
              </button>
            </div>

            {mcpOutput && (
              <pre className="max-h-64 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-sky-300">
                {mcpOutput}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
