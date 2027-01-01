import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { resolve } from "path";

export default defineConfig({
  test: {
    // Its own transform cache: one shared by the parallel suites raced (ENOTEMPTY).
    fsModuleCachePath: fileURLToPath(new URL("./node_modules/.vitest-cache", import.meta.url)),
    globals: true,
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Build-artifact tests drive the built bin in a subprocess; under Stryker
    // the mutated src is never rebuilt, so they can kill no mutants.
    // The test over `examples/` finds no such folder from Stryker's copy of the package.
    exclude: process.env.COMVI_MUTATION
      ? ["tests/dist/**", "tests/commands-check-unused-examples.test.ts"]
      : [],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      exclude: ["node_modules/**", "dist/**", "tests/**", "**/*.config.{js,ts}", "**/bin/**"],
    },
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
});
