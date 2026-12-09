import { useId } from "react";

/** A family of rotated ellipses: the classic engraved rosette. */
function Rosette({ rx, ry, n, stroke, width = 0.6, opacity = 1 }: { rx: number; ry: number; n: number; stroke: string; width?: number; opacity?: number }) {
  return (
    <g fill="none" stroke={stroke} strokeWidth={width} opacity={opacity}>
      {Array.from({ length: n }, (_, i) => (
        <ellipse key={i} rx={rx} ry={ry} transform={`rotate(${(i * 180) / n})`} />
      ))}
    </g>
  );
}

/** Small decorative rosette for card corners. */
export function GuillocheCorner({ className = "", hue = "#0c8c5e" }: { className?: string; hue?: string }) {
  return (
    <svg className={className} viewBox="-100 -100 200 200" aria-hidden>
      <Rosette rx={90} ry={30} n={30} stroke={hue} opacity={0.55} />
      <Rosette rx={70} ry={46} n={24} stroke={hue} opacity={0.35} />
      <Rosette rx={40} ry={14} n={36} stroke={hue} opacity={0.5} />
    </svg>
  );
}

const MICRO = "ORTEYO · VERIFIED IDENTITY · AES-256-GCM · ICAO TD3 · HMAC-SHA256 · NO PHOTOGRAPH RETAINED · ";

/** Round brand mark: microprint ring + check. */
export function SealMark({ size = 40 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="-50 -50 100 100" aria-hidden>
      <defs>
        <linearGradient id={`f${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffc27a" />
          <stop offset=".5" stopColor="#ff8fa3" />
          <stop offset="1" stopColor="#7fb2ff" />
        </linearGradient>
        <path id={`r${id}`} d="M0,-41 a41,41 0 1,1 -0.01,0" />
      </defs>
      <circle r="48" fill="#0e1117" stroke="#8fa6ff" strokeOpacity=".5" strokeWidth="1" />
      <Rosette rx={38} ry={13} n={18} stroke="#8fa6ff" opacity={0.5} width={0.5} />
      <text fontSize="5.4" fill="#8fa6ff" opacity=".75" letterSpacing="1.6" fontFamily="Geist Mono, monospace">
        <textPath href={`#r${id}`}>{MICRO.repeat(2)}</textPath>
      </text>
      <circle r="21" fill={`url(#f${id})`} />
      <path d="M-9,0.5 L-2.5,7 L10,-7" fill="none" stroke="#0e1117" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The hero centrepiece: rotating engraved rosettes, microprint rings, a verifying sweep. */
export function GuillocheSeal() {
  const id = useId().replace(/:/g, "");
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[560px]">
      <svg viewBox="-260 -260 520 520" className="absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <linearGradient id={`foil${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#08704a" />
            <stop offset=".3" stopColor="#18e299" />
            <stop offset=".6" stopColor="#0c8c5e" />
            <stop offset="1" stopColor="#0c8c5e" />
          </linearGradient>
          <linearGradient id={`wedge${id}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#0c8c5e" stopOpacity="0" />
            <stop offset="1" stopColor="#0c8c5e" stopOpacity=".5" />
          </linearGradient>
          <path id={`o${id}`} d="M0,-240 a240,240 0 1,1 -0.01,0" />
          <path id={`i${id}`} d="M0,-226 a226,226 0 1,1 -0.01,0" />
          <radialGradient id={`glow${id}`}>
            <stop offset="0" stopColor="#0c8c5e" stopOpacity=".18" />
            <stop offset="1" stopColor="#0c8c5e" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle r="250" fill={`url(#glow${id})`} />
        <circle r="248" fill="none" stroke="#0c8c5e" strokeOpacity=".35" />
        <circle r="214" fill="none" stroke="#0e1117" strokeOpacity=".12" />

        <g className="spin-slow">
          <text fontSize="8" fill="#0e1117" opacity=".55" letterSpacing="3.2" fontFamily="Geist Mono, monospace">
            <textPath href={`#o${id}`}>{MICRO.repeat(3)}</textPath>
          </text>
        </g>
        <g className="spin-rev">
          <text fontSize="6" fill="#0c8c5e" opacity=".6" letterSpacing="2.4" fontFamily="Geist Mono, monospace">
            <textPath href={`#i${id}`}>{MICRO.repeat(3)}</textPath>
          </text>
        </g>

        <g className="spin-slow"><Rosette rx={200} ry={64} n={56} stroke="#0c8c5e" opacity={0.42} /></g>
        <g className="spin-rev"><Rosette rx={178} ry={110} n={44} stroke="#0e1117" opacity={0.16} /></g>
        <g className="foil-anim"><g className="spin-slow"><Rosette rx={128} ry={40} n={64} stroke={`url(#foil${id})`} width={0.7} opacity={0.85} /></g></g>
        <g className="spin-rev"><Rosette rx={92} ry={70} n={40} stroke="#0c8c5e" opacity={0.35} /></g>

        <g className="sweep">
          <circle r="243" fill="none" stroke="none" />
          <path d="M0,0 L232,-72 A243,243 0 0,1 232,0 Z" fill={`url(#wedge${id})`} />
          <line x1="0" y1="0" x2="243" y2="0" stroke="#0c8c5e" strokeOpacity=".9" strokeWidth="1" />
        </g>

        {/* ── medallion ── */}
        <circle r="92" fill="#0e1117" />
        <circle r="92" fill="none" stroke="#b6efd7" strokeOpacity=".85" strokeWidth="1.2" />
        <circle r="88" fill="none" stroke="#b6efd7" strokeOpacity=".35" strokeWidth=".6" />
        <circle r="79" fill="none" stroke="#def7e9" strokeOpacity=".14" strokeWidth=".6" />
        <circle r="62" fill="none" stroke="#b6efd7" strokeOpacity=".4" strokeWidth=".6" />
        {Array.from({ length: 72 }, (_, i) => (
          <line key={i} x1="0" y1="-56" x2="0" y2={i % 6 === 0 ? -61 : -59} stroke="#b6efd7" strokeOpacity={i % 6 === 0 ? 0.8 : 0.4} strokeWidth=".7" transform={`rotate(${i * 5})`} />
        ))}

        <defs>
          <path id={`top${id}`} d="M-69,0 a69,69 0 0,1 138,0" />
          <path id={`bot${id}`} d="M-75,0 a75,75 0 0,0 150,0" />
          <clipPath id={`disc${id}`}><circle r="50" /></clipPath>
          <radialGradient id={`hi${id}`} cx=".3" cy=".25" r=".8">
            <stop offset="0" stopColor="#fff" stopOpacity=".65" />
            <stop offset=".45" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`sheen${id}`} gradientUnits="userSpaceOnUse" x1="-60" y1="-60" x2="-20" y2="-20">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset=".5" stopColor="#fff" stopOpacity=".55" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
            <animateTransform attributeName="gradientTransform" type="translate" values="-50 -50; 90 90; 90 90" keyTimes="0;.35;1" dur="5s" repeatCount="indefinite" />
          </linearGradient>
        </defs>

        <text fontSize="7.2" fill="#b6efd7" letterSpacing="3.4" fontFamily="Geist Mono, monospace" fontWeight="600" textAnchor="middle">
          <textPath href={`#top${id}`} startOffset="50%">№ ORT-0482-7</textPath>
        </text>
        <text fontSize="7.2" fill="#b6efd7" letterSpacing="5" fontFamily="Geist Mono, monospace" fontWeight="600" textAnchor="middle">
          <textPath href={`#bot${id}`} startOffset="50%">VERIFIED</textPath>
        </text>
        <text x="-76" y="2.6" fontSize="7" fill="#b6efd7" opacity=".7" textAnchor="middle">◆</text>
        <text x="76" y="2.6" fontSize="7" fill="#b6efd7" opacity=".7" textAnchor="middle">◆</text>

        <g clipPath={`url(#disc${id})`}>
          <g className="foil-anim"><circle r="50" fill={`url(#foil${id})`} /></g>
          <g opacity=".3" stroke="#0e1117" fill="none" strokeWidth=".5">
            {Array.from({ length: 28 }, (_, i) => (
              <ellipse key={i} rx="50" ry="17" transform={`rotate(${(i * 180) / 28})`} />
            ))}
          </g>
          <circle r="50" fill={`url(#hi${id})`} />
          <circle r="50" fill={`url(#sheen${id})`} />
        </g>
        <circle r="50" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth=".8" />
        <circle r="50.8" fill="none" stroke="#0e1117" strokeOpacity=".6" strokeWidth=".8" />

        <path d="M-19,2 L-6,15 L20,-15" fill="none" stroke="#0e1117" strokeOpacity=".35" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" transform="translate(0.8 1.6)" />
        <path d="M-19,2 L-6,15 L20,-15" fill="none" stroke="#0e1117" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M-19,2 L-6,15 L20,-15" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" transform="translate(-1 -1.4)" />
      </svg>
    </div>
  );
}
