import type { NextConfig } from "next";

const apiOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").origin;
  } catch {
    return "http://localhost:8000";
  }
})();

const securityHeaders = [
  // Browsers ignore HSTS over plain http, so this is harmless on localhost.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=(self)" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // Payment SDKs: Razorpay Checkout and Cashfree cashfree.js (the server picks the provider per payment).
      `script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://sdk.cashfree.com${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
      // Leaflet's CSS is bundled from node_modules, and video previews are YouTube iframes, so no other CDNs are needed.
      "style-src 'self' 'unsafe-inline'",
      `img-src 'self' data: blob: ${apiOrigin} https://*.tile.openstreetmap.org`,
      "font-src 'self' data:",
      `connect-src 'self' ${apiOrigin} https://lumberjack.razorpay.com https://api.razorpay.com https://sdk.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com`,
      "frame-src https://api.razorpay.com https://checkout.razorpay.com https://sdk.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com https://www.youtube-nocookie.com",
      `media-src 'self' ${apiOrigin}`,
      "base-uri 'self'",
      // Cashfree's modal opens its checkout by posting a form to the Cashfree host.
      "form-action 'self' https://sandbox.cashfree.com https://api.cashfree.com",
      "frame-ancestors 'none'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
