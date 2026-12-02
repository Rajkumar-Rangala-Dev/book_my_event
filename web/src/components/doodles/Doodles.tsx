/**
 * Hand-drawn doodle set: Indian and church instruments, Indian Christian and Kalamkari motifs, and
 * margin scribbles.
 *
 * Instruments and motifs are pen drawings generated for this project and traced to SVG
 * (`/public/doodles/<name>.svg`). They are painted through a CSS mask, so they take the text colour
 * (`currentColor`) like an icon: ink on paper, cream on dark sections, red for accents.
 * Each drawing ships in two weights:
 * - `name.svg`, the fine original, for sketches larger than about 160px;
 * - `name-bold.svg`, with thickened lines, for small icons (pass `bold`).
 *
 * `boil` adds the stop-motion "line boil" from <InkFilters />: the lines re-wobble a few times a
 * second. Keep it to one doodle per screen. Reduced-motion visitors get a still line.
 *
 * All doodles are decorative: `aria-hidden`, never the only carrier of meaning.
 * To replace a drawing, overwrite both SVG files in /public/doodles and update its aspect below.
 */
type DoodleProps = { className?: string; boil?: boolean; bold?: boolean; style?: React.CSSProperties };

/** Width / height of each drawing, so a doodle sized by one dimension keeps its proportions. */
const ASPECT = {
  veena: 1.427, harmonium: 1.075, tabla: 1.225, mic: 0.681, hymnal: 1.446, choir: 1.108, tambourine: 1.029,
  keyboard: 1.344, guitar: 0.423, dholak: 1.692, flute: 1.37, lotuscross: 0.583, paisley: 1.388, diya: 0.867,
} as const;
type DoodleName = keyof typeof ASPECT;

function Drawing({ name, className = "", boil = false, bold = false, style }: DoodleProps & { name: DoodleName }) {
  const url = `url(/doodles/${name}${bold ? "-bold" : ""}.svg)`;
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 bg-current ${boil ? "boil" : ""} ${className}`}
      style={{
        aspectRatio: ASPECT[name],
        WebkitMaskImage: url, maskImage: url,
        WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat",
        WebkitMaskPosition: "center", maskPosition: "center",
        WebkitMaskSize: "contain", maskSize: "contain",
        filter: boil ? "url(#ink-boil)" : undefined,
        ...style,
      }}
    />
  );
}

/* ---------- Instruments ---------- */

/** Vintage microphone on a stand. Singers. */
export const MicDoodle = (p: DoodleProps) => <Drawing name="mic" {...p} />;
/** Open hymn book with notes rising off the page. Worship leaders. */
export const HymnalDoodle = (p: DoodleProps) => <Drawing name="hymnal" {...p} />;
/** Three singers, mouths open. Choirs. */
export const ChoirDoodle = (p: DoodleProps) => <Drawing name="choir" {...p} />;
/** Tambourine with jingles. Worship bands. */
export const TambourineDoodle = (p: DoodleProps) => <Drawing name="tambourine" {...p} />;
/** Keyboard on an X stand. Keyboard players. */
export const KeyboardDoodle = (p: DoodleProps) => <Drawing name="keyboard" {...p} />;
/** Acoustic guitar. Guitarists. */
export const GuitarDoodle = (p: DoodleProps) => <Drawing name="guitar" {...p} />;
/** Dholak: barrel drum with rope lacing. Drummers. */
export const DrumDoodle = (p: DoodleProps) => <Drawing name="dholak" {...p} />;
/** Tabla pair, bayan and dayan. Instrumentalists. */
export const TablaDoodle = (p: DoodleProps) => <Drawing name="tabla" {...p} />;
/** Hand harmonium. */
export const HarmoniumDoodle = (p: DoodleProps) => <Drawing name="harmonium" {...p} />;
/** Saraswati veena with its yali tip. */
export const VeenaDoodle = (p: DoodleProps) => <Drawing name="veena" {...p} />;
/** Bansuri bamboo flute. */
export const FluteDoodle = (p: DoodleProps) => <Drawing name="flute" {...p} />;

/* ---------- Church and Kalamkari motifs ---------- */

/** St Thomas cross (Mar Thoma Sleeva) on a lotus, the Indian Christian emblem. */
export const LotusCrossDoodle = (p: DoodleProps) => <Drawing name="lotuscross" {...p} />;
/** Kalamkari buta (mango motif). */
export const PaisleyDoodle = (p: DoodleProps) => <Drawing name="paisley" {...p} />;
/** Diya: clay oil lamp with a flame. */
export const DiyaDoodle = (p: DoodleProps) => <Drawing name="diya" {...p} />;

/* ---------- Margin scribbles ---------- */

/** Loose double underline, stretches to fit (place under a word). */
export function ScribbleUnderline({ className = "", boil }: { className?: string; boil?: boolean }) {
  return (
    <svg viewBox="0 0 200 20" preserveAspectRatio="none" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden focusable="false" className={`${boil ? "boil" : ""} ${className}`} style={{ filter: boil ? "url(#ink-boil)" : "url(#ink-rough)", overflow: "visible" }}>
      <path d="M3 11.6C48 4.6 120 3.4 197 8.4" strokeWidth={3.2} />
      <path d="M18 16.6c42-4.4 98-5.2 164-2" strokeWidth={2} opacity=".85" />
    </svg>
  );
}

/** Curved arrow pointing down-left, for margin notes. */
export function ArrowDoodle({ className = "", flip = false }: { className?: string; flip?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false" className={className} style={{ filter: "url(#ink-rough)", overflow: "visible", transform: flip ? "scaleX(-1)" : undefined }}>
      <path d="M58 6c-6 18-20 32-44 40" />
      <path d="M22.6 37.4 13.4 46.2l11.6 3.6" />
    </svg>
  );
}

/** Small hand-drawn tick, for trust lists. */
export function TickDoodle({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false" className={className} style={{ filter: "url(#ink-rough)", overflow: "visible" }}>
      <path d="M3.6 13.2c2 1.4 3.8 3.4 5.4 6.2 3-7 6.8-11.8 11.6-15.4" />
    </svg>
  );
}

/** Handwritten quotation marks. */
export function QuoteDoodle({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 36" fill="currentColor" aria-hidden focusable="false" className={className} style={{ filter: "url(#ink-rough)" }}>
      <path d="M18.6 4.2C9.4 7.4 4 14.4 4.2 22.6c.2 5.4 3.4 9 7.8 9 4.2 0 7-3 7-6.8 0-3.6-2.6-6.2-6-6.4.8-4.4 3.6-8 7.6-10.6zM42.4 4.2c-9.2 3.2-14.6 10.2-14.4 18.4.2 5.4 3.4 9 7.8 9 4.2 0 7-3 7-6.8 0-3.6-2.6-6.2-6-6.4.8-4.4 3.6-8 7.6-10.6z" />
    </svg>
  );
}

/** Category key → doodle, so the catalog and pages share one mapping. */
export const CATEGORY_DOODLES = {
  singers: MicDoodle,
  worship: HymnalDoodle,
  choirs: ChoirDoodle,
  bands: TambourineDoodle,
  keys: KeyboardDoodle,
  guitar: GuitarDoodle,
  drums: DrumDoodle,
  instruments: TablaDoodle,
} as const;
