import { useCallback, useEffect, useState } from "react";
import {
  Blocks,
  Cpu,
  LayoutGrid,
  Lock,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import type {
  AnalyticsSummary,
  KybCacheRecord,
  VaultItemMetadata,
  VerificationFlow,
  VerificationSession,
  WebhookDelivery,
  WebhookEndpoint,
} from "../shared/types.js";
import { api, formatMoney } from "./api.js";
import { BuilderStudio } from "./components/BuilderStudio.tsx";
import { HostedVerify } from "./components/HostedVerify.tsx";
import { IntegrationsHub } from "./components/IntegrationsHub.tsx";
import { LiveSessionsBridge } from "./components/LiveSessionsBridge.tsx";
import { NeonAuthControl } from "./components/NeonAuthModal.tsx";
import { OverviewHero } from "./components/OverviewHero.tsx";
import { VaultAndKyb } from "./components/VaultAndKyb.tsx";
import { realtimeClient } from "./neon.ts";

type TabId = "overview" | "studio" | "verify" | "vault" | "integrations";

export default function App() {
  const [tab, setTab] = useState<TabId>(() => {
    const param = new URLSearchParams(window.location.search).get("tab");
    if (
      param === "studio" ||
      param === "verify" ||
      param === "vault" ||
      param === "integrations"
    ) {
      return param;
    }
    return "overview";
  });

  const [flow, setFlow] = useState<VerificationFlow | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [sessions, setSessions] = useState<VerificationSession[]>([]);
  const [vaultItems, setVaultItems] = useState<VaultItemMetadata[]>([]);
  const [kybCache, setKybCache] = useState<KybCacheRecord[]>([]);
  const [endpoints, setEndpoints] = useState<WebhookEndpoint[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [sinkEvents, setSinkEvents] = useState<
    Array<{ id: string; event: string; signature: string; payload: unknown; receivedAt: string }>
  >([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dbProvider, setDbProvider] = useState<string>("sqlite-local");
  const [realtimeStatus, setRealtimeStatus] = useState<string>(
    realtimeClient ? "connecting" : "off"
  );

  const refreshAll = useCallback(async () => {
    try {
      const [health, flows, stats, sess, vault, kyb, eps, deliv, sink] = await Promise.all([
        api.getHealth(),
        api.listFlows(),
        api.getAnalytics(),
        api.listSessions(),
        api.listVault(),
        api.listKybCache(),
        api.listWebhookEndpoints(),
        api.listWebhookDeliveries(),
        api.listWebhookSink(),
      ]);
      setDbProvider(health.provider);
      if (flows[0]) setFlow(flows[0]);
      setAnalytics(stats);
      setSessions(sess);
      setVaultItems(vault);
      setKybCache(kyb);
      setEndpoints(eps);
      setDeliveries(deliv);
      setSinkEvents(sink);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load Orteyo API");
    }
  }, []);

  useEffect(() => {
    void refreshAll();
    const sse = new EventSource("/api/events");
    sse.addEventListener("webhook", () => {
      void refreshAll();
    });
    sse.addEventListener("session_updated", () => {
      void refreshAll();
    });
    return () => sse.close();
  }, [refreshAll]);

  const navItems: Array<{ id: TabId; label: string; icon: typeof Blocks }> = [
    { id: "overview", label: "Overview", icon: LayoutGrid },
    { id: "studio", label: "Flow Studio", icon: Blocks },
    { id: "verify", label: "Hosted Verify", icon: UserCheck },
    { id: "vault", label: "Vault & KYB", icon: Lock },
    { id: "integrations", label: "Webhooks & MCP", icon: Cpu },
  ];

  return (
    <div className="min-h-screen bg-[#09090b] bg-grid-subtle text-zinc-100">
      {/* Sleek Obsidian Navbar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#09090b]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setTab("overview")}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white text-zinc-950 shadow-sm">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-white">Orteyo</span>
              <span className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                v1.0
              </span>
            </div>
          </button>

          <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.02] p-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-white text-zinc-950 shadow-sm"
                      : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="hidden items-center gap-2.5 text-xs lg:flex">
            <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-zinc-400">
              DB: <span className="text-zinc-200">{dbProvider}</span>
            </span>
            {realtimeClient && (
              <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-zinc-400">
                RT:{" "}
                <span
                  className={
                    realtimeStatus === "live"
                      ? "text-emerald-400"
                      : realtimeStatus === "error"
                        ? "text-rose-400"
                        : "text-zinc-200"
                  }
                >
                  {realtimeStatus}
                </span>
              </span>
            )}
            <NeonAuthControl />
            {analytics && (
              <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-zinc-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>Margin {formatMoney(analytics.totalBuilderMarginCents, flow?.pricing.currency)}</span>
                <span className="text-zinc-600">|</span>
                <span className="text-emerald-400">Saved {formatMoney(analytics.kybTotalSavedCents)}</span>
              </div>
            )}
          </div>
        </div>
      </header>

      {realtimeClient && (
        <LiveSessionsBridge
          onStatusChange={setRealtimeStatus}
          onRowsChanged={() => void refreshAll()}
        />
      )}

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {loadError && (
          <div className="mb-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
            API connection warning: {loadError}
          </div>
        )}

        {tab === "overview" && (
          <OverviewHero flow={flow} analytics={analytics} onNavigate={setTab} />
        )}

        {flow && tab === "studio" && (
          <BuilderStudio
            flow={flow}
            onFlowChange={(next) => setFlow(next)}
            onLaunchHosted={() => setTab("verify")}
          />
        )}

        {flow && tab === "verify" && (
          <HostedVerify flow={flow} sessions={sessions} onRefreshAll={() => void refreshAll()} />
        )}

        {tab === "vault" && (
          <VaultAndKyb
            vaultItems={vaultItems}
            kybCache={kybCache}
            onRefresh={() => void refreshAll()}
          />
        )}

        {tab === "integrations" && (
          <IntegrationsHub
            endpoints={endpoints}
            deliveries={deliveries}
            sinkEvents={sinkEvents}
            onRefresh={() => void refreshAll()}
          />
        )}
      </main>
    </div>
  );
}
