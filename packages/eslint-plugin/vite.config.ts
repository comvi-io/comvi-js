import { defineConfig } from "vite";
import dts from "vite-plugin-dts";
import { resolve } from "path";
import { createPluginBuildOptions } from "@comvi/vite-config";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  define: { __VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    dts({
      insertTypesEntry: true,
      // Bundles the declarations into one `dist/index.d.ts`: `@comvi/typegen`
      // is workspace-private, so the published `.d.ts` may not name it.
      bundleTypes: {
        // api-extractor treats every dependency as external unless it is
        // listed here: without `bundledPackages` the rolled-up `.d.ts` still
        // IMPORTS what it re-exports from the private package. Listing it
        // inlines those declarations.
        bundledPackages: ["@comvi/typegen"],
      },
    }),
  ],
  build: createPluginBuildOptions({
    entry: resolve(__dirname, "src/index.ts"),
    name: "ComviEslintPlugin",
    // `@comvi/typegen` is deliberately absent: workspace-private, so the
    // generator is inlined into this bundle.
    external: ["node:crypto", "node:fs", "node:fs/promises", "node:os", "node:path"],
  }),
});
