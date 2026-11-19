import { Check } from "lucide-react";

/** Numbered progress for multi-step flows. */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2 md:gap-3" aria-label="Booking progress">
      {steps.map((s, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={s} className="flex flex-1 items-center gap-2 md:gap-3 last:flex-none" aria-current={active ? "step" : undefined}>
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold transition-colors duration-300 ${done || active ? "border-ink bg-ink text-white" : "border-line bg-white text-muted"}`}>
              {done ? <Check className="h-4 w-4" aria-hidden /> : i + 1}
            </span>
            <span className={`hidden text-sm font-medium sm:inline ${active ? "text-ink" : done ? "text-charcoal" : "text-muted"}`}>{s}</span>
            {i < steps.length - 1 && <span aria-hidden className={`h-px flex-1 ${done ? "bg-ink" : "bg-line"}`} />}
          </li>
        );
      })}
    </ol>
  );
}
