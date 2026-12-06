import { useState, type FormEvent } from "react";
import { LogIn, LogOut, Shield, X } from "lucide-react";
import { api } from "../api.js";
import { authClient } from "../neon.js";

export function NeonAuthControl() {
  if (!authClient) return null;
  return <NeonAuthControlInner client={authClient} />;
}

function NeonAuthControlInner({ client }: { client: NonNullable<typeof authClient> }) {
  const { data: session, isPending } = client.useSession();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [verifiedId, setVerifiedId] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "signup") {
        const res = await client.signUp.email({
          email,
          password,
          name: name || email.split("@")[0],
        });
        if (res.error) throw new Error(res.error.message || "Sign up failed");
      } else {
        const res = await client.signIn.email({ email, password });
        if (res.error) throw new Error(res.error.message || "Sign in failed");
      }
      setOpen(false);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  async function verifyWithBackend() {
    setError(null);
    const { data, error: tokErr } = await client.token();
    if (tokErr || !data?.token) {
      setError(tokErr?.message || "Could not obtain JWT");
      return;
    }
    const me = await api.getAuthMe(data.token);
    setVerifiedId(me.user.id);
  }

  if (isPending) {
    return (
      <span className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-zinc-400">
        Auth...
      </span>
    );
  }

  if (session?.user) {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void verifyWithBackend()}
          title="Verify Neon Auth JWT against /api/auth/me"
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
        >
          <Shield className="h-3 w-3" />
          <span>{session.user.email}</span>
          {verifiedId && <span className="font-mono text-[10px] text-emerald-400">✓ JWT</span>}
        </button>
        <button
          type="button"
          onClick={() => {
            setVerifiedId(null);
            void client.signOut();
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/[0.08]"
        >
          <LogOut className="h-3 w-3" />
          Sign out
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/25"
      >
        <LogIn className="h-3 w-3" />
        Sign in
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-slate-950 p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                {mode === "signin" ? "Sign in with Neon Auth" : "Create Neon Auth account"}
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              {mode === "signup" && (
                <div>
                  <label className="mb-1 block text-[11px] text-zinc-400">Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-zinc-400">Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                />
              </div>

              {error && (
                <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-white px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
              >
                {busy ? "Working..." : mode === "signin" ? "Sign in" : "Create account"}
              </button>
            </form>

            <div className="mt-3 text-center text-[11px] text-zinc-400">
              {mode === "signin" ? (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode("signup");
                  }}
                  className="hover:text-white"
                >
                  Need an account? Sign up
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode("signin");
                  }}
                  className="hover:text-white"
                >
                  Already have an account? Sign in
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
