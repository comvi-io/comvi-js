import path from "path";
import type { NextConfig } from "next";
import { withComvi } from "@comvi/next/plugin";

// What create-next-app@16 writes: Cache Components on.
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingRoot: path.resolve(__dirname, "../../"),
  // comvi-e2e (the `next16-cc-cdn` stand): the CDN build beside the main one
  ...(process.env.COMVI_E2E_CDN ? { distDir: ".next-cdn" } : {}),
};

// withComvi(): the routed provider (`@comvi/next/navigation`) reads the routing it generates.
export default withComvi()(nextConfig);
