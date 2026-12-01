import path from "path";
import { withComvi } from "@comvi/next/plugin";

export default withComvi()({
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
});
