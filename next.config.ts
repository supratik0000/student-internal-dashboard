import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A test build can go to its own folder (NEXT_DIST_DIR=.next-test) while the app runs from .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  // Loaded by Node.js instead of bundled. Its zip reader (unzipper) has optional Amazon S3
  // code that bundling would try to find; the app never calls it.
  serverExternalPackages: ["exceljs"],
  experimental: {
    serverActions: { bodySizeLimit: "11mb" },
    proxyClientMaxBodySize: "11mb",
  },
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
