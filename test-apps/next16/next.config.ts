import path from "path";
import { withComvi } from "@comvi/next/plugin";

export default withComvi()({
  outputFileTracingRoot: path.resolve(__dirname, "../../"),
  // The App Router default, written out: `next dev` renders twice and runs effects twice.
  reactStrictMode: true,
  // Lot D2: the variant build of the smoke run (routing `trailingSlash: true` too), in its own
  // directory so that it sits beside the main build.
  ...(process.env.COMVI_E2E_D2 === "1" && {
    trailingSlash: true,
    basePath: "/base",
    distDir: ".next-d2",
  }),
});
