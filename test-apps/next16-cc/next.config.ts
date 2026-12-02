import path from "path";
import type { NextConfig } from "next";

// What create-next-app@16 writes: Cache Components on.
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingRoot: path.resolve(__dirname, "../../"),
};

export default nextConfig;
