"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Alert, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { cartItemFrom, useCart } from "@/lib/cart";
import type { ArtistDetail } from "@/lib/types";

export function AddAndCheckout({ slug }: { slug: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const { add } = useCart();
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api<ArtistDetail>(`/artists/${slug}/`, { auth: false })
      .then((a) => {
        const item = cartItemFrom(a, params.get("package") ? Number(params.get("package")) : undefined);
        if (!item) throw new Error("no package");
        if (!add(item)) throw new Error("full");
        const carry = new URLSearchParams();
        for (const k of ["date", "time", "event_type", "district"]) {
          const v = params.get(k);
          if (v) carry.set(k, v);
        }
        router.replace(`/checkout${carry.toString() ? `?${carry}` : ""}`);
      })
      .catch((e: Error) => setError(e.message === "full" ? "Your booking already has the maximum number of artists." : "This artist is not available for booking."));
  }, [slug, params, add, router]);

  return error ? <div className="container-x max-w-xl py-24"><Alert tone="error">{error}</Alert></div> : <Loading label="Adding to your booking" />;
}
