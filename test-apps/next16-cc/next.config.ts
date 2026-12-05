import path from "path";
import type { NextConfig } from "next";

// What create-next-app@16 writes: Cache Components on.
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingRoot: path.resolve(__dirname, "../../"),
  // comvi-e2e (the `next16-cc-cdn` stand): the CDN build beside the main one
  ...(process.env.COMVI_E2E_CDN ? { distDir: ".next-cdn" } : {}),
};

export default nextConfig;
