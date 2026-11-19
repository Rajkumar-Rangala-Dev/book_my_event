"use client";

import { RotateCcw } from "lucide-react";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="container-x flex max-w-xl flex-col items-start gap-5 py-28">
      <p className="eyebrow">Something went wrong</p>
      <h1 className="h2">The music stopped for a moment.</h1>
      <p className="text-charcoal">An error occurred on our side. Please try again.</p>
      <button type="button" onClick={reset} className="btn-primary"><RotateCcw className="h-4 w-4" aria-hidden />Try again</button>
    </div>
  );
}
