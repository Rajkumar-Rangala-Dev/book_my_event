"use client";
/*
 * A line of Carnatic notation, handwritten on a ruled line and "written out" as you scroll.
 *
 * The phrase is Mayamalavagowla, the first raga taught in Carnatic music: the ascent (arohana)
 * and descent (avarohana), then a short sangati with karvai commas (held notes). It uses the real
 * marks: a dot above a swara for the upper octave, a dot below for the lower octave, slurs over
 * phrases, `|` between tala sections and `||` at the end of a cycle.
 *
 * Writing advances in visible steps (stop-motion), not a smooth tween, so it feels like a pen.
 * Visitors who prefer reduced motion see the finished line.
 */
import { useMotionValueEvent, useScroll } from "motion/react";
import { useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/components/animation/StaffRibbon";

type Tok = { k: "s"; t: string; oct?: 1 | -1 } | { k: "c" } | { k: "bar" } | { k: "end" };

const s = (t: string, oct?: 1 | -1): Tok => ({ k: "s", t, oct });
const PHRASE: Tok[] = [
  s("స"), s("రి"), s("గ"), s("మ"), { k: "bar" }, s("ప"), s("ద"), s("ని"), s("స", 1), { k: "end" },
  s("స", 1), s("ని"), s("ద"), s("ప"), { k: "bar" }, s("మ"), s("గ"), s("రి"), s("స"), { k: "end" },
  s("స"), { k: "c" }, s("ని", -1), s("ద", -1), { k: "bar" }, s("ని", -1), s("స"), { k: "c" }, s("రి"), s("గ"), { k: "end" },
];
/** Slurs drawn over these token index ranges (inclusive). */
const SLURS: [number, number][] = [[1, 3], [6, 8], [15, 18], [22, 23], [27, 29]];

const H = 156;
const BASE = 98; // the ruled line
const WIDTH = { s: 48, c: 26, bar: 34, end: 46 } as const;
const START = 150;

const layout = (() => {
  let x = START;
  return PHRASE.map((tok) => {
    const w = WIDTH[tok.k];
    const cx = x + w / 2;
    x += w;
    return { tok, cx };
  });
})();
const W = layout[layout.length - 1].cx + 90;

/** Seeded jitter so the server and the browser draw the same "hand". */
function rng(seed: number) {
  let v = seed;
  return () => {
    v = (v * 16807) % 2147483647;
    return (v - 1) / 2147483646;
  };
}
const rule = (() => {
  const r = rng(11);
  let d = `M24 ${BASE + 9}`;
  for (let x = 64; x <= W - 20; x += 64) d += ` Q${x - 32} ${(BASE + 9 + (r() - 0.5) * 3.2).toFixed(1)} ${x} ${(BASE + 9 + (r() - 0.5) * 2.4).toFixed(1)}`;
  return d;
})();
const tilt = (() => {
  const r = rng(29);
  return layout.map(() => ((r() - 0.5) * 7).toFixed(1));
})();

export function SargamLine({ tone = "dark", className = "", label = "Mayamalavagowla · arohana, avarohana", opacity = 1 }: { tone?: "dark" | "light"; className?: string; label?: string | null; opacity?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = usePrefersReducedMotion();
  const [p, setP] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 92%", "center 40%"] });
  const step = (v: number) => Math.min(1, Math.round(v * 22) / 22);
  useMotionValueEvent(scrollYProgress, "change", (v) => setP(step(v)));
  const drawn = reduce ? 1 : p;
  const ink = tone === "light" ? "text-white" : "text-ink";
  const shown = (x: number) => (x / W <= drawn ? 1 : 0);

  return (
    <div ref={ref} aria-hidden className={`pointer-events-none select-none overflow-hidden ${ink} ${className}`} style={{ opacity }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block w-full min-w-[760px] max-w-[1440px]" fill="none" stroke="currentColor" strokeLinecap="round" style={{ filter: "url(#ink-rough)" }}>
        {label && (
          <text x={26} y={BASE + 44} fill="currentColor" stroke="none" fontSize={17} style={{ fontFamily: "var(--font-hand)" }} opacity={0.7} transform={`rotate(-1.5 26 ${BASE + 44})`}>
            {label}
          </text>
        )}
        <path d={rule} pathLength={1} strokeWidth={1.6} strokeDasharray="1" strokeDashoffset={1 - drawn} opacity={0.75} />
        {layout.map(({ tok, cx }, i) => {
          const o = shown(cx);
          if (tok.k === "bar" || tok.k === "end") {
            const lines = tok.k === "bar" ? [0] : [-4, 4];
            return (
              <g key={i} opacity={o} strokeWidth={1.8}>
                {lines.map((dx) => <path key={dx} d={`M${cx + dx + 1} ${BASE - 38} L${cx + dx - 1} ${BASE + 16}`} />)}
              </g>
            );
          }
          if (tok.k === "c") {
            return <text key={i} x={cx} y={BASE - 2} opacity={o} fill="currentColor" stroke="none" fontSize={34} textAnchor="middle" style={{ fontFamily: "var(--font-hand)" }}>,</text>;
          }
          return (
            <g key={i} opacity={o} transform={`rotate(${tilt[i]} ${cx} ${BASE})`}>
              <text x={cx} y={BASE - 4} fill="currentColor" stroke="none" fontSize={34} textAnchor="middle" style={{ fontFamily: "var(--font-hand)" }}>{tok.t}</text>
              {tok.oct === 1 && <circle cx={cx} cy={BASE - 44} r={2.8} fill="currentColor" stroke="none" />}
              {tok.oct === -1 && <circle cx={cx} cy={BASE + 22} r={2.8} fill="currentColor" stroke="none" />}
            </g>
          );
        })}
        {SLURS.map(([a, b]) => {
          const x1 = layout[a].cx - 14;
          const x2 = layout[b].cx + 14;
          const top = BASE - 68;
          return <path key={a} d={`M${x1} ${top + 10} Q${(x1 + x2) / 2} ${top - 8} ${x2} ${top + 8}`} strokeWidth={1.6} opacity={shown(layout[b].cx) * 0.85} />;
        })}
      </svg>
    </div>
  );
}
