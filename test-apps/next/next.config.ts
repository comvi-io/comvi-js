import path from "path";
import { withComvi } from "@comvi/next/plugin";

export default withComvi()({
  outputFileTracingRoot: path.resolve(__dirname, "../../"),
  // The App Router default, written out: `next dev` renders twice and runs effects twice.
  reactStrictMode: true,
});
