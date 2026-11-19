"use client";

import { BookingList } from "@/components/booking/BookingList";
import { PageHeader } from "@/components/ui";

export default function ArtistBookings() {
  return (
    <>
      <PageHeader eyebrow="Your gigs" title="Bookings">Answer new requests within 24 hours. Requests you do not answer expire and lower your reliability score.</PageHeader>
      <BookingList as="artist" />
    </>
  );
}
