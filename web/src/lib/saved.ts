"use client";

/*
 * Saved (shortlisted) artists, stored on this device. The API has no favourites endpoint yet
 * (PRD C16, P2), so this keeps the feature honest: it is local, and the UI says so.
 */

import { useCallback, useSyncExternalStore } from "react";
import type { ArtistCard } from "./types";

const KEY = "bme.saved";
const EVENT = "bme:saved";
export type SavedArtist = Pick<ArtistCard, "slug" | "stage_name" | "category_label" | "photo" | "base_city" | "district" | "starting_price" | "is_featured">;

let cacheRaw: string | null = null;
let cacheVal: SavedArtist[] = [];
const EMPTY: SavedArtist[] = [];

function read(): SavedArtist[] {
  const raw = window.localStorage.getItem(KEY);
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    try {
      cacheVal = raw ? (JSON.parse(raw) as SavedArtist[]) : [];
    } catch {
      cacheVal = [];
    }
  }
  return cacheVal;
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useSaved() {
  const saved = useSyncExternalStore(subscribe, read, () => EMPTY);
  const toggle = useCallback((a: SavedArtist) => {
    const list = read();
    const next = list.some((x) => x.slug === a.slug) ? list.filter((x) => x.slug !== a.slug) : [{ ...a }, ...list].slice(0, 50);
    window.localStorage.setItem(KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(EVENT));
  }, []);
  const isSaved = useCallback((slug: string) => saved.some((x) => x.slug === slug), [saved]);
  return { saved, toggle, isSaved };
}
