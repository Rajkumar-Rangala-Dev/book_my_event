"use client";

import { BookingList } from "@/components/booking/BookingList";
import { RequireAuth } from "@/components/RequireAuth";
import { PageHeader } from "@/components/ui";

export default function BookingsPage() {
  return (
    <RequireAuth role="customer">
      <div className="container-x py-10 md:py-14">
        <PageHeader eyebrow="My account" title="Bookings">Track status, pay balances and manage your events.</PageHeader>
        <BookingList as="customer" />
      </div>
    </RequireAuth>
  );
}
