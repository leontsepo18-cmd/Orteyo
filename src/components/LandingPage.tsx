import { ArrowDown, ArrowRight, ArrowUpRight, Fingerprint, LockKeyhole, Workflow } from "lucide-react";

interface LandingPageProps {
  onGetStarted: () => void;
}

const capabilities = [
  {
    icon: Fingerprint,
    label: "01 / Verify",
    title: "People and businesses, in one flow.",
    body: "Bring identity checks, liveness, and company verification together in a branded onboarding experience.",
  },
  {
    icon: LockKeyhole,
    label: "02 / Protect",
    title: "Sensitive data has an expiry.",
    body: "Identity documents are encrypted and held only for the short window your workflow needs.",
  },
  {
    icon: Workflow,
    label: "03 / Connect",
    title: "Ready for your stack.",
    body: "Build with the flow studio, connect signed webhooks, or call verification tools over MCP.",
  },
];

export function LandingPage({ onGetStarted }: LandingPageProps) {
  return (
    <div className="landing-page min-h-screen bg-[#faf8f5] text-[#121715]">
      <header className="landing-header mx-auto flex max-w-[1440px] items-center justify-between px-5 py-5 sm:px-10 lg:px-16">
        <a className="flex items-center gap-2.5" href="#top" aria-label="Orteyo home">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0c8c5e] text-white"><Fingerprint className="h-5 w-5" /></span>
          <span className="text-[19px] font-semibold tracking-[-.055em]">Orteyo</span>
        </a>
        <nav className="hidden items-center gap-8 text-[13px] text-[#59665f] md:flex" aria-label="Landing page">
          <a className="transition hover:text-[#0c8c5e]" href="#platform">Platform</a>
          <a className="transition hover:text-[#0c8c5e]" href="#security">Security</a>
          <a className="transition hover:text-[#0c8c5e]" href="#developers">Developers</a>
        </nav>
        <button onClick={onGetStarted} className="inline-flex items-center gap-2 rounded-full bg-[#121715] px-5 py-2.5 text-[12px] font-semibold text-white transition hover:bg-[#0c8c5e]">
          Get started <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </header>

      <main id="top">
        <section className="landing-hero relative mx-auto grid max-w-[1440px] items-center gap-12 overflow-hidden px-5 pb-20 pt-14 sm:px-10 md:pt-20 lg:grid-cols-[1.04fr_.96fr] lg:px-16 lg:pb-28 lg:pt-24">
          <div className="hero-telemetry" aria-hidden="true"><span>01</span><i /><span>▰</span><span>10</span><i /><span>⌁</span><span>03</span><i /><span>▰</span></div>
          <div className="relative z-10 max-w-[660px]">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-[#0c8c5e]/15 bg-white/75 px-3.5 py-2 font-mono text-[9px] uppercase tracking-[.16em] text-[#08704a]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#13aa75]" /> Identity infrastructure, made clear
            </div>
            <h1 className="font-[family-name:var(--font-display)] text-[clamp(3.5rem,8vw,7.6rem)] font-medium leading-[.92] tracking-[-.075em]">
              Trust, built<br />into <span className="text-[#0c8c5e]">every flow.</span>
            </h1>
            <p className="mt-7 max-w-[520px] text-[16px] leading-7 text-[#59665f] sm:text-[18px] sm:leading-8">
              Verify people and companies with one configurable platform. Keep sensitive identity data encrypted, connect your tools, and launch on your terms.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <button onClick={onGetStarted} className="group inline-flex items-center gap-3 rounded-full bg-[#121715] px-6 py-3.5 text-[13px] font-semibold text-white shadow-[0_12px_30px_-16px_rgba(18,23,21,.55)] transition hover:-translate-y-0.5 hover:bg-[#0c8c5e]">
                Get started <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </button>
              <a href="#platform" className="inline-flex items-center gap-2 px-2 py-3 text-[13px] font-medium text-[#485450] hover:text-[#0c8c5e]">
                Explore the platform <ArrowDown className="h-3.5 w-3.5" />
              </a>
            </div>
            <p className="mt-5 font-mono text-[9px] uppercase tracking-[.13em] text-[#818b85]">Start with the workspace · no setup required</p>
          </div>

          <div className="relative z-10 mx-auto w-full max-w-[550px] lg:justify-self-end">
            <div className="absolute -inset-8 rounded-[40px] bg-[radial-gradient(ellipse_at_center,rgba(19,170,117,.14),transparent_68%)] blur-xl" />
            <div className="relative overflow-hidden rounded-[22px] border border-black/[.08] bg-white shadow-[0_28px_80px_-42px_rgba(18,23,21,.34)]">
              <div className="flex items-center justify-between border-b border-black/[.06] px-5 py-4">
                <div className="flex items-center gap-2.5"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0c8c5e]/[.09] text-[#0c8c5e]"><Fingerprint className="h-4 w-4" /></span><span className="font-mono text-[9px] font-semibold tracking-[.13em] text-[#485450]">ORTEYO / ONBOARDING</span></div>
                <span className="rounded-full bg-[#0c8c5e]/[.08] px-2.5 py-1 font-mono text-[8px] uppercase tracking-[.12em] text-[#08704a]">Example flow</span>
              </div>
              <div className="p-5 sm:p-7">
                <div className="flex items-start justify-between gap-3">
                  <div><p className="font-mono text-[9px] uppercase tracking-[.16em] text-[#818b85]">Merchant verification</p><h2 className="mt-2 font-[family-name:var(--font-display)] text-[29px] tracking-[-.05em]">One clear path to trust.</h2></div>
                  <span className="font-mono text-[9px] text-[#818b85]">01 — 03</span>
                </div>
                <div className="mt-6 rounded-xl border border-black/[.07] bg-[#fafbf9] p-4">
                  <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0c8c5e]/[.09] text-[#0c8c5e]"><Fingerprint className="h-5 w-5" /></span><div className="flex-1"><p className="text-[12px] font-semibold">Identity document</p><p className="mt-0.5 text-[10px] text-[#818b85]">Encrypted · removed after retention window</p></div><span className="h-2 w-2 rounded-full bg-[#13aa75]" /></div>
                </div>
                <div className="my-2 ml-9 h-5 border-l border-dashed border-[#0c8c5e]/30" />
                <div className="rounded-xl border border-black/[.07] p-4">
                  <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0c8c5e]/[.09] text-[#0c8c5e]"><Workflow className="h-5 w-5" /></span><div className="flex-1"><p className="text-[12px] font-semibold">Business registry lookup</p><p className="mt-0.5 text-[10px] text-[#818b85]">Cached results help reduce repeat checks</p></div><span className="rounded-full bg-[#0c8c5e]/[.07] px-2 py-1 font-mono text-[8px] text-[#08704a]">READY</span></div>
                </div>
                <div className="mt-6 flex items-center justify-between border-t border-black/[.06] pt-4 font-mono text-[8px] uppercase tracking-[.12em] text-[#818b85]"><span>Private by design</span><span className="flex items-center gap-1.5 text-[#08704a]"><LockKeyhole className="h-3 w-3" /> Encrypted session</span></div>
              </div>
            </div>
            <div className="absolute -bottom-5 -left-5 hidden rounded-xl border border-black/[.07] bg-white px-4 py-3 shadow-lg sm:block"><p className="font-mono text-[8px] uppercase tracking-[.12em] text-[#818b85]">One platform</p><p className="mt-1 text-[12px] font-semibold">KYC · KYB · MCP</p></div>
          </div>
        </section>

        <section id="platform" className="border-y border-black/[.07] bg-white/65 px-5 py-16 sm:px-10 lg:px-16 lg:py-20">
          <div className="mx-auto max-w-[1280px]">
            <p className="font-mono text-[9px] uppercase tracking-[.18em] text-[#0c8c5e]">A calmer way to verify</p>
            <div className="mt-4 flex flex-col justify-between gap-5 md:flex-row md:items-end"><h2 className="max-w-[600px] font-[family-name:var(--font-display)] text-[clamp(2.4rem,5vw,4.3rem)] leading-[.98] tracking-[-.065em]">The checks you need.<br />A flow you control.</h2><p className="max-w-[360px] text-[14px] leading-6 text-[#59665f]">Configure identity, liveness, business lookup, pricing, and integrations from one workspace.</p></div>
            <div className="mt-12 grid gap-4 md:grid-cols-3">
              {capabilities.map(({ icon: Icon, label, title, body }, i) => <article id={i === 1 ? "security" : i === 2 ? "developers" : undefined} key={label} className="rounded-2xl border border-black/[.07] bg-[#fafbf9] p-6 sm:p-7"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0c8c5e]/[.09] text-[#0c8c5e]"><Icon className="h-5 w-5" /></span><p className="mt-7 font-mono text-[9px] uppercase tracking-[.14em] text-[#0c8c5e]">{label}</p><h3 className="mt-2 max-w-[260px] text-[19px] font-semibold leading-snug tracking-[-.04em]">{title}</h3><p className="mt-3 text-[12px] leading-6 text-[#68736d]">{body}</p></article>)}
            </div>
          </div>
        </section>

        <section className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-6 px-5 py-14 sm:px-10 md:flex-row md:items-center lg:px-16 lg:py-20">
          <div><p className="font-mono text-[9px] uppercase tracking-[.16em] text-[#0c8c5e]">Your workspace is ready</p><h2 className="mt-3 font-[family-name:var(--font-display)] text-[clamp(2rem,4vw,3.5rem)] tracking-[-.06em]">Start building with Orteyo.</h2></div>
          <button onClick={onGetStarted} className="inline-flex items-center gap-3 rounded-full bg-[#121715] px-6 py-3.5 text-[13px] font-semibold text-white transition hover:bg-[#0c8c5e]">Get started <ArrowRight className="h-4 w-4" /></button>
        </section>
      </main>
      <footer className="border-t border-black/[.07] px-5 py-5 text-center font-mono text-[8px] uppercase tracking-[.14em] text-[#818b85] sm:px-10">Orteyo · Identity infrastructure · Built for clear, secure onboarding</footer>
    </div>
  );
}
