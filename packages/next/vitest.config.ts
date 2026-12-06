import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { createRequire } from "node:module";
import { dirname, resolve } from "path";

// `@comvi/react` from its source, so the tests and the Next provider share one module (one
// React context). `@comvi/core` resolves to its built entries for both.
const REACT_SRC = resolve(
  dirname(createRequire(import.meta.url).resolve("@comvi/react")),
  "../src/index.ts",
);
// `src/server.ts` imports `server-only`, whose default export condition THROWS (only
// `react-server` resolves it to an empty module). Vitest is not a react-server graph, so the
// tests take the empty half; `tests/dist/server-only-guard.dist.test.ts` proves the import
// ships in the built entry.
const SERVER_ONLY = resolve(
  dirname(createRequire(import.meta.url).resolve("server-only")),
  "empty.js",
);

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: "@", replacement: resolve(__dirname, "./src") },
      { find: /^server-only$/, replacement: SERVER_ONLY },
      // What `withComvi()` generates in an app: the tests' own routing module.
      {
        find: /^@comvi\/next\/routing-data$/,
        replacement: resolve(__dirname, "./tests/helpers/routing-data.ts"),
      },
      // The map seam: the full core (`withComvi()` swaps it only in an app's browser build).
      {
        find: /^@comvi\/next\/routing-core$/,
        replacement: resolve(__dirname, "./src/routing/core.ts"),
      },
      { find: /^@comvi\/react$/, replacement: REACT_SRC },
      // Its internal entry and `/format` from source too: one binding module, one context.
      {
        find: /^@comvi\/react\/(internal|format)$/,
        replacement: resolve(REACT_SRC, "../$1.ts"),
      },
    ],
  },
  test: {
    // Its own transform cache: one shared by the parallel suites raced (ENOTEMPTY).
    fsModuleCachePath: fileURLToPath(new URL("./node_modules/.vitest-cache", import.meta.url)),
    environment: "happy-dom",
    globals: true,
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    // `unit` runs the source with `__DEV__` true, `prod` with `__DEV__` false (the production
    // arms: what an app's build ships).
    projects: [
      {
        extends: true,
        define: { __DEV__: JSON.stringify(true) },
        test: {
          name: "unit",
          include: ["tests/**/*.test.{ts,tsx}"],
          exclude: ["tests/prod/**"],
        },
      },
      {
        extends: true,
        define: { __DEV__: JSON.stringify(false) },
        test: { name: "prod", include: ["tests/prod/**/*.test.{ts,tsx}"] },
      },
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: ["src/**/*.ts", "src/**/*.tsx"],
      exclude: [
        "src/server.ts",
        "src/client.ts",
        "src/middleware.ts",
        "src/proxy.ts",
        "src/routing.ts",
        "src/navigation.ts",
        "src/**/types.ts",
      ],
    },
  },
});
