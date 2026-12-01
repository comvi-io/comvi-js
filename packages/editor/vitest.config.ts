import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { resolve } from "path";
import pkg from "./package.json";

export default defineConfig({
  // Svelte compiles the fixtures of tests/bindings (the real bindings' rich output).
  plugins: [vue(), svelte()],
  define: {
    __VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    // Solid and Svelte resolve their client builds only under `browser` (happy-dom is one).
    conditions: ["browser", "development"],
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
  test: {
    // Its own transform cache: one shared by the parallel suites raced (ENOTEMPTY).
    fsModuleCachePath: fileURLToPath(new URL("./node_modules/.vitest-cache", import.meta.url)),
    // Run through Vite, not Node, so Solid resolves its reactive browser build.
    server: { deps: { inline: [/solid-js/, /@comvi\/solid/] } },
    globals: true,
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    environment: "happy-dom",
    setupFiles: ["./tests/setup.ts"],
    include: ["**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    // `dist/**` is the build output; `tests/dist/**` are the suites that read it.
    exclude: ["**/node_modules/**", "dist/**", "**/e2e/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html", "lcov"],
      include: ["src/**/*.ts"],
      exclude: [
        "src/**/*.d.ts",
        "src/types/**",
        "src/types.ts",
        "src/vite-env.d.ts",
        "src/App.vue",
        "src/components/**/*.vue", // Vue components will be tested via E2E
        "src/components/**/index.ts", // UI library barrels
        "src/collector/index.ts",
        "src/config/index.ts",
        "src/utils/index.ts",
        "src/entry-development.ts", // Build-condition shim; behavior is covered through package contracts
        "src/entry-production.ts", // Build-condition shim; behavior is covered through package contracts
      ],
      thresholds: {
        lines: 85,
        functions: 85,
        branches: 65,
        statements: 85,
      },
    },
    pool: "forks",
    reporters: ["verbose"],
    outputFile: {
      json: "./coverage/test-results.json",
    },
  },
});
