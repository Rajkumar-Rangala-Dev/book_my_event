"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { use } from "react";
import { BookingDetail } from "@/components/booking/BookingDetail";
import { RequireAuth } from "@/components/RequireAuth";

export default function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <RequireAuth role="customer">
      <div className="container-x py-10 md:py-14">
        <Link href="/bookings" className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-charcoal hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden />All bookings</Link>
        <BookingDetail id={id} as="customer" />
      </div>
    </RequireAuth>
  );
}
