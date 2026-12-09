import { useCallback, useEffect, useState } from "react";
import {
  Blocks,
  Cpu,
  LayoutGrid,
  Lock,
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
import { api } from "./api.js";
import { BuilderStudio } from "./components/BuilderStudio.tsx";
import { HostedVerify } from "./components/HostedVerify.tsx";
import { IntegrationsHub } from "./components/IntegrationsHub.tsx";
import { LiveSessionsBridge } from "./components/LiveSessionsBridge.tsx";
import { NeonAuthControl } from "./components/NeonAuthModal.tsx";
import { SealMark } from "./components/Guilloche.tsx";
import { OverviewHero } from "./components/OverviewHero.tsx";
import { LandingPage } from "./components/LandingPage.tsx";
import { VaultAndKyb } from "./components/VaultAndKyb.tsx";
import { realtimeClient } from "./neon.ts";

type TabId = "overview" | "studio" | "verify" | "vault" | "integrations";

export default function App() {
  const [appStarted, setAppStarted] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has("tab") || params.has("session") || sessionStorage.getItem("orteyo-app-started") === "true";
  });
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

  const pageTitles: Record<TabId, { eyebrow: string; title: string; description: string }> = {
    overview: { eyebrow: "Workspace", title: "Overview", description: "Your identity operations at a glance." },
    studio: { eyebrow: "Configure", title: "Flow studio", description: "Design the checks, pricing, and experience in your verification flow." },
    verify: { eyebrow: "Simulate", title: "Hosted verification", description: "Run a complete verification session and inspect each decision." },
    vault: { eyebrow: "Data & intelligence", title: "Vault and KYB", description: "Manage short lived identity data and company registry checks." },
    integrations: { eyebrow: "Developers", title: "Integrations", description: "Connect event delivery and run the Orteyo MCP tools." },
  };

  const statusDot = realtimeStatus === "live" ? "bg-emerald-400" : realtimeStatus === "error" ? "bg-rose-400" : "bg-zinc-500";
  const idx = navItems.findIndex((n) => n.id === tab);

  const enterApp = () => {
    sessionStorage.setItem("orteyo-app-started", "true");
    setTab("overview");
    setAppStarted(true);
  };

  if (!appStarted) {
    return <LandingPage onGetStarted={enterApp} />;
  }

  return (
    <div className="app-shell min-h-screen text-zinc-100 xl:pl-[248px]">
      {/* desktop rail */}
      <aside className="rail theme-dark-scope hidden xl:flex">
        <button type="button" onClick={() => setTab("overview")} className="flex items-center gap-3 text-left">
          <SealMark size={44} />
          <span>
            <span className="block font-[family-name:var(--font-display)] text-[22px] font-light leading-none tracking-[-0.03em] text-white">Orteyo</span>
            <span className="label mt-1.5 block !text-[9px]">Identity · Series 26</span>
          </span>
        </button>

        <div className="mt-10 mb-3 label !text-[9px] !text-zinc-600">Index</div>
        <nav aria-label="Main navigation" className="flex flex-col gap-0.5">
          {navItems.map((item, i) => (
            <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`rail-link ${tab === item.id ? "on" : ""}`}>
              <span className="n">{String(i + 1).padStart(2, "0")}</span>
              {item.label}
            </button>
          ))}
        </nav>

        <div className="mt-auto space-y-4">
          <div className="space-y-2 border-t border-dashed border-white/15 pt-4">
            <span className="system-chip"><span className="live-dot h-1.5 w-1.5" />db / {dbProvider}</span>
            {realtimeClient && (
              <span className="system-chip block">
                <span className={`mr-2 inline-block h-1.5 w-1.5 rounded-full ${statusDot}`} />
                realtime / {realtimeStatus}
              </span>
            )}
          </div>
          <NeonAuthControl />
          <p className="microprint">SPECIMEN · NO. ORT-0482-7 · NOT VALID FOR TRAVEL · VERIFIED ON DEVICE ·</p>
        </div>
      </aside>

      {/* mobile bar */}
      <header className="mobile-bar sticky top-0 z-30 xl:hidden">
        <div className="flex items-center justify-between px-5 pt-3">
          <button type="button" onClick={() => setTab("overview")} className="flex items-center gap-2.5">
            <SealMark size={34} />
            <span className="font-[family-name:var(--font-display)] text-[20px] font-light tracking-[-0.03em] text-white">Orteyo</span>
          </button>
          <NeonAuthControl />
        </div>
        <nav aria-label="Main navigation" className="mobile-nav flex gap-1 px-3 pb-2 pt-2">
          {navItems.map((item) => (
            <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`rail-link !w-auto whitespace-nowrap ${tab === item.id ? "on" : ""}`}>
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {realtimeClient && (
        <LiveSessionsBridge
          onStatusChange={setRealtimeStatus}
          onRowsChanged={() => void refreshAll()}
        />
      )}

      <main className="mx-auto max-w-[1240px] px-5 pb-20 pt-8 sm:px-10 xl:pt-14">
        {loadError && (
          <div className="mb-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
            API connection warning: {loadError}
          </div>
        )}

        {tab !== "overview" && (
          <div className="mb-10">
            <p className="eyebrow"><b>{String(idx + 1).padStart(2, "0")} /</b>{pageTitles[tab].eyebrow}</p>
            <div className="mt-5 grid grid-cols-1 items-end gap-x-12 gap-y-4 lg:grid-cols-12">
              <h1 className="ax-h1 lg:col-span-7">{pageTitles[tab].title}</h1>
              <p className="max-w-md text-[15px] leading-relaxed text-zinc-400 lg:col-span-5 lg:justify-self-end">{pageTitles[tab].description}</p>
            </div>
            <div className="rule-ornate mt-8"><span className="text-[10px]">◆</span></div>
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
