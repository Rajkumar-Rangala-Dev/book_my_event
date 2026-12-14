import type { MetadataRoute } from "next";
import { SERVER_API_URL } from "@/lib/api";
import { SITE_URL } from "@/lib/site";
import type { ArtistCard, Paged } from "@/lib/types";

// Rebuilt at most once an hour, so new artists show up without a deploy.
export const revalidate = 3600;

const STATIC_PAGES: { path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" }[] = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/singers", priority: 0.9, changeFrequency: "daily" },
  { path: "/musicians", priority: 0.8, changeFrequency: "daily" },
  { path: "/artists", priority: 0.8, changeFrequency: "daily" },
  { path: "/how-it-works", priority: 0.6, changeFrequency: "monthly" },
  { path: "/become-an-artist", priority: 0.6, changeFrequency: "monthly" },
  { path: "/event-request", priority: 0.4, changeFrequency: "monthly" },
  { path: "/about", priority: 0.4, changeFrequency: "monthly" },
  { path: "/support", priority: 0.4, changeFrequency: "monthly" },
  { path: "/policies", priority: 0.3, changeFrequency: "monthly" },
];

/** Every listed artist, following the API's pagination. Returns what it has if a page fails. */
async function listedArtists(): Promise<string[]> {
  const slugs: string[] = [];
  let url: string | null = `${SERVER_API_URL}/artists/`;
  for (let page = 0; url && page < 50; page++) {
    try {
      const res: Response = await fetch(url, { next: { revalidate } });
      if (!res.ok) break;
      const data = (await res.json()) as Paged<ArtistCard>;
      slugs.push(...data.results.map((a) => a.slug));
      url = data.next;
    } catch {
      break;
    }
  }
  return [...new Set(slugs)];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const slugs = await listedArtists();
  return [
    ...STATIC_PAGES.map((p) => ({ url: `${SITE_URL}${p.path === "/" ? "" : p.path}`, changeFrequency: p.changeFrequency, priority: p.priority })),
    ...slugs.map((slug) => ({ url: `${SITE_URL}/artists/${encodeURIComponent(slug)}`, changeFrequency: "weekly" as const, priority: 0.7 })),
  ];
}
