import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import { resolve } from "path";

/**
 * Test seam for Nuxt's build-time flags: Vite does not substitute
 * `import.meta.server` / `import.meta.dev` in serve mode (vitest), so src is
 * rewritten to read a global switch instead. Both globals default to
 * undefined, which preserves the exact behaviour tests always had (both
 * flags falsy); a test flips them with vi.stubGlobal and unstubGlobals
 * restores. Only src files are rewritten — tests and node_modules are not.
 *
 * `import.meta.hot` is rewritten too — NOTE this one is NOT
 * behaviour-preserving: vitest defines a truthy hot context, the global
 * defaults to undefined, so HMR registration now runs only when a test
 * stubs __COMVI_TEST_HOT__ (which is what lets the dispose callback be
 * captured and invoked at all).
 */
const importMetaSeam = {
  name: "comvi-import-meta-seam",
  enforce: "pre" as const,
  transform(code: string, id: string) {
    // The vendored core is left alone: its `import.meta.dev !== false` reads Node's
    // `undefined` (development texts), as in the module at build time.
    if (
      !/\.[mc]?ts$/.test(id) ||
      id.includes("node_modules") ||
      !/\/src\//.test(id) ||
      id.includes("/_vendor/")
    )
      return null;
    if (
      !code.includes("import.meta.server") &&
      !code.includes("import.meta.dev") &&
      !code.includes("import.meta.hot") &&
      !code.includes("import.meta.prerender")
    )
      return null;
    return code
      .replaceAll("import.meta.server", "(globalThis.__COMVI_TEST_SERVER__ === true)")
      .replaceAll("import.meta.dev", "(globalThis.__COMVI_TEST_DEV__ === true)")
      .replaceAll("import.meta.hot", "globalThis.__COMVI_TEST_HOT__")
      .replaceAll("import.meta.prerender", "(globalThis.__COMVI_TEST_PRERENDER__ === true)");
  },
};

export default defineConfig({
  plugins: [vue(), importMetaSeam],
  test: {
    // Its own transform cache: one shared by the parallel suites raced (ENOTEMPTY).
    fsModuleCachePath: fileURLToPath(new URL("./node_modules/.vitest-cache", import.meta.url)),
    globals: true,
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    environment: "happy-dom",
    include: ["tests/**/*.{test,test-d}.ts"],
    setupFiles: ["tests/setup.ts"],
    exclude: ["**/node_modules/**", "**/dist/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: ["src/**/*.ts"],
      exclude: ["src/types.ts", "src/runtime/components/T.ts"],
    },
    define: {
      __DEV__: JSON.stringify(true),
    },
    typecheck: {
      ignoreSourceErrors: true,
      tsconfig: "./tsconfig.typecheck.json",
    },
  },
  resolve: {
    alias: {
      "#app/components/nuxt-link": resolve(__dirname, "./tests/mocks/nuxt-components.ts"),
      "#app": resolve(__dirname, "./tests/mocks/nuxt-app.ts"),
      "#build/comvi.options": resolve(__dirname, "./tests/mocks/comvi-options.ts"),
      "#build/comvi.detection": resolve(__dirname, "./tests/mocks/comvi-detection.ts"),
      "#build/comvi.pathnames-data": resolve(__dirname, "./tests/mocks/comvi-pathnames-data.ts"),
      "#build/comvi.pathnames": resolve(__dirname, "./tests/mocks/comvi-pathnames.ts"),
      "#build/comvi.hosts": resolve(__dirname, "./tests/mocks/comvi-hosts.ts"),
      "#comvi/hosts": resolve(__dirname, "./tests/mocks/comvi-hosts.ts"),
      // The Nitro build's names for the same generated modules, and Nitro's own
      // auto-import entry: what the server utility imports.
      "#comvi/options": resolve(__dirname, "./tests/mocks/comvi-options.ts"),
      "#build/comvi.routing": resolve(__dirname, "./tests/mocks/comvi-routing.ts"),
      "#comvi/routing": resolve(__dirname, "./tests/mocks/comvi-routing.ts"),
      "#comvi/detection": resolve(__dirname, "./tests/mocks/comvi-detection.ts"),
      "#comvi/catalog-routes": resolve(__dirname, "./tests/mocks/comvi-catalog-routes.ts"),
      "#imports": resolve(__dirname, "./tests/mocks/nitro-imports.ts"),
    },
  },
});
