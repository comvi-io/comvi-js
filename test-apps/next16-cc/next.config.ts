import path from "path";
import type { NextConfig } from "next";
import { withComvi } from "@comvi/next/plugin";

// What create-next-app@16 writes: Cache Components on.
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The root 404 in its locale (`app/global-not-found.tsx`): under Cache Components an
  // `app/not-found.tsx` with its own `<html>` and `getI18n()` fails `next build`.
  experimental: { globalNotFound: true },
  outputFileTracingRoot: path.resolve(__dirname, "../../"),
  // comvi-e2e (the `next16-cc-cdn*` stands): the CDN builds beside the main one
  ...(process.env.COMVI_E2E_CDN
    ? { distDir: process.env.COMVI_E2E_CDN_STORE === "1" ? ".next-cdn-store" : ".next-cdn" }
    : {}),
};

// withComvi(): the routed provider (`@comvi/next/navigation`) reads the routing it generates.
export default withComvi()(nextConfig);
