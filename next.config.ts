import type { NextConfig } from "next";

// The name of this build. The page carries it, /version.json publishes it, and
// an open copy of the app compares the two when it comes to the front
// (src/components/keep-current.tsx). Vercel gives every deployment its own id.
const build =
  process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || process.env.BUILD_ID || `local-${Date.now()}`;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  // Organizer pages that moved. Filters in the address come along.
  redirects: async () =>
    [
      ["/admin/talks", "/admin"],
      ["/admin/availability", "/admin/speakers"],
      ["/admin/slots", "/admin/masjids"],
      ["/admin/confirmations", "/admin/masjids"],
      ["/admin/organizers", "/admin/people"],
      // The masjids' old private links: their people sign in now.
      ["/reply/:old", "/my-masjid"],
    ].map(([source, destination]) => ({ source, destination, permanent: false })),
  env: { NEXT_PUBLIC_BUILD: build },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
