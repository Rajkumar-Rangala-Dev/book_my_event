/**
 * Shared SVG filters that make clean vector lines look drawn with a dip pen.
 *
 * - `#ink-rough`: a fixed, slight wobble. Used by `.sketch` borders, stamps and doodles.
 * - `#ink-boil`: the same wobble re-seeded every ~130ms ("line boil" from hand-drawn animation).
 *   Use it sparingly, on small doodles only. Reduced-motion users get `#ink-rough` (see `.boil` in globals.css).
 *
 * Rendered once in the root layout; the SVG itself takes no space.
 */
export function InkFilters() {
  return (
    <svg aria-hidden width="0" height="0" className="pointer-events-none absolute h-0 w-0 overflow-hidden">
      <defs>
        <filter id="ink-rough" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="ink-boil" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="1" result="n">
            <animate attributeName="seed" values="1;4;7" dur="0.4s" calcMode="discrete" repeatCount="indefinite" />
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="3" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}
