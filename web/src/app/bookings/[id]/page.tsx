"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect } from "react";
import { BookingDetail } from "@/components/booking/BookingDetail";
import { RequireAuth } from "@/components/RequireAuth";
import { Loading } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  const router = useRouter();
  const isArtist = user?.role === "artist";

  // Links in notifications and SMS point here; artists see the same booking in their studio.
  useEffect(() => {
    if (isArtist) router.replace(`/artist/bookings/${encodeURIComponent(id)}`);
  }, [isArtist, id, router]);

  if (isArtist) return <Loading label="Opening the booking in your studio" />;

  return (
    <RequireAuth role="customer">
      <div className="container-x py-10 md:py-14">
        <Link href="/bookings" className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-charcoal hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden />All bookings</Link>
        <BookingDetail id={id} as="customer" />
      </div>
    </RequireAuth>
  );
}
