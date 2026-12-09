import { useState } from "react";
import { ArrowRight, ArrowUpRight, Building2, Check, Copy, Fingerprint, Play, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import type { AnalyticsSummary, VerificationFlow } from "../../shared/types.js";
import { formatMoney } from "../api.js";
import { GuillocheCorner } from "./Guilloche.tsx";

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

/** Tiny tokenizer: comments, strings, numbers, keys. */
function highlight(code: string): ReactNode[] {
  const re = /(\/\/.*$)|("(?:[^"\\]|\\.)*")(\s*:)?|(\b\d[\d.]*\b)|(\b(?:import|from|const|await|new)\b)/gm;
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(code))) {
    if (m.index > last) out.push(code.slice(last, m.index));
    if (m[1]) out.push(<span key={n++} className="tok-c">{m[1]}</span>);
    else if (m[2]) {
      out.push(<span key={n++} className={m[3] ? "tok-f" : "tok-s"}>{m[2]}</span>);
      if (m[3]) out.push(<span key={n++} className="tok-k">{m[3]}</span>);
    } else if (m[4]) out.push(<span key={n++} className="tok-n">{m[4]}</span>);
    else if (m[5]) out.push(<span key={n++} className="tok-k">{m[5]}</span>);
    last = m.index + m[0].length;
  }
  out.push(code.slice(last));
  return out;
}

type TabKey = "studio" | "verify" | "vault" | "integrations";

const TELEMETRY_MARKS = ["▰", "01", "···", "▰", "10", "⌁", "▰", "03", "···", "▰", "11", "⌁"];

function VerificationPreview({ retention }: { retention: number }) {
  const steps = [
    { icon: Fingerprint, label: "Identity document", state: "Verified", done: true },
    { icon: ShieldCheck, label: "Liveness check", state: "Passed", done: true },
    { icon: Building2, label: "Company registry", state: "Checking", done: false },
  ];

  return (
    <div className="hero-preview-wrap" aria-label="Preview of an Orteyo identity verification">
      <div className="hero-preview-glow" />
      <div className="hero-preview">
        <div className="flex items-center justify-between border-b border-black/[.06] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0c8c5e]/10 text-[#0c8c5e]"><ShieldCheck className="h-4 w-4" /></span>
            <span className="font-mono text-[10px] font-semibold tracking-[.13em] text-[#485450]">ORTEYO / VERIFY</span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0c8c5e]/[.08] px-2.5 py-1 font-mono text-[9px] uppercase tracking-[.1em] text-[#08704a]"><i className="h-1.5 w-1.5 rounded-full bg-[#18a979]" /> Live session</span>
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-mono text-[9px] uppercase tracking-[.16em] text-[#818b85]">Business onboarding</p>
              <h3 className="mt-1.5 font-[family-name:var(--font-display)] text-[25px] font-medium tracking-[-.04em] text-[#121715]">Verify your identity</h3>
            </div>
            <span className="rounded-md border border-black/[.08] px-2 py-1 font-mono text-[9px] text-[#818b85]">01 / 03</span>
          </div>

          <div className="identity-preview-card mt-5 flex items-center gap-4 rounded-xl border border-black/[.07] p-4">
            <div className="identity-card-art relative flex h-[92px] w-[132px] shrink-0 flex-col justify-between overflow-hidden rounded-lg border border-[#0c8c5e]/15 p-3">
              <div className="absolute -right-8 -top-8 h-20 w-20 rounded-full border border-[#0c8c5e]/15" />
              <div className="absolute -right-5 -top-5 h-14 w-14 rounded-full border border-[#0c8c5e]/15" />
              <div className="flex items-center justify-between font-mono text-[7px] uppercase tracking-[.14em] text-[#08704a]">
                <span>Passport</span><span className="text-[13px]">◎</span>
              </div>
              <div className="relative flex items-end gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0c8c5e]/10"><Fingerprint className="h-4 w-4 text-[#0c8c5e]" /></span>
                <span className="font-mono text-[7px] leading-[1.7] tracking-[.1em] text-[#59665f]">ALEX MORGAN<br />P&lt;USA••••••</span>
              </div>
            </div>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-[#121715]">Document scan complete</p>
              <p className="mt-1 text-[11px] text-[#77827c]">MRZ and check digits verified</p>
              <span className="mt-3 inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[.1em] text-[#0c8c5e]"><Check className="h-3 w-3" /> Authentic</span>
            </div>
          </div>

          <div className="mt-5 space-y-1">
            {steps.map(({ icon: Icon, label, state, done }) => (
              <div key={label} className="flex items-center gap-3 border-b border-black/[.055] py-3 last:border-0">
                <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${done ? "bg-[#0c8c5e]/[.08] text-[#0c8c5e]" : "bg-[#f1f3f0] text-[#77827c]"}`}><Icon className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[#2a3631]">{label}</span>
                <span className={`font-mono text-[9px] uppercase tracking-[.08em] ${done ? "text-[#0c8c5e]" : "text-[#77827c]"}`}>{state}</span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between rounded-lg bg-[#f7f8f6] px-3 py-2.5">
            <span className="flex items-center gap-2 text-[10px] text-[#59665f]"><ShieldCheck className="h-3.5 w-3.5 text-[#0c8c5e]" /> Encrypted at rest</span>
            <span className="font-mono text-[9px] text-[#818b85]">AUTO-PURGE · {retention} MIN</span>
          </div>
        </div>
      </div>
      <div className="hero-preview-note"><span className="hero-note-dot" /> Every step, one secure flow</div>
    </div>
  );
}

interface Plate {
  n: string;
  tag: string;
  title: string;
  body: string;
  tab: TabKey;
  span: string;
  visual: ReactNode;
}

export function OverviewHero({ flow, analytics, onNavigate }: OverviewHeroProps) {
  const [codeTab, setCodeTab] = useState<keyof typeof CODE_TABS>("sdk");
  const [copied, setCopied] = useState(false);

  const copyCode = async () => {
    await navigator.clipboard.writeText(CODE_TABS[codeTab].code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const retention = flow?.retentionMinutes ?? 60;
  const threshold = flow?.strictLivenessThreshold ?? 80;

  const stats = [
    { value: String(analytics?.totalSessions ?? 0), label: "Verifications issued" },
    { value: formatMoney(analytics?.kybTotalSavedCents ?? 0), label: "Saved by KYB cache" },
    { value: `${retention}′`, label: "Vault retention" },
    { value: flow?.pricing.chargeEndUser ? formatMoney(flow.pricing.userFeeCents, flow.pricing.currency) : "$0.00", label: "Fee per check" },
  ];
  const lines = CODE_TABS[codeTab].code.split("\n");

  const ring = 2 * Math.PI * 34;
  const plates: Plate[] = [
    {
      n: "01", tag: "ICAO TD3 · MRZ", title: "Documents", tab: "verify", span: "lg:col-span-2",
      body: "Machine-readable zones are parsed and every check digit verified. Altered or forged IDs fail before a person ever looks at them.",
      visual: (
        <div className="font-mono text-[11px] leading-[1.9] tracking-[.14em] text-zinc-400">
          <div>P&lt;ORT<span className="text-[#0c8c5e]">DOE</span>&lt;&lt;<span className="text-[#0c8c5e]">JANE</span>&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;</div>
          <div>4820176<span className="rounded bg-[#0c8c5e]/15 px-0.5 text-[#0c8c5e]">3</span>ORT9206<span className="rounded bg-[#0c8c5e]/15 px-0.5 text-[#0c8c5e]">1</span>F3012<span className="rounded bg-[#0c8c5e]/15 px-0.5 text-[#0c8c5e]">7</span>&lt;&lt;&lt;&lt;&lt;&lt;04</div>
        </div>
      ),
    },
    {
      n: "02", tag: "Anti-spoof", title: "Liveness", tab: "verify", span: "",
      body: "Printed photos, screen replays and synthetic masks never clear the bar.",
      visual: (
        <div>
          <div className="relative h-2 rounded-full bg-white/10">
            <div className="bar-fill h-2 rounded-full" style={{ width: "96%", background: "var(--foil)" }} />
            <span className="absolute -top-1.5 h-5 w-px bg-white/70" style={{ left: `${threshold}%` }} />
          </div>
          <div className="mt-2 flex justify-between font-mono text-[10px] uppercase tracking-[.12em] text-zinc-500"><span>0</span><span className="text-[#0c8c5e]">pass ≥ {threshold}%</span><span>100</span></div>
        </div>
      ),
    },
    {
      n: "03", tag: "Registry · cached", title: "Company KYB", tab: "vault", span: "",
      body: "First lookup hits the registry. Repeats serve the verified record, 91% cheaper.",
      visual: (
        <div className="space-y-2.5 font-mono text-[10.5px] text-zinc-400">
          <div><div className="mb-1 flex justify-between"><span>fresh pull</span><span>$1.20</span></div><div className="h-1.5 rounded-full bg-white/10"><div className="bar-fill h-1.5 w-full rounded-full bg-zinc-500" /></div></div>
          <div><div className="mb-1 flex justify-between text-[#0c8c5e]"><span>cache hit</span><span>$0.10</span></div><div className="h-1.5 rounded-full bg-white/10"><div className="bar-fill h-1.5 w-[9%] rounded-full bg-[#0c8c5e]" /></div></div>
        </div>
      ),
    },
    {
      n: "04", tag: "AES-256-GCM", title: "Ephemeral vault", tab: "vault", span: "lg:col-span-2",
      body: `ID images are encrypted at rest and shredded when the ${retention}-minute retention window closes. Nothing lingers.`,
      visual: (
        <div className="flex items-center gap-5">
          <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90">
            <circle cx="40" cy="40" r="34" fill="none" stroke="rgb(239 233 216 / 10%)" strokeWidth="3" />
            <circle cx="40" cy="40" r="34" fill="none" stroke="#0c8c5e" strokeWidth="3" strokeLinecap="round" strokeDasharray={ring} strokeDashoffset={ring * 0.28} />
          </svg>
          <div className="font-mono text-[11px] uppercase tracking-[.14em] text-zinc-400">
            <div className="num text-[34px] normal-case tracking-[-0.03em] text-white">{retention}:00</div>
            until shred
          </div>
        </div>
      ),
    },
    {
      n: "05", tag: "Flow builder · Charlotte AI", title: "Studio", tab: "studio", span: "lg:col-span-2",
      body: "Reorder steps, rewrite copy, set brand and price. Ask Charlotte in plain English and keep the margin on every check.",
      visual: (
        <div className="space-y-1.5 font-mono text-[11px] text-zinc-400">
          {["Verify your identity", "Government-issued ID", "Live selfie check"].map((t, i) => (
            <div key={t} className="flex items-center gap-3 rounded-md border border-white/10 bg-white/[0.03] px-3 py-1.5">
              <span className="text-[#0c8c5e]">{String(i + 1).padStart(2, "0")}</span>{t}
              <Check className="ml-auto h-3 w-3 text-[#0c8c5e]" />
            </div>
          ))}
        </div>
      ),
    },
    {
      n: "06", tag: "HMAC-SHA256 · MCP", title: "Webhooks", tab: "integrations", span: "",
      body: "Signed events out. Agents in over MCP.",
      visual: (
        <div className="break-all rounded-md border border-white/10 bg-white/[0.04] p-2.5 font-mono text-[10px] leading-relaxed text-zinc-400">
          <span className="text-[#0c8c5e]">verification.completed</span><br />X-Orteyo-Signature: t=1796555,v1=9f4a81c…
        </div>
      ),
    },
  ];

  return (
    <div className="pb-16">
      {/* ── HERO ── */}
      <section className="hero-stage relative grid grid-cols-1 items-center gap-x-10 gap-y-12 pb-6 pt-2 lg:grid-cols-12">
        <div className="hero-telemetry" aria-hidden="true">
          <div className="hero-telemetry-track">
            {[...TELEMETRY_MARKS, ...TELEMETRY_MARKS].map((mark, i) => (
              <span key={`${i}-${mark}`} className={mark === "▰" ? "telemetry-bar" : "telemetry-glyph"}>{mark}</span>
            ))}
          </div>
        </div>
        <div className="lg:col-span-7">
          <p className="eyebrow flex items-center gap-2"><span className="hero-live-dot" /><b>Identity infrastructure /</b>For modern onboarding</p>
          <h1 className="ax-display mt-7 max-w-[740px]">
            Trust, built into <span className="ax-serif-i foil-text">every flow.</span>
          </h1>
          <p className="mt-7 max-w-[490px] text-[16px] leading-[1.7] text-zinc-500">
            Verify people and businesses in one configurable flow. Keep identity data encrypted for a short window, then let it purge automatically.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => onNavigate("studio")} className="btn-primary rounded-full">Build your flow <ArrowRight className="h-4 w-4" /></button>
            <button type="button" onClick={() => onNavigate("verify")} className="btn-ghost rounded-full"><Play className="h-3 w-3 fill-current" /> Try a live demo</button>
          </div>
          <div className="mt-9 flex flex-wrap gap-x-6 gap-y-2 font-mono text-[9px] uppercase tracking-[.12em] text-zinc-500">
            {["KYC + KYB", "Encrypted vault", "API · Webhooks · MCP"].map((item) => <span key={item} className="flex items-center gap-2"><Check className="h-3 w-3 text-[#0c8c5e]" />{item}</span>)}
          </div>
        </div>

        <div className="lg:col-span-5 lg:pl-2">
          <VerificationPreview retention={retention} />
        </div>
      </section>

      {/* ── NUMBERS ── */}
      <section className="stat-strip mt-14 grid-cols-2 border-y border-dashed border-white/15 py-7 sm:grid-cols-4">
        {stats.map((st) => (
          <div key={st.label} className="stat-cell">
            <div className="label">{st.label}</div>
            <div className="num mt-3 text-[46px] leading-none tracking-[-0.04em] text-white tnum">{st.value}</div>
          </div>
        ))}
      </section>

      {/* ── SECURITY FEATURES ── */}
      <section className="mt-28">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="eyebrow"><b>06 /</b>Security features</p>
            <h2 className="ax-h1 mt-5">Everything on the <span className="ax-serif-i text-[#0c8c5e]">plate.</span></h2>
          </div>
          <p className="max-w-xs text-[14px] leading-relaxed text-zinc-400">Each check is its own engraved plate. Open one to configure it.</p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {plates.map((pl) => (
            <button key={pl.n} type="button" onClick={() => onNavigate(pl.tab)} className={`plate group ${pl.span}`}>
              <GuillocheCorner className="guil" />
              <div className="relative flex items-start justify-between">
                <span className="big-n">{pl.n}</span>
                <span className="label mt-1 !text-[#0c8c5e]">{pl.tag}</span>
              </div>
              <div className="relative my-6">{pl.visual}</div>
              <div className="relative">
                <div className="flex items-end justify-between gap-4">
                  <h3 className="font-[family-name:var(--font-display)] text-[28px] font-light leading-none tracking-[-0.03em] text-white">{pl.title}</h3>
                  <ArrowUpRight className="h-5 w-5 shrink-0 text-zinc-500 transition duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#0c8c5e]" />
                </div>
                <p className="mt-3 max-w-md text-[13.5px] leading-relaxed text-zinc-400">{pl.body}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* ── DEVELOPERS ── */}
      <section className="mt-32 grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <p className="eyebrow"><b>07 /</b>For developers</p>
          <h2 className="ax-h1 mt-5">One call to <span className="ax-serif-i text-[#0c8c5e]">issue.</span></h2>
          <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-zinc-400">
            Create a session from the SDK, look up a company over MCP, and verify the signed webhook that comes back. The same flow you design in Studio.
          </p>
        </div>
        <div className="lg:col-span-7">
          <div className="certificate theme-dark-scope overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 px-3">
              <div className="flex items-center">
                {(Object.keys(CODE_TABS) as Array<keyof typeof CODE_TABS>).map((key) => (
                  <button key={key} type="button" onClick={() => setCodeTab(key)} className={`relative px-4 py-3.5 font-mono text-[11px] uppercase tracking-[.14em] transition ${codeTab === key ? "text-[#0c8c5e]" : "text-zinc-500 hover:text-zinc-200"}`}>
                    {CODE_TABS[key].label}
                    {codeTab === key && <span className="absolute inset-x-3 bottom-0 h-px bg-[#0c8c5e]" />}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => void copyCode()} className="inline-flex items-center gap-1.5 px-2 py-1.5 font-mono text-[11px] uppercase tracking-[.14em] text-zinc-500 transition hover:text-white">
                {copied ? <Check className="h-3 w-3 text-[#0c8c5e]" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="overflow-x-auto py-5 font-mono text-[12.5px] leading-[1.85] text-zinc-300">
              <code>
                {lines.map((ln, i) => (
                  <div key={`${codeTab}-${i}`} className="flex px-5">
                    <span className="mr-5 w-4 shrink-0 select-none text-right text-[#3a4357]">{i + 1}</span>
                    <span className="whitespace-pre">{highlight(ln)}</span>
                  </div>
                ))}
              </code>
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
