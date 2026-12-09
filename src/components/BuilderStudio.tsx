import { useState, type DragEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Building2,
  Camera,
  CheckCircle2,
  CreditCard,
  DollarSign,
  GripVertical,
  IdCard,
  Play,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { FlowBlock, FlowBlockType, VerificationFlow } from "../../shared/types.js";
import { api, formatMoney } from "../api.js";

interface BuilderStudioProps {
  flow: VerificationFlow;
  onFlowChange: (flow: VerificationFlow) => void;
  onLaunchHosted: () => void;
}

const BLOCK_ICONS: Record<FlowBlockType, typeof IdCard> = {
  welcome: ShieldCheck,
  id_document: IdCard,
  selfie_liveness: Camera,
  company_lookup: Building2,
  payment: CreditCard,
  review_submit: CheckCircle2,
};

const CHARLOTTE_SUGGESTIONS = [
  "Charge users $9.99 and require company lookup",
  "Store ID photos for 15 minutes and tighten liveness to 90%",
  "Switch theme to emerald green for brand NovaPay",
  "Remove payment step and apply B2B marketplace preset",
];

export function BuilderStudio({ flow, onFlowChange, onLaunchHosted }: BuilderStudioProps) {
  const [selectedBlockId, setSelectedBlockId] = useState<string>(flow.blocks[1]?.id || flow.blocks[0]?.id);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveBadge, setSaveBadge] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [charlottePrompt, setCharlottePrompt] = useState("");
  const [charlotteBusy, setCharlotteBusy] = useState(false);
  const [charlotteFeed, setCharlotteFeed] = useState<
    Array<{ role: "user" | "assistant"; text: string; actions?: string[] }>
  >([
    {
      role: "assistant",
      text: "Hi, I'm Charlotte AI. Tell me how you want your verification screen styled, priced, or secured—I'll update the drag-and-drop flow instantly.",
    },
  ]);

  const selectedBlock = flow.blocks.find((b) => b.id === selectedBlockId) || flow.blocks[0];

  const persistFlow = async (next: VerificationFlow) => {
    onFlowChange(next);
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await api.updateFlow(flow.id, next);
      onFlowChange(saved);
      setSaveBadge("Saved");
      setTimeout(() => setSaveBadge(null), 1500);
    } catch (err) {
      onFlowChange(flow);
      setSaveError(err instanceof Error ? err.message : "Could not save flow. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDrop = (targetIdx: number) => {
    if (dragIndex === null || dragIndex === targetIdx) return;
    const nextBlocks = [...flow.blocks];
    const [moved] = nextBlocks.splice(dragIndex, 1);
    nextBlocks.splice(targetIdx, 0, moved);
    setDragIndex(null);
    void persistFlow({ ...flow, blocks: nextBlocks });
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= flow.blocks.length) return;
    const nextBlocks = [...flow.blocks];
    const [moved] = nextBlocks.splice(index, 1);
    nextBlocks.splice(target, 0, moved);
    void persistFlow({ ...flow, blocks: nextBlocks });
  };

  const updateBlock = (id: string, patch: Partial<FlowBlock>) => {
    const nextBlocks = flow.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b));
    void persistFlow({ ...flow, blocks: nextBlocks });
  };

  const askCharlotte = async (promptText?: string) => {
    const query = (promptText ?? charlottePrompt).trim();
    if (!query || charlotteBusy) return;
    setCharlotteFeed((prev) => [...prev, { role: "user", text: query }]);
    if (!promptText) setCharlottePrompt("");
    setCharlotteBusy(true);
    try {
      const res = await api.askCharlotte(flow.id, query);
      onFlowChange(res.flow);
      setCharlotteFeed((prev) => [
        ...prev,
        { role: "assistant", text: res.reply, actions: res.actionsApplied },
      ]);
    } catch (err) {
      setCharlotteFeed((prev) => [
        ...prev,
        { role: "assistant", text: `${err instanceof Error ? err.message : "Charlotte could not update the flow."} Please retry; your current flow was not changed.` },
      ]);
    } finally {
      setCharlotteBusy(false);
    }
  };

  const enabledBlocks = flow.blocks.filter((b) => b.enabled);
  const wholesaleFreshCents =
    (enabledBlocks.some((b) => b.type === "id_document") ? flow.pricing.baseKycCostCents : 0) +
    (enabledBlocks.some((b) => b.type === "selfie_liveness") ? flow.pricing.baseLivenessCostCents : 0) +
    (enabledBlocks.some((b) => b.type === "company_lookup") ? flow.pricing.baseKybCostCents : 0) +
    1;
  const wholesaleCachedCents =
    wholesaleFreshCents -
    (enabledBlocks.some((b) => b.type === "company_lookup")
      ? flow.pricing.baseKybCostCents - flow.pricing.baseKybCacheHitCostCents
      : 0);
  const userPriceCents = flow.pricing.chargeEndUser ? flow.pricing.userFeeCents : 0;
  const netMarginFresh = userPriceCents - wholesaleFreshCents;
  const netMarginCached = userPriceCents - wholesaleCachedCents;

  const radiusClass =
    flow.theme.borderRadius === "pill"
      ? "rounded-3xl"
      : flow.theme.borderRadius === "sharp"
        ? "rounded-none"
        : "rounded-xl";

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left: Drag-and-Drop Flow Builder */}
      <div className="space-y-4 xl:col-span-4">
        <div className="surface-card rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-white">Verification Pipeline</h2>
              <p className="text-xs text-zinc-400">Drag to reorder or toggle required checks.</p>
            </div>
            <span className="rounded-md border border-emerald-400/20 bg-emerald-400/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
              {saving ? "Saving..." : saveBadge || "Synced"}
            </span>
          </div>
          {saveError && (
            <div role="alert" className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <span>{saveError}</span>
              <button type="button" onClick={() => setSaveError(null)} className="shrink-0 underline">Dismiss</button>
            </div>
          )}

          <div className="space-y-2">
            {flow.blocks.map((block, index) => {
              const Icon = BLOCK_ICONS[block.type];
              const isSelected = block.id === selectedBlock?.id;
              return (
                <div
                  key={block.id}
                  draggable
                  onDragStart={() => setDragIndex(index)}
                  onDragOver={(e: DragEvent<HTMLDivElement>) => e.preventDefault()}
                  onDrop={() => handleDrop(index)}
                  onClick={() => setSelectedBlockId(block.id)}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 transition ${
                    isSelected
                      ? "border-emerald-400/40 bg-emerald-400/[0.06]"
                      : "border-white/[0.06] bg-white/[0.02] hover:border-white/15"
                  } ${!block.enabled ? "opacity-50" : ""}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <GripVertical className="h-4 w-4 shrink-0 text-slate-500" />
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-indigo-400">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-100">{block.title}</div>
                      <div className="flex items-center gap-2 text-[11px] text-slate-400">
                        <span>{block.type}</span>
                        {block.required && (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-amber-300">
                            Required
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => moveBlock(index, -1)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                      title="Move up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveBlock(index, 1)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                      title="Move down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="checkbox"
                      checked={block.enabled}
                      onChange={(e) => updateBlock(block.id, { enabled: e.target.checked })}
                      className="ml-1 h-4 w-4 accent-indigo-500"
                      title="Enable step"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Block & Security Settings */}
        {selectedBlock && (
          <div className="surface-card rounded-2xl p-4 space-y-3">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Step Copy &amp; Guardrails
            </h3>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Step Title</label>
              <input
                value={selectedBlock.title}
                onChange={(e) => updateBlock(selectedBlock.id, { title: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Subtitle</label>
              <textarea
                rows={2}
                value={selectedBlock.subtitle}
                onChange={(e) => updateBlock(selectedBlock.id, { subtitle: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={selectedBlock.required}
                onChange={(e) => updateBlock(selectedBlock.id, { required: e.target.checked })}
                className="accent-indigo-500"
              />
              Require this step to pass verification
            </label>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800">
              <div>
                <label className="block text-[11px] text-slate-400">ID Vault TTL (m)</label>
                <input
                  type="number"
                  min={5}
                  max={10080}
                  value={flow.retentionMinutes}
                  onChange={(e) =>
                    void persistFlow({ ...flow, retentionMinutes: Math.max(5, Number(e.target.value)) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400">Liveness Min %</label>
                <input
                  type="number"
                  min={50}
                  max={99}
                  value={flow.strictLivenessThreshold}
                  onChange={(e) =>
                    void persistFlow({
                      ...flow,
                      strictLivenessThreshold: Math.min(99, Math.max(50, Number(e.target.value))),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400">KYB Cache (h)</label>
                <input
                  type="number"
                  min={1}
                  max={8760}
                  value={flow.kybCacheTtlHours}
                  onChange={(e) =>
                    void persistFlow({ ...flow, kybCacheTtlHours: Math.max(1, Number(e.target.value)) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Center: Live Branded Verification Screen Preview */}
      <div className="space-y-4 xl:col-span-4">
        <div className="surface-card rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-white">Hosted Screen Preview</h2>
              <p className="text-xs text-zinc-400">Live end-user modal before signup or payout.</p>
            </div>
            <button
              type="button"
              onClick={onLaunchHosted}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 transition"
            >
              <Play className="h-3.5 w-3.5" />
              Test Live Flow
            </button>
          </div>

          {/* Theme quick controls */}
          <div className="mb-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
            <div>
              <label className="block text-[10px] text-slate-400">Brand Name</label>
              <input
                value={flow.theme.brandName}
                onChange={(e) =>
                  void persistFlow({
                    ...flow,
                    theme: { ...flow.theme, brandName: e.target.value },
                  })
                }
                className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400">Accent Color</label>
              <div className="mt-0.5 flex items-center gap-1.5">
                <input
                  type="color"
                  value={flow.theme.primaryColor}
                  onChange={(e) =>
                    void persistFlow({
                      ...flow,
                      theme: { ...flow.theme, primaryColor: e.target.value },
                    })
                  }
                  className="h-7 w-9 cursor-pointer rounded border border-slate-700 bg-slate-900"
                />
                <span className="text-[11px] font-mono text-slate-300">{flow.theme.primaryColor}</span>
              </div>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400">Corners</label>
              <select
                value={flow.theme.borderRadius}
                onChange={(e) =>
                  void persistFlow({
                    ...flow,
                    theme: {
                      ...flow.theme,
                      borderRadius: e.target.value as "sharp" | "rounded" | "pill",
                    },
                  })
                }
                className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
              >
                <option value="rounded">Rounded</option>
                <option value="pill">Pill</option>
                <option value="sharp">Sharp</option>
              </select>
            </div>
          </div>

          {/* Phone / Embedded Screen Mockup */}
          <div
            className={`border border-slate-700/80 p-5 shadow-2xl transition-all ${radiusClass} ${flow.theme.backgroundColor === "#f8fafc" ? "" : "theme-dark-scope"}`}
            style={{ backgroundColor: flow.theme.backgroundColor }}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-xs font-bold text-white"
                  style={{ backgroundColor: flow.theme.primaryColor }}
                >
                  {flow.theme.logoText || "OR"}
                </div>
                <div>
                  <div
                    className={`text-sm font-semibold ${
                      flow.theme.backgroundColor === "#f8fafc" ? "text-slate-900" : "text-white"
                    }`}
                  >
                    {flow.theme.brandName}
                  </div>
                  <div className="text-[11px] text-slate-400">Powered by Orteyo</div>
                </div>
              </div>
              {flow.pricing.chargeEndUser && (
                <span
                  className="rounded-full px-2.5 py-1 text-xs font-semibold text-white"
                  style={{ backgroundColor: flow.theme.primaryColor }}
                >
                  {formatMoney(flow.pricing.userFeeCents, flow.pricing.currency)}
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              {enabledBlocks.map((blk, i) => {
                const Icon = BLOCK_ICONS[blk.type];
                const isLight = flow.theme.backgroundColor === "#f8fafc";
                return (
                  <div
                    key={blk.id}
                    className={`flex items-start gap-3 border p-3 ${radiusClass} ${
                      isLight
                        ? "border-slate-200 bg-white text-slate-900"
                        : "border-slate-800 bg-slate-900/90 text-slate-100"
                    }`}
                  >
                    <div
                      className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                      style={{ backgroundColor: flow.theme.primaryColor }}
                    >
                      {i + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <Icon className="h-3.5 w-3.5 opacity-80" />
                        <span>{blk.title}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">{blk.subtitle}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between text-[11px] text-slate-400">
              <span>IDs AES-256 encrypted • {flow.retentionMinutes}m auto-purge</span>
              <span>Liveness ≥ {flow.strictLivenessThreshold}%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Charlotte AI + Custom Pricing & Margin Engine */}
      <div className="space-y-4 xl:col-span-4">
        {/* Charlotte AI */}
        <div className="surface-card rounded-2xl p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-emerald-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-white">Charlotte AI</h2>
              <p className="text-xs text-zinc-400">Configure steps, rules, theme &amp; pricing via prompt.</p>
            </div>
          </div>

          <div className="mb-3 max-h-56 space-y-2 overflow-y-auto rounded-xl border border-white/[0.06] bg-slate-950 p-3">
            {charlotteFeed.map((msg, idx) => (
              <div
                key={idx}
                className={`rounded-lg px-3 py-2 text-xs whitespace-pre-line ${
                  msg.role === "user"
                    ? "ml-6 bg-indigo-600/25 text-indigo-100"
                    : "mr-4 bg-slate-900 text-slate-200 border border-slate-800"
                }`}
              >
                <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider opacity-70">
                  {msg.role === "assistant" && <Bot className="h-3 w-3 text-indigo-400" />}
                  {msg.role === "user" ? "You" : "Charlotte AI"}
                </div>
                {msg.text}
              </div>
            ))}
          </div>

          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {CHARLOTTE_SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void askCharlotte(s)}
                className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 hover:border-indigo-500 hover:text-white transition"
              >
                {s}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askCharlotte();
            }}
            className="flex gap-2"
          >
            <input
              value={charlottePrompt}
              onChange={(e) => setCharlottePrompt(e.target.value)}
              placeholder="e.g. Set fee to $7.50 and use teal theme..."
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={charlotteBusy}
              className="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
            >
              {charlotteBusy ? "..." : "Apply"}
            </button>
          </form>
        </div>

        {/* Custom User Pricing & Builder Margin */}
        <div className="surface-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-white">Custom User Pricing</h2>
            </div>
            <label className="flex items-center gap-1.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={flow.pricing.chargeEndUser}
                onChange={(e) => {
                  const checked = e.target.checked;
                  const nextBlocks = flow.blocks.map((b) =>
                    b.type === "payment" ? { ...b, enabled: checked } : b
                  );
                  void persistFlow({
                    ...flow,
                    blocks: nextBlocks,
                    pricing: { ...flow.pricing, chargeEndUser: checked },
                  });
                }}
                className="accent-emerald-500"
              />
              Charge End User
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">End-User Price ({flow.pricing.currency})</label>
              <input
                type="number"
                step="0.50"
                min={0}
                disabled={!flow.pricing.chargeEndUser}
                value={(flow.pricing.userFeeCents / 100).toFixed(2)}
                onChange={(e) =>
                  void persistFlow({
                    ...flow,
                    pricing: {
                      ...flow.pricing,
                      userFeeCents: Math.max(0, Math.round(Number(e.target.value) * 100)),
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Currency</label>
              <select
                value={flow.pricing.currency}
                onChange={(e) =>
                  void persistFlow({
                    ...flow,
                    pricing: {
                      ...flow.pricing,
                      currency: e.target.value as "USD" | "EUR" | "GBP",
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white"
              >
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-400">
              <span>Wholesale cost (fresh KYB)</span>
              <span>{formatMoney(wholesaleFreshCents, flow.pricing.currency)}</span>
            </div>
            <div className="flex justify-between text-emerald-400">
              <span>Wholesale cost (cached KYB hit)</span>
              <span>{formatMoney(wholesaleCachedCents, flow.pricing.currency)}</span>
            </div>
            <div className="border-t border-slate-800 pt-1.5 flex justify-between font-semibold text-white">
              <span>Your net margin / check</span>
              <span className={netMarginCached >= 0 ? "text-emerald-400" : "text-rose-400"}>
                {formatMoney(netMarginFresh, flow.pricing.currency)} →{" "}
                {formatMoney(netMarginCached, flow.pricing.currency)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
