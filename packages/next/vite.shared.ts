/**
 * Shared pieces of the @comvi/next build (prod / dev), mirroring
 * `packages/core/vite.shared.ts` and the three binding wrappers.
 *
 * TWO artifact families ship from one source tree. With
 * `preserveModules: true` that means one file per source module, twice:
 * - `dist/<module>.js`     — `__DEV__: false`, what `default` resolves to;
 * - `dist/<module>.dev.js` — `__DEV__: true`, what a bundler picks under the
 *   `"development"` export condition (`vite.config.dev.ts`). Every runtime
 *   entry in the exports map names both.
 *
 * WHY: `vite build` pins `NODE_ENV=production`, so a package with a single
 * artifact family bakes `__DEV__: false` into the only files consumers can
 * resolve — the readable `E_USE_INSTANCE_IDENTITY` message in
 * `src/createNextI18n.ts` was then dead code in the published package, no
 * matter what mode the consuming app built in.
 *
 * `@comvi/next` deliberately does not use `createLibraryBuildOptions`: it is
 * the one package that publishes preserved MODULES rather than bundled
 * entries, because `"use client"` is a per-file directive.
 */
import { resolve } from "path";
import type { Plugin } from "vite";

const isWatchMode = process.argv.includes("--watch");

/**
 * Files that need the "use client" directive, as emitted-name suffixes.
 *
 * `routing/defineRouting.js` is deliberately absent: `defineRouting` runs in
 * middleware (server-side). The roots `index.js` / `index.server.js` carry no
 * directive: they re-export, and the server one must stay a server module.
 */
const CLIENT_MODULES = [
  "client/I18nProvider",
  "client/I18nClientOptions",
  "client/MapCookieRule",
  "client/context",
  "routing/Link",
  "routing/hooks",
  "routing/Boundary",
  "routing/CanonicalPath",
];

/**
 * Adds "use client" to the client-runtime files of ONE artifact family.
 * `suffix` has to be threaded through: the dev family's emitted names are
 * `client.dev.js`, `routing/Link.dev.js`, … so a list of `*.js` names would
 * silently match nothing and ship a dev artifact with no directive at all.
 */
export const addUseClient = (suffix: "" | ".dev"): Plugin => {
  const clientFiles = CLIENT_MODULES.map((name) => `${name}${suffix}.js`);
  return {
    name: "add-use-client",
    generateBundle(_, bundle) {
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (chunk.type === "chunk" && clientFiles.some((f) => fileName.endsWith(f))) {
          chunk.code = `"use client";\n${chunk.code}`;
        }
      }
    },
  };
};

/** Build options for one artifact family; `suffix` is "" (prod) or ".dev". */
export const nextBuild = (dir: string, suffix: "" | ".dev") => ({
  // The prod build (run first) is the one that clears dist/; the dev build
  // adds files to it and must not wipe them.
  emptyOutDir: suffix === "" && !isWatchMode,
  lib: {
    entry: {
      // The root's two builds, one per export condition (`react-server` / default).
      index: resolve(dir, "src/index.ts"),
      "index.server": resolve(dir, "src/index.server.ts"),
      // `@comvi/next/navigation`'s two builds, the same pair.
      navigation: resolve(dir, "src/navigation.ts"),
      "navigation.server": resolve(dir, "src/navigation.server.ts"),
      // `@comvi/next/navigation/extras`: the opt-ins, one build for both conditions.
      navigationExtras: resolve(dir, "src/navigationExtras.ts"),
      middleware: resolve(dir, "src/middleware.ts"),
      // The two cores behind `@comvi/next/routing-core` (an external specifier: entries, so each
      // is emitted whoever imports it).
      "routing/core": resolve(dir, "src/routing/core.ts"),
      "routing/core.prefix": resolve(dir, "src/routing/core.prefix.ts"),
      proxy: resolve(dir, "src/proxy.ts"),
      // Prod family only: neither has a "development" export condition, so a
      // `.dev.js` twin would ship unreachable.
      ...(suffix === ""
        ? {
            // Node only: next.config imports it, no bundle ever does.
            plugin: resolve(dir, "src/plugin.ts"),
            // `@comvi/next/routing-data` without `withComvi()`: the stub that throws.
            "routing-data": resolve(dir, "src/routing-data.ts"),
          }
        : {}),
    },
    formats: ["es" as const],
  },
  minify: false, // Disable minification to preserve "use client"
  rolldownOptions: {
    external: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "next",
      "next/server",
      // Fully specified (`.js`): `next` has no `exports` map, so plain Node ESM resolves
      // only these (a build script that imports `defineRouting`); Next aliases both forms.
      "next/headers.js",
      "next/navigation.js",
      "next/link.js",
      // Bare, in the `react-server` build only (`createGetI18n`, `createRedirect`): what Next
      // aliases per layer, which a Route Handler needs (lot D2 fix round B1).
      "next/headers",
      "next/navigation",
      // The bare side-effect import at the top of `src/server/getI18n.ts`. External so
      // the emitted `dist/server/getI18n.js` keeps it verbatim for the APP's bundler to
      // resolve per condition; inlined, it would be either a throw or nothing.
      "server-only",
      // `dist/plugin.js` runs in Node, from next.config: `withComvi({ types })`
      // inlines typegen, and `withComvi()`'s routing module (`src/pluginRouting.ts`)
      // imports these. Not external, they would be replaced by Vite's browser stub.
      "node:child_process",
      "node:crypto",
      "node:fs",
      "node:module",
      "node:os",
      "node:path",
      "node:url",
      // Every `@comvi/core` and `@comvi/react` specifier: dependencies of this package,
      // never inlined (one copy of each in an app).
      /^@comvi\/core($|\/)/,
      // `@comvi/locale-routing` is deliberately ABSENT: it is a workspace-private
      // package, so rolldown must INLINE it. `preserveModules` keeps it a single
      // emitted module shared by the entries that import it (routing, middleware,
      // navigation, root), not a copy per entry.
      /^@comvi\/react($|\/)/,
      // The app's generated routing (`withComvi()` aliases it), read by `routing/Boundary`:
      // kept as written, for the app's bundler to resolve.
      "@comvi/next/routing-data",
      // The map seam of the href contract and the switch (`routing/core`, or `routing/core.prefix`
      // where `withComvi()` aliases it for a routing without `pathnames`): kept as written.
      "@comvi/next/routing-core",
    ],
    output: {
      globals: {
        react: "React",
        "react-dom": "ReactDOM",
        "react/jsx-runtime": "jsxRuntime",
        next: "Next",
        "@comvi/core": "ComviCore",
        "@comvi/react": "ComviReact",
      },
      preserveModules: true,
      preserveModulesRoot: "src",
      // With `preserveModules` both patterns are per-MODULE, and both have to
      // carry the suffix or the dev family would overwrite the prod one file
      // by file. `[name]` is the module path below `preserveModulesRoot`, so
      // the directory layout is unchanged.
      entryFileNames: `[name]${suffix}.js`,
      chunkFileNames: `[name]${suffix}.js`,
    },
  },
});
