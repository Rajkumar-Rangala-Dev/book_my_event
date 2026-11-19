import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { AddAndCheckout } from "./AddAndCheckout";

export const metadata: Metadata = { title: "Book", robots: { index: false } };

/** Kept for existing links (e.g. calendar dates): adds the artist to the booking, then opens checkout. */
export default async function BookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <Suspense fallback={<Loading />}>
      <AddAndCheckout slug={slug} />
    </Suspense>
  );
}
