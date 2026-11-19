import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { ArtistSearch } from "./ArtistSearch";

export const metadata: Metadata = {
  title: "Explore verified Christian singers and musicians",
  description: "Search verified worship leaders, choirs, bands and musicians across every district of Andhra Pradesh and Telangana.",
};

export default function ArtistsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ArtistSearch />
    </Suspense>
  );
}
