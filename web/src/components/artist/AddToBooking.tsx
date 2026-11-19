"use client";

import { Check, Plus, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CART_LIMIT, cartItemFrom, useCart } from "@/lib/cart";
import type { ArtistDetail } from "@/lib/types";

/**
 * Adds an artist (with a chosen package) to the booking cart.
 * Once added, shows a link to the checkout. Picking another package switches the package.
 */
export function AddToBooking({ artist, packageId, size = "md", className = "", featured = false }: {
  artist: ArtistDetail; packageId?: number; size?: "md" | "sm"; className?: string; featured?: boolean;
}) {
  const { items, add } = useCart();
  const [full, setFull] = useState(false);
  const inCart = items.find((i) => i.slug === artist.slug);
  const samePackage = inCart && (packageId === undefined || inCart.package_id === packageId);
  const sm = size === "sm" ? "btn-sm" : "";

  if (samePackage) {
    return (
      <Link href="/checkout" className={`btn-secondary ${sm} ${className}`}>
        <Check className="h-4 w-4" aria-hidden />{size === "sm" ? "Added" : "Added · View booking"}
      </Link>
    );
  }
  return (
    <span className={`inline-flex flex-col ${className.includes("w-full") ? "w-full" : ""}`}>
      <button
        type="button"
        className={`${featured ? "btn-featured" : "btn-primary"} ${sm} ${className}`}
        onClick={() => {
          const item = cartItemFrom(artist, packageId);
          if (item && !add(item)) setFull(true);
        }}
      >
        {inCart ? <ShoppingBag className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
        {inCart ? "Switch to this package" : size === "sm" ? "Add" : "Add to booking"}
      </button>
      {full && <span role="alert" className="mt-1 text-xs text-danger">Your booking already has {CART_LIMIT} artists.</span>}
    </span>
  );
}
