"use client";

/*
 * Booking cart: the artists a customer wants for one event (typically a singer plus add-on musicians).
 * Stored on the device until checkout. Prices here are package prices only; the real total,
 * including travel and service fee, is calculated by the API at checkout.
 */

import { useCallback, useSyncExternalStore } from "react";
import { isSingerCategory } from "./catalog";
import type { ArtistDetail } from "./types";

export type CartItem = {
  slug: string;
  stage_name: string;
  category: string;
  category_label: string;
  photo: string | null;
  base_city: string;
  package_id: number;
  package_name: string;
  package_price: string;
  duration_minutes: number;
  is_featured?: boolean;
};

const KEY = "bme.cart";
const EVENT = "bme:cart";
export const CART_LIMIT = 8;
const EMPTY: CartItem[] = [];
let cacheRaw: string | null = null;
let cacheVal: CartItem[] = EMPTY;

function read(): CartItem[] {
  const raw = window.localStorage.getItem(KEY);
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    try {
      cacheVal = raw ? (JSON.parse(raw) as CartItem[]) : EMPTY;
    } catch {
      cacheVal = EMPTY;
    }
  }
  return cacheVal;
}

function write(items: CartItem[]) {
  window.localStorage.setItem(KEY, JSON.stringify(items));
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Singers first, then musicians, keeping the order they were added. */
function sorted(items: CartItem[]) {
  return [...items].sort((a, b) => Number(isSingerCategory(b.category)) - Number(isSingerCategory(a.category)));
}

export function useCart() {
  const items = useSyncExternalStore(subscribe, read, () => EMPTY);

  /** Add an artist, or switch their package if already in the cart. Returns false when the cart is full. */
  const add = useCallback((item: CartItem) => {
    const list = read();
    if (list.some((x) => x.slug === item.slug)) {
      write(sorted(list.map((x) => (x.slug === item.slug ? item : x))));
      return true;
    }
    if (list.length >= CART_LIMIT) return false;
    write(sorted([...list, item]));
    return true;
  }, []);
  const remove = useCallback((slug: string) => write(read().filter((x) => x.slug !== slug)), []);
  const clear = useCallback(() => write([]), []);
  const has = useCallback((slug: string) => items.some((x) => x.slug === slug), [items]);
  const subtotal = items.reduce((s, x) => s + Number(x.package_price), 0);

  return { items, add, remove, clear, has, subtotal };
}

/** Add an artist to the cart using their first active package (changeable afterwards). */
export function cartItemFrom(a: ArtistDetail, packageId?: number): CartItem | null {
  const pkg = a.packages.find((p) => p.id === packageId) ?? a.packages[0];
  if (!pkg) return null;
  return {
    slug: a.slug, stage_name: a.stage_name, category: a.category, category_label: a.category_label, photo: a.photo,
    base_city: a.base_city, package_id: pkg.id, package_name: pkg.name, package_price: pkg.price,
    duration_minutes: pkg.duration_minutes, is_featured: a.is_featured,
  };
}
