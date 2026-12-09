import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  CreditCard,
  IdCard,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from "lucide-react";
import type { VerificationFlow, VerificationSession } from "../../shared/types.js";
import { api, formatMoney } from "../api.js";

interface HostedVerifyProps {
  flow: VerificationFlow;
  sessions: VerificationSession[];
  onRefreshAll: () => void;
}

const SAMPLE_MRZ = `P<USAMORGAN<<ALEXANDER<<<<<<<<<<<<<<<<<<<<<<
P884920141USA9205141M3108228<<<<<<<<<<<<<<00`;

const SAMPLE_COMPANIES = [
  "STRIPE PAYMENTS COMPANY",
  "ORTEYO LABS INC.",
  "MONZO BANK LIMITED",
  "SHELL DORMANT VENTURES LLC",
];

// Tiny valid 1x1 PNG data URL fallback when testing without webcam/file upload
const SAMPLE_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAE0lEQVR42mNk+M9Qz0AEYBxVSFQAAJ8EBf9d3sEAAAAASUVORK5CYII=";

export function HostedVerify({ flow, sessions, onRefreshAll }: HostedVerifyProps) {
  const enabledBlocks = flow.blocks.filter((b) => b.enabled);
  const [session, setSession] = useState<VerificationSession | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [externalUserId, setExternalUserId] = useState("merchant_demo_01");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ID step state
  const [docType, setDocType] = useState<"passport" | "drivers_license" | "national_id">("passport");
  const [fullName, setFullName] = useState("Alexander Morgan");
  const [docNumber, setDocNumber] = useState("P88492014");
  const [mrzText, setMrzText] = useState(SAMPLE_MRZ);
  const [idImageDataUrl, setIdImageDataUrl] = useState<string>(SAMPLE_PNG_DATA_URL);
  const [simulateTamper, setSimulateTamper] = useState(false);

  // Selfie liveness state
  const [spoofScenario, setSpoofScenario] = useState<
    "none" | "printed_photo" | "video_replay" | "deepfake_mask"
  >("none");
  const [webcamActive, setWebcamActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // KYB step state
  const [companyQuery, setCompanyQuery] = useState("STRIPE PAYMENTS COMPANY");
  const [jurisdiction, setJurisdiction] = useState("US-DE");
  const [forceRefresh, setForceRefresh] = useState(false);
  const [tryLiveGleif, setTryLiveGleif] = useState(false);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const currentBlock = enabledBlocks[stepIndex];

  const startNewSession = async () => {
    setBusy(true);
    setError(null);
    try {
      const created = await api.createSession(externalUserId || "guest_user", flow.id);
      setSession(created);
      setStepIndex(0);
      onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start session");
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file such as JPG, PNG, or WebP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("That image is over 5 MB. Choose a smaller photo and try again.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setIdImageDataUrl(reader.result);
    };
    reader.onerror = () => setError("We could not read that photo. Choose it again or use the sample image.");
    reader.readAsDataURL(file);
  };

  const startWebcam = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setWebcamActive(true);
    } catch {
      setError("Camera unavailable in this browser context—you can use Liveness Simulation below.");
    }
  };

  const captureWebcamFrame = (): string => {
    const video = videoRef.current;
    if (!video || !webcamActive) return SAMPLE_PNG_DATA_URL;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 320;
    canvas.height = video.videoHeight || 240;
    const ctx = canvas.getContext("2d");
    ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setWebcamActive(false);
    return canvas.toDataURL("image/png");
  };

  const advance = () => {
    if (stepIndex < enabledBlocks.length - 1) setStepIndex((i) => i + 1);
  };

  const handleIdSubmit = async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.submitId(session.id, {
        documentType: docType,
        claimedFullName: fullName,
        claimedDocumentNumber: docNumber,
        mrzText,
        imageBase64: idImageDataUrl,
        simulateTamper,
      });
      setSession(updated);
      onRefreshAll();
      advance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ID submission failed");
    } finally {
      setBusy(false);
    }
  };

  const handleLivenessSubmit = async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const selfieImage = webcamActive ? captureWebcamFrame() : SAMPLE_PNG_DATA_URL;
      const updated = await api.submitLiveness(session.id, {
        mode: webcamActive ? "webcam" : "simulation",
        challengePrompt: String(
          currentBlock?.config.challenge || "Look directly at the camera and blink once"
        ),
        frameCount: 4,
        motionVariance: spoofScenario === "none" ? 18 : 1,
        imageBase64: selfieImage,
        spoofScenario,
      });
      setSession(updated);
      onRefreshAll();
      advance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Liveness check failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCompanySubmit = async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.submitCompany(session.id, {
        query: companyQuery,
        jurisdiction,
        forceRefresh,
        tryLiveGleif,
      });
      setSession(updated);
      onRefreshAll();
      advance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Company lookup failed");
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async (markPaid: boolean) => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.completeSession(session.id, markPaid);
      setSession(updated);
      onRefreshAll();
      const reviewIdx = enabledBlocks.findIndex((b) => b.type === "review_submit");
      if (reviewIdx >= 0) setStepIndex(reviewIdx);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Completion failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Main Hosted Verification Card */}
      <div className="xl:col-span-8">
        {!session ? (
          <div className="surface-card rounded-2xl p-8 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-emerald-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h2 className="text-xl font-semibold tracking-tight text-white">Hosted Verification Sandbox</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
              Run a real end-to-end KYC + Liveness + Cached KYB session using the exact screen &amp; pricing you built in the Studio.
            </p>
            <div className="mx-auto mt-6 flex max-w-sm gap-2">
              <input
                value={externalUserId}
                onChange={(e) => setExternalUserId(e.target.value)}
                placeholder="External User ID"
                className="flex-1 rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void startNewSession()}
                className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
              >
                {busy ? "Starting..." : "Start Session"}
              </button>
            </div>
          </div>
        ) : (
          <div
            className="rounded-2xl border border-slate-700/80 p-6 shadow-2xl"
            style={{ backgroundColor: flow.theme.backgroundColor }}
          >
            {/* Header & Progress */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold text-white"
                  style={{ backgroundColor: flow.theme.primaryColor }}
                >
                  {flow.theme.logoText}
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">{flow.theme.brandName}</div>
                  <div className="text-xs font-mono text-slate-400">
                    {session.id} • user: {session.externalUserId}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">
                  Step {stepIndex + 1} / {enabledBlocks.length}
                </span>
                <button
                  type="button"
                  onClick={() => setSession(null)}
                  className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                >
                  New Session
                </button>
              </div>
            </div>

            {error && (
              <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                {error}
              </div>
            )}

            {/* Active Step Body */}
            {currentBlock?.type === "welcome" && (
              <div className="space-y-5 py-4">
                <h3 className="text-xl font-bold text-white">{currentBlock.title}</h3>
                <p className="text-sm text-slate-300">{currentBlock.subtitle}</p>
                <div className="flex flex-wrap gap-3 text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2">
                    <Lock className="h-3.5 w-3.5 text-emerald-400" />
                    AES-256-GCM Encrypted • {flow.retentionMinutes}m auto-purge
                  </span>
                  {flow.pricing.chargeEndUser && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2">
                      <CreditCard className="h-3.5 w-3.5 text-indigo-400" />
                      Verification Fee: {formatMoney(flow.pricing.userFeeCents, flow.pricing.currency)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={advance}
                  className="rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
                  style={{ backgroundColor: flow.theme.primaryColor }}
                >
                  Continue →
                </button>
              </div>
            )}

            {currentBlock?.type === "id_document" && (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <IdCard className="h-5 w-5 text-indigo-400" />
                  <h3 className="text-lg font-semibold text-white">{currentBlock.title}</h3>
                </div>
                <p className="text-xs text-slate-400">{currentBlock.subtitle}</p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Document Type</label>
                    <select
                      value={docType}
                      onChange={(e) => setDocType(e.target.value as typeof docType)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="passport">Passport</option>
                      <option value="drivers_license">Driver&apos;s License</option>
                      <option value="national_id">National ID</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Full Name</label>
                    <input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Document #</label>
                    <input
                      value={docNumber}
                      onChange={(e) => setDocNumber(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    ICAO TD3 MRZ (Optional — real checksum validation)
                  </label>
                  <textarea
                    rows={2}
                    value={mrzText}
                    onChange={(e) => setMrzText(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-emerald-300"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                    <Upload className="h-4 w-4 text-indigo-400" />
                    <span>Upload ID Photo (stored encrypted for {flow.retentionMinutes}m)</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleFileUpload(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-amber-300">
                    <input
                      type="checkbox"
                      checked={simulateTamper}
                      onChange={(e) => setSimulateTamper(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Simulate tampered ID
                  </label>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleIdSubmit()}
                  className="rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  style={{ backgroundColor: flow.theme.primaryColor }}
                >
                  {busy ? "Reading ID and securing photo…" : "Verify ID & Encrypt Photo →"}
                </button>
              </div>
            )}

            {currentBlock?.type === "selfie_liveness" && (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Camera className="h-5 w-5 text-indigo-400" />
                  <h3 className="text-lg font-semibold text-white">{currentBlock.title}</h3>
                </div>
                <p className="text-xs text-slate-400">{currentBlock.subtitle}</p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
                    {webcamActive ? (
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="h-40 w-full rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-40 flex-col items-center justify-center gap-2 text-xs text-slate-400">
                        <Camera className="h-8 w-8 text-slate-600" />
                        <button
                          type="button"
                          onClick={() => void startWebcam()}
                          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-white hover:bg-slate-800"
                        >
                          Enable Live Webcam
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 space-y-2">
                    <div className="text-xs font-semibold text-slate-200">
                      Anti-Spoof Test Mode
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Threshold: {flow.strictLivenessThreshold}%. Test real liveness vs. spoofing attacks:
                    </p>
                    <select
                      value={spoofScenario}
                      onChange={(e) => setSpoofScenario(e.target.value as typeof spoofScenario)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                    >
                      <option value="none">Real Live Human (Pass)</option>
                      <option value="printed_photo">Spoof: Printed Photo Hold-Up</option>
                      <option value="video_replay">Spoof: Phone/Tablet Video Replay</option>
                      <option value="deepfake_mask">Spoof: Synthetic Deepfake Mask</option>
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLivenessSubmit()}
                  className="rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  style={{ backgroundColor: flow.theme.primaryColor }}
                >
                  {busy ? "Checking liveness…" : "Complete Selfie Liveness →"}
                </button>
              </div>
            )}

            {currentBlock?.type === "company_lookup" && (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-indigo-400" />
                  <h3 className="text-lg font-semibold text-white">{currentBlock.title}</h3>
                </div>
                <p className="text-xs text-slate-400">{currentBlock.subtitle}</p>

                <div className="flex flex-wrap gap-1.5">
                  {SAMPLE_COMPANIES.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setCompanyQuery(name)}
                      className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 hover:border-indigo-500"
                    >
                      {name}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    value={companyQuery}
                    onChange={(e) => setCompanyQuery(e.target.value)}
                    placeholder="Company legal name or reg #"
                    className="sm:col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                  <select
                    value={jurisdiction}
                    onChange={(e) => setJurisdiction(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="ANY">Any Jurisdiction</option>
                    <option value="US-DE">US — Delaware</option>
                    <option value="US-CA">US — California</option>
                    <option value="GB">UK Companies House</option>
                    <option value="SG">Singapore ACRA</option>
                  </select>
                </div>

                <div className="flex flex-wrap gap-4 text-xs text-slate-300">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={forceRefresh}
                      onChange={(e) => setForceRefresh(e.target.checked)}
                      className="accent-indigo-500"
                    />
                    Force fresh registry pull (bypass cache)
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={tryLiveGleif}
                      onChange={(e) => setTryLiveGleif(e.target.checked)}
                      className="accent-indigo-500"
                    />
                    Try live GLEIF LEI API for unknown companies
                  </label>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCompanySubmit()}
                  className="rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  style={{ backgroundColor: flow.theme.primaryColor }}
                >
                  {busy ? "Checking company records…" : "Lookup Company Record →"}
                </button>
              </div>
            )}

            {currentBlock?.type === "payment" && (
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-5 w-5 text-indigo-400" />
                  <h3 className="text-lg font-semibold text-white">{currentBlock.title}</h3>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-300">Builder Verification Fee</span>
                    <span className="text-lg font-bold text-white">
                      {formatMoney(flow.pricing.userFeeCents, flow.pricing.currency)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Configured by {flow.theme.brandName}. Instant decision &amp; webhook fire right after checkout.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleComplete(true)}
                  className="rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  style={{ backgroundColor: flow.theme.primaryColor }}
                >
                  {busy
                    ? "Finalizing..."
                    : `Pay ${formatMoney(flow.pricing.userFeeCents, flow.pricing.currency)} & Complete →`}
                </button>
              </div>
            )}

            {currentBlock?.type === "review_submit" && (
              <div className="space-y-4">
                {session.status === "created" || session.status === "in_progress" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleComplete(true)}
                    className="rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
                    style={{ backgroundColor: flow.theme.primaryColor }}
                  >
                    Finalize &amp; Send Webhook
                  </button>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 p-4">
                      <div className="flex items-center gap-3">
                        {session.status === "approved" ? (
                          <CheckCircle2 className="h-8 w-8 text-emerald-400" />
                        ) : session.status === "rejected" ? (
                          <ShieldAlert className="h-8 w-8 text-rose-400" />
                        ) : (
                          <AlertTriangle className="h-8 w-8 text-amber-400" />
                        )}
                        <div>
                          <div className="text-lg font-bold uppercase text-white">
                            {session.status.replace("_", " ")}
                          </div>
                          <div className="text-xs text-slate-400">
                            Risk Score: {session.riskScore}/100 • Webhook dispatched in real time
                          </div>
                        </div>
                      </div>
                      <div className="text-right text-xs">
                        <div className="text-slate-400">Builder Margin</div>
                        <div className="text-base font-bold text-emerald-400">
                          {formatMoney(session.builderMarginCents, flow.pricing.currency)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                      {session.idResult && (
                        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                          <div className="font-semibold text-slate-200 mb-1">ID Document</div>
                          <div className="text-slate-300">{session.idResult.fullName}</div>
                          <div className="text-slate-400 font-mono">{session.idResult.documentNumber}</div>
                          <div className="mt-1 text-emerald-400">
                            Confidence: {session.idResult.confidence}% • MRZ{" "}
                            {session.idResult.mrzValid ? "Valid" : "Mismatch"}
                          </div>
                        </div>
                      )}
                      {session.livenessResult && (
                        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                          <div className="font-semibold text-slate-200 mb-1">Selfie Liveness</div>
                          <div
                            className={
                              session.livenessResult.passed ? "text-emerald-400 font-semibold" : "text-rose-400 font-semibold"
                            }
                          >
                            {session.livenessResult.passed ? "Live Human Passed" : "Spoof / Failed"}
                          </div>
                          <div className="text-slate-400">
                            Score: {session.livenessResult.livenessScore}% • Match:{" "}
                            {session.livenessResult.faceMatchScore}%
                          </div>
                          {session.livenessResult.spoofSignals.map((sig) => (
                            <div key={sig} className="mt-1 text-rose-300">
                              • {sig}
                            </div>
                          ))}
                        </div>
                      )}
                      {session.companyResult && (
                        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                          <div className="font-semibold text-slate-200 mb-1">Company KYB</div>
                          <div className="text-slate-300">{session.companyResult.legalName}</div>
                          <div className="text-slate-400">
                            {session.companyResult.registrationNumber} ({session.companyResult.status})
                          </div>
                          <div className="mt-1 text-[11px] text-slate-500">Source: {session.companyResult.source}</div>
                          {session.companyResult.source.includes("synthetic") && (
                            <div role="note" className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-amber-200">
                              Demo fallback only. This is not an official registry match.
                            </div>
                          )}
                          <div
                            className={`mt-1 font-semibold ${
                              session.companyResult.cacheHit ? "text-emerald-400" : "text-sky-400"
                            }`}
                          >
                            {session.companyResult.cacheHit
                              ? `CACHE HIT • Saved ${formatMoney(session.companyResult.savedCents)}`
                              : `Fresh Registry Pull (${formatMoney(session.companyResult.costCents)})`}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Recent Sessions Sidebar */}
      <div className="xl:col-span-4">
        <div className="surface-card rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Recent Verifications</h3>
            <button
              type="button"
              onClick={onRefreshAll}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              title="Refresh"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-2 max-h-[480px] overflow-y-auto">
            {sessions.length === 0 ? (
              <p className="text-xs text-slate-500">No verification sessions yet.</p>
            ) : (
              sessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSession(s);
                    const reviewIdx = enabledBlocks.findIndex((b) => b.type === "review_submit");
                    setStepIndex(reviewIdx >= 0 ? reviewIdx : 0);
                  }}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-left hover:border-slate-700 transition"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">{s.externalUserId}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        s.status === "approved"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : s.status === "rejected"
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-mono">{s.id}</span>
                    <span>Margin: {formatMoney(s.builderMarginCents, flow.pricing.currency)}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
