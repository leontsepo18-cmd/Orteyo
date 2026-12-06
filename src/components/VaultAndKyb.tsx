import { useState } from "react";
import { Building2, Clock, Eye, Lock, RefreshCw, Search, ShieldCheck, Trash2 } from "lucide-react";
import type { CompanyLookupResult, KybCacheRecord, VaultItemMetadata } from "../../shared/types.js";
import { api, formatMoney } from "../api.js";

interface VaultAndKybProps {
  vaultItems: VaultItemMetadata[];
  kybCache: KybCacheRecord[];
  onRefresh: () => void;
}

export function VaultAndKyb({ vaultItems, kybCache, onRefresh }: VaultAndKybProps) {
  const [query, setQuery] = useState("ORTEYO LABS INC.");
  const [jurisdiction, setJurisdiction] = useState("US-DE");
  const [forceRefresh, setForceRefresh] = useState(false);
  const [lookupResult, setLookupResult] = useState<CompanyLookupResult | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const handleLookup = async () => {
    if (!query.trim()) return;
    setLookupBusy(true);
    try {
      const res = await api.lookupKyb({ query, jurisdiction, forceRefresh });
      setLookupResult(res);
      onRefresh();
    } finally {
      setLookupBusy(false);
    }
  };

  const handlePurge = async (id: string) => {
    await api.purgeVaultItem(id);
    if (previewUrl?.includes(id)) setPreviewUrl(null);
    onRefresh();
  };

  const handlePurgeExpired = async () => {
    await api.purgeExpiredVault();
    onRefresh();
  };

  const totalHits = kybCache.reduce((sum, r) => sum + r.hitCount, 0);
  const totalSaved = kybCache.reduce((sum, r) => sum + r.totalSavedCents, 0);
  const activeVaultCount = vaultItems.filter((v) => !v.purgedAt).length;

  return (
    <div className="space-y-6">
      {/* Operational KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="surface-card p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">Cached Companies</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-white">{kybCache.length}</div>
        </div>
        <div className="surface-card p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">KYB Cache Hits</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-sky-400">{totalHits}</div>
        </div>
        <div className="surface-card p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">Repeat-Check Savings</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-emerald-400">
            {formatMoney(totalSaved)}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">Active Vault Items</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-amber-400">{activeVaultCount}</div>
        </div>
      </div>

      {/* KYB Cached Registry Lookup Section */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="surface-card p-5 lg:col-span-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-white">KYB Official Registry Lookup</h2>
              <p className="text-xs text-zinc-400">
                First lookup fetches official records ($1.20). Repeat lookups hit cache ($0.10) — saving $1.10 each.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Company name or registration #"
              className="col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <select
              value={jurisdiction}
              onChange={(e) => setJurisdiction(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
            >
              <option value="ANY">Any</option>
              <option value="US-DE">US-DE</option>
              <option value="US-CA">US-CA</option>
              <option value="GB">GB</option>
              <option value="SG">SG</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={forceRefresh}
                onChange={(e) => setForceRefresh(e.target.checked)}
                className="accent-indigo-500"
              />
              Bypass cache (force fresh)
            </label>
            <button
              type="button"
              disabled={lookupBusy}
              onClick={() => void handleLookup()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
            >
              <Search className="h-3.5 w-3.5" />
              {lookupBusy ? "Checking..." : "Lookup Company"}
            </button>
          </div>

          {lookupResult && (
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">{lookupResult.legalName}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    lookupResult.cacheHit
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-sky-500/20 text-sky-300"
                  }`}
                >
                  {lookupResult.cacheHit
                    ? `CACHE HIT • Saved ${formatMoney(lookupResult.savedCents)}`
                    : `FRESH PULL • ${formatMoney(lookupResult.costCents)}`}
                </span>
              </div>
              <div className="text-slate-400">
                Reg #: <span className="font-mono text-slate-200">{lookupResult.registrationNumber}</span> •{" "}
                {lookupResult.entityType}
              </div>
              <div className="text-slate-400">
                Status:{" "}
                <span
                  className={
                    lookupResult.status === "active" ? "text-emerald-400 font-semibold" : "text-rose-400 font-semibold"
                  }
                >
                  {lookupResult.status.toUpperCase()}
                </span>{" "}
                • Source: {lookupResult.source}
              </div>
              <div className="text-slate-400">{lookupResult.registeredAddress}</div>
            </div>
          )}
        </div>

        {/* KYB Cache Table */}
        <div className="surface-card p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Saved Official Company Records (Cache)</h2>
              <p className="text-xs text-slate-400">Repeat verifications reuse these records before TTL expiration.</p>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          {kybCache.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
              No cached KYB records yet. Run a company lookup on the left (then run it a second time!) to see cache savings.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Company</th>
                    <th className="py-2 pr-3">Reg #</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Cache Hits</th>
                    <th className="py-2 pr-3">Saved</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {kybCache.map((rec) => (
                    <tr key={rec.cacheKey}>
                      <td className="py-2.5 pr-3 font-medium text-white">{rec.legalName}</td>
                      <td className="py-2.5 pr-3 font-mono text-slate-300">{rec.registrationNumber}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={
                            rec.status === "active" ? "text-emerald-400" : "text-rose-400"
                          }
                        >
                          {rec.status}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-200">{rec.hitCount}</td>
                      <td className="py-2.5 pr-3 font-semibold text-emerald-400">
                        {formatMoney(rec.totalSavedCents)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await api.invalidateKybCache(rec.cacheKey);
                            onRefresh();
                          }}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          Invalidate
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Ephemeral Encrypted ID Vault */}
      <div className="surface-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Ephemeral Encrypted ID &amp; Selfie Vault (AES-256-GCM)
              </h2>
              <p className="text-xs text-slate-400">
                Uploaded ID images are encrypted at rest and automatically purged when their short retention window expires.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handlePurgeExpired()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
          >
            <Clock className="h-3.5 w-3.5 text-amber-400" />
            Sweep Expired Now
          </button>
        </div>

        {previewUrl && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-indigo-500/40 bg-slate-950 p-3">
            <div className="flex items-center gap-3">
              <img
                src={previewUrl}
                alt="Decrypted ephemeral preview"
                className="h-16 w-24 rounded-lg border border-slate-700 object-contain bg-slate-900"
              />
              <div className="text-xs text-slate-300">
                <div className="font-semibold text-white">Decrypted Ephemeral Preview</div>
                <div className="text-slate-400">Served on-the-fly from AES-256-GCM ciphertext while TTL is active.</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPreviewUrl(null)}
              className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300"
            >
              Close
            </button>
          </div>
        )}

        {vaultItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
            No encrypted ID artifacts yet. Run a Hosted Verify session to see encrypted short-TTL storage in action.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Vault ID</th>
                  <th className="py-2 pr-3">Kind</th>
                  <th className="py-2 pr-3">Cipher</th>
                  <th className="py-2 pr-3">Size</th>
                  <th className="py-2 pr-3">Est. Storage Cost</th>
                  <th className="py-2 pr-3">Status / Expiry</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {vaultItems.map((item) => {
                  const isPurged = Boolean(item.purgedAt);
                  return (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-3 font-mono text-slate-200">{item.id}</td>
                      <td className="py-2.5 pr-3 text-slate-300">{item.kind}</td>
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <ShieldCheck className="h-3 w-3" />
                          {item.algorithm}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">{item.byteSize} B</td>
                      <td className="py-2.5 pr-3 text-slate-300">
                        {formatMoney(item.estimatedStorageCostCents)}
                      </td>
                      <td className="py-2.5 pr-3">
                        {isPurged ? (
                          <span className="text-slate-500">Purged at {new Date(item.purgedAt!).toLocaleTimeString()}</span>
                        ) : (
                          <span className="text-amber-300">
                            Expires {new Date(item.expiresAt).toLocaleTimeString()}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-right space-x-2">
                        {!isPurged && (
                          <>
                            <button
                              type="button"
                              onClick={() => setPreviewUrl(`/api/vault/${item.id}/preview?t=${Date.now()}`)}
                              className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Decrypt
                            </button>
                            <button
                              type="button"
                              onClick={() => void handlePurge(item.id)}
                              className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Purge
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
