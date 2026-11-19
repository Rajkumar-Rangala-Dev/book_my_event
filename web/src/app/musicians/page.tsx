import type { Metadata } from "next";
import { Suspense } from "react";
import { ArtistSearch } from "@/app/artists/ArtistSearch";
import { Loading } from "@/components/ui";

export const metadata: Metadata = {
  title: "Musicians",
  description: "Book verified keyboard players, octapad and drummers, guitarists, violinists and more for Christian events.",
};

export default function MusiciansPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ArtistSearch section="musicians" />
    </Suspense>
  );
}
