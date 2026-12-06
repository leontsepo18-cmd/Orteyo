import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Camera,
  Check,
  Copy,
  Cpu,
  IdCard,
  Lock,
  Play,
  Sparkles,
  Webhook,
} from "lucide-react";
import type { AnalyticsSummary, VerificationFlow } from "../../shared/types.js";
import { formatMoney } from "../api.js";

interface OverviewHeroProps {
  flow: VerificationFlow | null;
  analytics: AnalyticsSummary | null;
  onNavigate: (tab: "overview" | "studio" | "verify" | "vault" | "integrations") => void;
}

const CODE_TABS = {
  sdk: {
    label: "SDK",
    code: `import { Orteyo } from "@orteyo/sdk";

const session = await orteyo.verifications.create({
  flowId: "b2b-merchant-onboarding",
  externalUserId: "usr_9821a",
  userFeeCents: 499,     // builder-set checkout fee
  retentionMinutes: 60,  // AES-256-GCM auto-purge
});`,
  },
  mcp: {
    label: "MCP Tool",
    code: `{
  "method": "tools/call",
  "params": {
    "name": "orteyo_lookup_company",
    "arguments": {
      "query": "STRIPE PAYMENTS COMPANY",
      "jurisdiction": "US-DE"
    }
  }
}
// → Cache HIT · $0.10 (saved $1.10)`,
  },
  webhook: {
    label: "Webhook",
    code: `// X-Orteyo-Signature: t=1796555,v1=9f4a81c...
{
  "type": "verification.completed",
  "data": {
    "sessionId": "ver_8b14e02a",
    "status": "approved",
    "riskScore": 5,
    "builderMarginCents": 294
  }
}`,
  },
};

export function OverviewHero({ flow, analytics, onNavigate }: OverviewHeroProps) {
  const [codeTab, setCodeTab] = useState<keyof typeof CODE_TABS>("sdk");
  const [copied, setCopied] = useState(false);

  const copyCode = async () => {
    await navigator.clipboard.writeText(CODE_TABS[codeTab].code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-10 pb-12">
      {/* Asymmetric Editorial Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[var(--ax-surface)] p-6 sm:p-10 lg:p-12">
        <div
          className="pointer-events-none absolute -top-40 right-0 h-96 w-96 rounded-full opacity-20 blur-3xl"
          style={{
            background: "radial-gradient(circle, var(--ax-accent) 0%, transparent 70%)",
          }}
        />

        <div className="relative grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 font-mono text-[11px] text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              KYC · CACHED KYB · EPHEMERAL VAULT · MCP
            </div>

            <h1 className="ax-display font-semibold text-white">
              Verify real people and companies before they pay or sign up.
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-zinc-400 sm:text-base">
              Orteyo reads government IDs, blocks photo and video replay spoofs, caches official
              corporate registry lookups to cut repeat costs by 91%, encrypts ID images for a short
              TTL, and lets builders set their own verification price.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate("studio")}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-zinc-200 transition"
              >
                Open Flow Studio
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate("verify")}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-zinc-100 hover:bg-white/[0.08] transition"
              >
                <Play className="h-3.5 w-3.5 text-emerald-400" />
                Run Live Verification
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-8 border-t border-white/[0.08] pt-5 text-xs">
              <div>
                <div className="font-mono text-base font-semibold text-white">
                  {analytics?.totalSessions ?? 0}
                </div>
                <div className="text-zinc-500">Verifications</div>
              </div>
              <div>
                <div className="font-mono text-base font-semibold text-emerald-400">
                  {formatMoney(analytics?.kybTotalSavedCents ?? 0)}
                </div>
                <div className="text-zinc-500">KYB Cache Saved</div>
              </div>
              <div>
                <div className="font-mono text-base font-semibold text-white">
                  {flow?.retentionMinutes ?? 60}m TTL
                </div>
                <div className="text-zinc-500">AES-256-GCM Vault</div>
              </div>
              <div>
                <div className="font-mono text-base font-semibold text-white">
                  {flow?.pricing.chargeEndUser
                    ? formatMoney(flow.pricing.userFeeCents, flow.pricing.currency)
                    : "$0.00"}
                </div>
                <div className="text-zinc-500">Builder User Fee</div>
              </div>
            </div>
          </div>

          {/* Interactive Code & MCP Terminal */}
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-white/10 bg-[#070709]">
              <div className="flex items-center justify-between border-b border-white/[0.08] px-3.5 py-2.5">
                <div className="flex items-center gap-1">
                  {(Object.keys(CODE_TABS) as Array<keyof typeof CODE_TABS>).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCodeTab(key)}
                      className={`rounded-md px-2.5 py-1 font-mono text-[11px] transition ${
                        codeTab === key
                          ? "bg-white/10 text-white"
                          : "text-zinc-500 hover:text-zinc-300"
                      }`}
                    >
                      {CODE_TABS[key].label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void copyCode()}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 font-mono text-[11px] text-zinc-400 hover:bg-white/5 hover:text-white"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-[12px] leading-6 text-zinc-200">
                <code>{CODE_TABS[codeTab].code}</code>
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* Asymmetric Bento Architecture (7/5 then 4/4/4 with distinct visual artifacts) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 7 cols: Identity + Liveness Pipeline */}
        <button
          type="button"
          onClick={() => onNavigate("verify")}
          className="surface-card group flex flex-col justify-between p-6 text-left lg:col-span-7"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-emerald-400">
                <IdCard className="h-3.5 w-3.5" />
                Identity &amp; Anti-Spoof
              </div>
              <h2 className="mt-2 text-lg font-semibold tracking-tight text-white">
                Document MRZ extraction + live selfie anti-spoofing
              </h2>
              <p className="mt-1 max-w-lg text-xs leading-relaxed text-zinc-400">
                Validates ICAO TD3 check digits, catches tampered IDs, and blocks printed photos,
                screen video replays, and synthetic masks.
              </p>
            </div>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-zinc-500 group-hover:text-white transition" />
          </div>

          <div className="mt-6 grid grid-cols-3 gap-2 border-t border-white/[0.07] pt-4 font-mono text-[11px]">
            <div className="rounded-lg bg-[#09090b] px-3 py-2 border border-white/[0.06]">
              <div className="text-zinc-500">01 · ID OCR</div>
              <div className="mt-0.5 text-zinc-200">MRZ Checksum</div>
            </div>
            <div className="rounded-lg bg-[#09090b] px-3 py-2 border border-white/[0.06]">
              <div className="text-zinc-500">02 · Liveness</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-emerald-400">
                <Camera className="h-3 w-3" />
                ≥ {flow?.strictLivenessThreshold ?? 80}% Pass
              </div>
            </div>
            <div className="rounded-lg bg-[#09090b] px-3 py-2 border border-white/[0.06]">
              <div className="text-zinc-500">03 · Decision</div>
              <div className="mt-0.5 text-zinc-200">Webhook Push</div>
            </div>
          </div>
        </button>

        {/* 5 cols: Cached KYB Cost Bar */}
        <button
          type="button"
          onClick={() => onNavigate("vault")}
          className="surface-card group flex flex-col justify-between p-6 text-left lg:col-span-5"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-sky-400">
                <Building2 className="h-3.5 w-3.5" />
                Cached KYB
              </div>
              <h2 className="mt-2 text-lg font-semibold tracking-tight text-white">
                91% cheaper repeat company checks
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                First lookup hits official corporate registries. Repeat checks serve verified cached records.
              </p>
            </div>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-zinc-500 group-hover:text-white transition" />
          </div>

          <div className="mt-6 space-y-2 border-t border-white/[0.07] pt-4 font-mono text-[11px]">
            <div className="flex items-center justify-between text-zinc-400">
              <span>Fresh Registry Pull</span>
              <span>$1.20</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/[0.06]">
              <div className="h-1.5 w-full rounded-full bg-zinc-500" />
            </div>
            <div className="flex items-center justify-between text-emerald-400 pt-1">
              <span>Cached KYB Hit</span>
              <span>$0.10</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/[0.06]">
              <div className="h-1.5 w-[9%] rounded-full bg-emerald-400" />
            </div>
          </div>
        </button>

        {/* 4 cols: Ephemeral Vault */}
        <button
          type="button"
          onClick={() => onNavigate("vault")}
          className="surface-card group p-5 text-left lg:col-span-4"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-amber-400">
              <Lock className="h-3.5 w-3.5" />
              Ephemeral Vault
            </span>
            <ArrowUpRight className="h-4 w-4 text-zinc-500 group-hover:text-white transition" />
          </div>
          <h3 className="mt-2.5 text-sm font-semibold text-white">
            Short-TTL AES-256-GCM storage
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            ID photos stay encrypted only for your retention window ({flow?.retentionMinutes ?? 60}m), then shred automatically.
          </p>
        </button>

        {/* 4 cols: Charlotte AI + Pricing */}
        <button
          type="button"
          onClick={() => onNavigate("studio")}
          className="surface-card group p-5 text-left lg:col-span-4"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-violet-400">
              <Sparkles className="h-3.5 w-3.5" />
              Studio + Charlotte AI
            </span>
            <ArrowUpRight className="h-4 w-4 text-zinc-500 group-hover:text-white transition" />
          </div>
          <h3 className="mt-2.5 text-sm font-semibold text-white">
            Drag-and-drop builder &amp; user pricing
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Customize screens visually or with Charlotte AI, and charge end users your own fee to earn net margin.
          </p>
        </button>

        {/* 4 cols: MCP & Webhooks */}
        <button
          type="button"
          onClick={() => onNavigate("integrations")}
          className="surface-card group p-5 text-left lg:col-span-4"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-emerald-400">
              <Cpu className="h-3.5 w-3.5" />
              <Webhook className="h-3.5 w-3.5" />
              MCP &amp; Webhooks
            </span>
            <ArrowUpRight className="h-4 w-4 text-zinc-500 group-hover:text-white transition" />
          </div>
          <h3 className="mt-2.5 text-sm font-semibold text-white">
            Claude / ChatGPT MCP + instant updates
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Connect AI agents via stdio or HTTP JSON-RPC and stream HMAC-SHA256 webhook events back to your app.
          </p>
        </button>
      </section>
    </div>
  );
}
