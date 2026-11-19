"use client";

import { useEffect, useState } from "react";
import { api } from "./api";
import type { Meta } from "./types";

let cache: Meta | null = null;
let inflight: Promise<Meta> | null = null;

export function loadMeta(): Promise<Meta> {
  if (cache) return Promise.resolve(cache);
  inflight ??= api<Meta>("/meta", { auth: false }).then((m) => {
    cache = m;
    return m;
  }).finally(() => {
    inflight = null;
  });
  return inflight;
}

export function useMeta() {
  const [meta, setMeta] = useState<Meta | null>(cache);
  useEffect(() => {
    if (!cache) loadMeta().then(setMeta).catch(() => setMeta(null));
  }, []);
  return meta;
}

export function labelOf(list: { value: string; label: string }[] | undefined, value: string) {
  return list?.find((c) => c.value === value)?.label ?? value.replaceAll("_", " ");
}
