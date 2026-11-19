import type { Metadata } from "next";
import { Suspense } from "react";
import { ArtistSearch } from "@/app/artists/ArtistSearch";
import { Loading } from "@/components/ui";

export const metadata: Metadata = {
  title: "Singers",
  description: "Book verified Christian singers, worship leaders, choirs and worship bands across Andhra Pradesh and Telangana.",
};

export default function SingersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ArtistSearch section="singers" />
    </Suspense>
  );
}
