import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Private, per-user pages. They need a login anyway; this keeps crawlers off them.
      disallow: ["/account", "/bookings", "/orders", "/checkout", "/artist/", "/notifications", "/saved", "/login", "/book/"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
