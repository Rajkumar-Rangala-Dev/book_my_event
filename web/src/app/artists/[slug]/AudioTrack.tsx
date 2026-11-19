"use client";

import { Pause, Play } from "lucide-react";
import { useRef, useState } from "react";

function bars(seed: string, n: number) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return Array.from({ length: n }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0;
    const env = Math.sin((i / (n - 1)) * Math.PI) * 0.6 + 0.4;
    return Math.round(Math.max(0.12, env * (0.3 + ((h >>> 8) % 100) / 140)) * 1000) / 1000;
  });
}

/** Music sample with a waveform progress bar. */
export function AudioTrack({ src, title }: { src: string; title: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const heights = bars(src, 64);

  return (
    <div className="card flex items-center gap-4 p-4">
      <button
        type="button"
        onClick={() => { const a = ref.current; if (!a) return; if (a.paused) void a.play(); else a.pause(); }}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink text-white transition hover:bg-charcoal"
        aria-label={playing ? `Pause ${title}` : `Play ${title}`}
      >
        {playing ? <Pause className="h-4 w-4" fill="currentColor" /> : <Play className="ml-0.5 h-4 w-4" fill="currentColor" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{title}</p>
        <button
          type="button"
          className="mt-2 flex h-8 w-full items-center gap-[2px]"
          aria-label="Seek in recording"
          onClick={(e) => {
            const a = ref.current;
            if (!a || !a.duration) return;
            const r = e.currentTarget.getBoundingClientRect();
            a.currentTime = ((e.clientX - r.left) / r.width) * a.duration;
          }}
        >
          {heights.map((v, i) => (
            <span key={i} className={`flex-1 rounded-full transition-colors ${i / heights.length < progress ? "bg-ink" : "bg-line"}`} style={{ height: `${v * 100}%` }} />
          ))}
        </button>
      </div>
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setProgress(0); }}
        onTimeUpdate={(e) => { const a = e.currentTarget; setProgress(a.duration ? a.currentTime / a.duration : 0); }}
      />
    </div>
  );
}
