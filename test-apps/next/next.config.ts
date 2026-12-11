import path from "path";
import { withComvi } from "@comvi/next/plugin";

/**
 * Lot D1: the variant builds read `tsconfig.d1.json`, whose `paths` swap two modules
 * (`@/i18n/routing`, `@/i18n/middleware-variant`), so the main build's sources never import
 * `domains` or `alternateLinks`.
 */
const VARIANT = { typescript: { tsconfigPath: "tsconfig.d1.json" } };

/** The variant builds' routing (`tsconfig.d1.json` swaps `@/i18n/routing` for it). */
const VARIANT_ROUTING =
  process.env.NEXT_PUBLIC_COMVI_E2E_D1 === "1" ||
  process.env.NEXT_PUBLIC_COMVI_E2E_D1P === "1" ||
  process.env.NEXT_PUBLIC_COMVI_E2E_D1M === "1";

// `routing`: the file the browser's routing is generated from (`@comvi/next/navigation`).
export default withComvi({
  routing: VARIANT_ROUTING ? "./src/i18n/routing-d1.ts" : "./src/i18n/routing.ts",
})({
  outputFileTracingRoot: path.resolve(__dirname, "../../"),
  // The App Router default, written out: `next dev` renders twice and runs effects twice.
  reactStrictMode: true,
  // Lot D2: the variant build of the smoke run (routing `trailingSlash: true` too), in its own
  // directory so that it sits beside the main build.
  // Lot D2 fix round build fixtures (run.mjs): Next's trailing slash with the routing's unset
  // must fail (N3); `skipTrailingSlashRedirect` beside the routing's `true` must build (N2).
  ...(process.env.COMVI_E2E_SLASH_NEXT_ONLY === "1" && { trailingSlash: true }),
  ...(process.env.COMVI_E2E_SLASH_MANUAL === "1" && { skipTrailingSlashRedirect: true }),
  ...(process.env.COMVI_E2E_D2 === "1" && {
    trailingSlash: true,
    basePath: "/base",
    distDir: ".next-d2",
  }),
  // Lot D1: the domains variant (`.next-d1`: two hosts, a custom prefix, the `Link` header) and
  // the `prefix-and-default` variant (`.next-d1p`).
  ...(process.env.NEXT_PUBLIC_COMVI_E2E_D1 === "1" && { distDir: ".next-d1", ...VARIANT }),
  ...(process.env.NEXT_PUBLIC_COMVI_E2E_D1P === "1" && { distDir: ".next-d1p", ...VARIANT }),
  ...(process.env.NEXT_PUBLIC_COMVI_E2E_D1M === "1" && { distDir: ".next-d1m", ...VARIANT }),
});
