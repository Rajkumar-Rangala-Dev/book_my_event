"use client";

/*
 * "The Flow of Music": a flowing music staff.
 *
 * Five staff lines follow a gentle, slowly undulating wave. A treble clef anchors the start and
 * notes sit on the lines and spaces, tilting with the curve and travelling along the staff over
 * time and as the visitor scrolls. Ends fade softly. Glyphs come from Noto Music (OFL).
 *
 * Colour is monochrome only: white on dark sections, black on light sections. No gold.
 * Motion pauses when off-screen and is disabled for prefers-reduced-motion (the staff stays, still).
 */

import gsap from "gsap";
import { useEffect, useId, useRef, useSyncExternalStore } from "react";

const RM_QUERY = "(prefers-reduced-motion: reduce)";
function subscribeRM(cb: () => void) {
  const mq = window.matchMedia(RM_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
/** True when the visitor prefers reduced motion. On the server we assume yes, so nothing animates before hydration. */
export function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribeRM, () => window.matchMedia(RM_QUERY).matches, () => true);
}

const W = 1440;
const GAP = 13; // distance between staff lines in viewBox units
const FONT = 4 * GAP; // music fonts are drawn with 1 em = 4 staff spaces
const SAMPLE = 16;

/*
 * A short phrase, repeated along the staff. `step` is the vertical position in half-spaces from the
 * middle line (positive = higher). Glyphs: ♩ quarter, ♪ eighth, ♫ beamed eighths, ♬ beamed sixteenths, ♯ sharp.
 */
const PHRASE: { g: string; step: number; dx: number }[] = [
  { g: "\u2669", step: -3, dx: 0 },
  { g: "\u266C", step: 0, dx: 92 },
  { g: "\u266A", step: -1, dx: 96 },
  { g: "\u266B", step: 2, dx: 88 },
  { g: "\u266F", step: 1, dx: 94 },
  { g: "\u266A", step: 3, dx: 66 },
  { g: "\u2669", step: -2, dx: 92 },
  { g: "\u266B", step: 1, dx: 90 },
];
const PHRASE_LEN = PHRASE.reduce((s, n) => s + n.dx, 0) + 96;

type Wave = { amp: number; wavelength: number; slope: number; speed: number };

function centerY(x: number, t: number, h: number, w: Wave) {
  const k = (2 * Math.PI) / w.wavelength;
  return (
    h / 2 +
    w.slope * (x - W / 2) +
    w.amp * Math.sin(k * x + t * w.speed) +
    w.amp * 0.32 * Math.sin(k * 1.9 * x - t * w.speed * 0.7 + 1.3)
  );
}

function slopeAt(x: number, t: number, h: number, w: Wave) {
  return (centerY(x + 2, t, h, w) - centerY(x - 2, t, h, w)) / 4;
}

function linePath(offset: number, t: number, h: number, w: Wave) {
  let d = "";
  for (let x = -40; x <= W + 40; x += SAMPLE) {
    d += `${x === -40 ? "M" : "L"}${x} ${(centerY(x, t, h, w) + offset).toFixed(1)}`;
  }
  return d;
}

const CLEF_X = 96;
const START_X = 210;

// The loop is a whole number of phrases, so repeated notes never land on top of each other.
const REPS = Math.ceil((W + 120 - START_X) / PHRASE_LEN);
const LOOP = REPS * PHRASE_LEN;
const NOTE_COUNT = REPS * PHRASE.length;

/** Position of note `i` after travelling `travel` units along the staff. Wraps seamlessly. */
function notePos(i: number, travel: number) {
  const idx = i % PHRASE.length;
  const rep = Math.floor(i / PHRASE.length);
  let base = rep * PHRASE_LEN;
  for (let j = 0; j <= idx; j++) base += PHRASE[j].dx;
  const x = START_X + ((((base + travel) % LOOP) + LOOP) % LOOP);
  return { x, note: PHRASE[idx] };
}

/** Fade notes in after the clef and out at the far edge (notes past the edge wait off-stage at zero opacity). */
function noteOpacity(x: number) {
  const inFade = Math.min(1, Math.max(0, (x - START_X) / 90));
  const outFade = Math.min(1, Math.max(0, (W - 20 - x) / 140));
  return Math.min(inFade, outFade);
}

export function StaffRibbon({
  tone = "dark",
  height = 260,
  amp = 26,
  wavelength = 980,
  slope = -0.04,
  speed = 0.55,
  travelSpeed = 22,
  scrollFactor = 0.35,
  opacity = 1,
  className = "",
  label,
}: {
  /** "dark" draws black notation for light sections, "light" draws white notation for dark sections */
  tone?: "dark" | "light";
  height?: number;
  amp?: number;
  wavelength?: number;
  /** Rise across the width; negative rises to the right like a phrase lifting */
  slope?: number;
  /** Wave undulation speed (radians per second) */
  speed?: number;
  /** How far notes travel along the staff per second, in viewBox units */
  travelSpeed?: number;
  /** How far notes travel per pixel scrolled */
  scrollFactor?: number;
  opacity?: number;
  className?: string;
  label?: string;
}) {
  const id = useId().replace(/:/g, "");
  const reduce = usePrefersReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);
  const linesRef = useRef<(SVGPathElement | null)[]>([]);
  const clefRef = useRef<SVGGElement>(null);
  const notesRef = useRef<(SVGGElement | null)[]>([]);
  const wave: Wave = { amp, wavelength, slope, speed };
  const noteCount = NOTE_COUNT;
  const color = tone === "light" ? "#ffffff" : "#090909";

  // Static first frame, rendered on the server too (rounded values keep hydration identical).
  const t0 = 0;
  const staticNotes = Array.from({ length: noteCount }, (_, i) => notePos(i, 0));

  useEffect(() => {
    if (reduce || !svgRef.current) return;
    const svg = svgRef.current;
    const w = { amp, wavelength, slope, speed };
    let visible = false;
    let elapsed = 0;
    let last = 0;

    const render = () => {
      const now = gsap.ticker.time;
      const dt = last ? Math.min(0.05, now - last) : 0;
      last = now;
      if (!visible) return;
      elapsed += dt;
      const t = elapsed;
      for (let l = 0; l < 5; l++) linesRef.current[l]?.setAttribute("d", linePath((l - 2) * GAP, t, height, w));
      const cy = centerY(CLEF_X, t, height, w);
      const ca = (Math.atan(slopeAt(CLEF_X, t, height, w)) * 180) / Math.PI;
      clefRef.current?.setAttribute("transform", `translate(${CLEF_X} ${cy.toFixed(1)}) rotate(${ca.toFixed(2)})`);
      const travel = t * travelSpeed + window.scrollY * scrollFactor;
      notesRef.current.forEach((el, i) => {
        if (!el) return;
        const { x, note } = notePos(i, travel);
        const y = centerY(x, t, height, w) - (note.step * GAP) / 2;
        const a = (Math.atan(slopeAt(x, t, height, w)) * 180) / Math.PI;
        el.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a.toFixed(2)})`);
        el.setAttribute("opacity", noteOpacity(x).toFixed(2));
      });
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      last = 0;
    }, { rootMargin: "120px" });
    io.observe(svg);
    gsap.ticker.add(render);
    return () => {
      io.disconnect();
      gsap.ticker.remove(render);
    };
  }, [reduce, amp, wavelength, slope, speed, height, travelSpeed, scrollFactor]);

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${height}`}
      // Anchor to the left so the clef always shows; narrower screens crop the far end of the staff.
      preserveAspectRatio="xMinYMid slice"
      className={`pointer-events-none block w-full select-none ${className}`}
      style={{ height, opacity }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <linearGradient id={`fade-${id}`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.04" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.9" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id={`mask-${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={height}>
          <rect x="0" y="0" width={W} height={height} fill={`url(#fade-${id})`} />
        </mask>
      </defs>
      <g mask={`url(#mask-${id})`} fill={color} stroke={color}>
        {[0, 1, 2, 3, 4].map((l) => (
          <path
            key={l}
            ref={(el) => { linesRef.current[l] = el; }}
            d={linePath((l - 2) * GAP, t0, height, wave)}
            fill="none"
            strokeWidth={1.1}
            strokeOpacity={0.55}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <g
          ref={clefRef}
          stroke="none"
          transform={`translate(${CLEF_X} ${centerY(CLEF_X, t0, height, wave).toFixed(1)}) rotate(${((Math.atan(slopeAt(CLEF_X, t0, height, wave)) * 180) / Math.PI).toFixed(2)})`}
        >
          {/* Treble clef: its curl wraps the G line, one space below the middle line */}
          <text x={0} y={GAP} fontFamily="'Noto Music'" fontSize={FONT} textAnchor="middle">{"\u{1D11E}"}</text>
        </g>
        {staticNotes.map(({ x, note }, i) => {
          const y = centerY(x, t0, height, wave) - (note.step * GAP) / 2;
          const a = (Math.atan(slopeAt(x, t0, height, wave)) * 180) / Math.PI;
          return (
            <g
              key={i}
              ref={(el) => { notesRef.current[i] = el; }}
              stroke="none"
              opacity={noteOpacity(x).toFixed(2)}
              transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a.toFixed(2)})`}
            >
              <text x={0} y={0} fontFamily="'Noto Music'" fontSize={FONT} textAnchor="middle">{note.g}</text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
