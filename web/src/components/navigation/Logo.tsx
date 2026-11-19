import Link from "next/link";

/** Wordmark with a monochrome note mark. `tone` adapts it for dark surfaces. */
export function Logo({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const fg = tone === "dark" ? "text-ink" : "text-white";
  return (
    <Link href="/" className={`group inline-flex items-center gap-2.5 ${fg}`} aria-label="Book My Event home">
      <span className={`flex h-9 w-9 items-center justify-center rounded-full ${tone === "dark" ? "bg-ink text-white" : "bg-white text-ink"}`}>
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] transition-transform duration-300 group-hover:-rotate-12" aria-hidden fill="currentColor">
          <ellipse cx="8.5" cy="18.5" rx="4.6" ry="3.4" transform="rotate(-22 8.5 18.5)" />
          <rect x="12" y="2.5" width="1.5" height="16" rx="0.7" />
          <path d="M13.2 2.6c1.6 2.6 5.8 3.6 5.2 8.6-.6-2.4-2.6-3.7-5.2-4.2z" />
        </svg>
      </span>
      <span className="whitespace-nowrap font-display text-[17px] font-bold tracking-[-0.02em]">Book My Event</span>
    </Link>
  );
}
