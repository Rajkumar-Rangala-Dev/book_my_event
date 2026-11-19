"use client";

import dynamic from "next/dynamic";

/** Leaflet touches `window`, so it is only loaded in the browser. */
export const MapPicker = dynamic(() => import("./MapPicker"), {
  ssr: false,
  loading: () => <div className="flex h-[280px] items-center justify-center rounded-[14px] border border-line bg-paper text-sm text-muted">Loading map…</div>,
});
