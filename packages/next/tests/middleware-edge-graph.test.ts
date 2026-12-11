// @vitest-environment node
/**
 * Edge safety is structural, not conditional.
 *
 * `middleware.ts` runs in the Edge runtime, which has no Node builtins and no
 * place for the request pipeline's module-scope host. Nothing guards that at
 * runtime: the guarantee is the entry split — `@comvi/next/middleware` reaches
 * only `./middleware/createMiddleware` and the routing helpers, and nothing
 * under `src/server/` is in that graph.
 *
 * A graph is the only honest way to assert it. Reading the entry file would
 * miss an import three modules deep, which is exactly the import that would
 * break an app in production and not in any unit test.
 *
 * The graph is of the BUILT package, imported by its public names (`@comvi/next`,
 * `@comvi/next/middleware`, `@comvi/next/proxy`) through its published `exports` and
 * `sideEffects`, from an app directory outside the package: what an app's bundler sees. A
 * real `next build` of each test app is checked too (`scripts/test-apps-smoke/run.mjs`:
 * the middleware chunk has no core instance code and no `next/headers`).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { afterAll, describe, it, expect } from "vitest";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (!fs.existsSync(path.join(packageRoot, "dist/middleware.js")))
  throw new Error("@comvi/next has no build output: run `pnpm build` first");

/** An app directory whose `node_modules/@comvi/next` is this package. */
const appRoot = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-edge-graph-"));
fs.mkdirSync(path.join(appRoot, "node_modules/@comvi"), { recursive: true });
fs.symlinkSync(packageRoot, path.join(appRoot, "node_modules/@comvi/next"), "dir");
afterAll(() => fs.rmSync(appRoot, { recursive: true, force: true }));

/** `node:`-prefixed and bare forms of the builtins the Edge runtime does not have. */
const NODE_BUILTIN =
  /^(?:node:|(?:assert|async_hooks|buffer|child_process|cluster|console|constants|crypto|dgram|diagnostics_channel|dns|domain|events|fs|http|http2|https|inspector|module|net|os|path|perf_hooks|process|punycode|querystring|readline|repl|stream|string_decoder|sys|timers|tls|trace_events|tty|url|util|v8|vm|worker_threads|zlib)(?:\/|$))/;

type Entry = Pick<esbuild.BuildOptions, "entryPoints" | "stdin">;

interface Graph {
  /** Every module the entry pulls in, as paths relative to the package root. */
  modules: string[];
  /**
   * The modules whose code is in the output after tree-shaking — what a production build of
   * the middleware ships when the entry imports a barrel (the root) for one function.
   */
  shipped: string[];
  /** Every specifier left unbundled — where a Node builtin would show up. */
  externals: string[];
}

/**
 * Bundles an entry the way a Next build does and reports its module graph.
 *
 * Only what the Edge runtime itself supplies is marked external; `@comvi/*` is
 * followed into its own files, so a builtin one package deep is still visible.
 */
const graphOf = async (entry: Entry): Promise<Graph> => {
  const { metafile } = await esbuild.build({
    ...entry,
    absWorkingDir: packageRoot,
    // `minify` so `shipped` is what a production build keeps (unused imports dropped).
    minify: true,
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    platform: "node",
    target: "es2022",
    logLevel: "silent",
    external: ["next", "next/*", "react", "react-dom", "react-dom/*"],
    // What Next's middleware layer resolves with (webpack `reactServerConditionNames`): an
    // app's routing module imports `@comvi/next`, which the layer resolves to the root's
    // server build.
    conditions: ["react-server"],
  });

  const inputs = Object.values(metafile.inputs);
  return {
    modules: Object.keys(metafile.inputs).sort(),
    shipped: Object.values(metafile.outputs)
      .flatMap((o) => Object.entries(o.inputs))
      .filter(([, i]) => i.bytesInOutput > 0)
      .map(([m]) => m)
      .sort(),
    externals: [
      ...new Set(
        inputs.flatMap((input) => input.imports.filter((i) => i.external).map((i) => i.path)),
      ),
    ].sort(),
  };
};

/** An entry that imports `lines` from the app directory, by the package's public names. */
const app = (...lines: string[]): Entry => ({
  stdin: { contents: lines.join("\n"), resolveDir: appRoot, loader: "js" },
});

/**
 * What `@comvi/next/middleware` pulls in: its entry, the middleware and the shared routing
 * core (lot C1 E: `unprefixedLocales` is the core's, so no adapter routing module is left).
 */
const MIDDLEWARE_MODULES = [
  "dist/locale-routing/dist/index.js",
  "dist/middleware.js",
  // lot D1 D: the entry's `alternateLinks` (the core's plugin under this package's type); an
  // app that does not import it ships none of its code (`zero bytes`, smoke and size rows)
  "dist/middleware/alternateLinks.js",
  "dist/middleware/createMiddleware.js",
  // lot D1 C: the name of the request header that hands Server Components the domain
  "dist/routing/headers.js",
];

const MIDDLEWARE = app('export { createMiddleware } from "@comvi/next/middleware";');
const PROXY = app('export { createMiddleware } from "@comvi/next/proxy";');

describe("@comvi/next/middleware stays an Edge-safe entry", () => {
  it("pulls in no module under dist/server/", async () => {
    const { modules } = await graphOf(MIDDLEWARE);

    expect(modules.filter((m) => m.startsWith("dist/server/"))).toEqual([]);
  });

  it("pulls in exactly the middleware and routing modules, and no others", async () => {
    const { modules } = await graphOf(MIDDLEWARE);

    expect(modules.filter((m) => !m.startsWith("<"))).toEqual(MIDDLEWARE_MODULES);
  });

  it("pulls in no Node builtin, at any depth", async () => {
    const { externals } = await graphOf(MIDDLEWARE);

    expect(externals.filter((specifier) => NODE_BUILTIN.test(specifier))).toEqual([]);
  });

  /**
   * The entry split only protects an app that imports its routing object from a module that
   * ships no core. The README's `src/i18n/routing.ts` recipe imports `defineRouting` from the
   * root, which the middleware layer resolves to its server build (`dist/index.server.js`): a
   * barrel, so what counts is what a production build keeps of it — the routing helpers, no
   * core, no server helper, no React provider.
   */
  it("ships no core and no server or client module through the documented `defineRouting` wiring", async () => {
    const { shipped } = await graphOf(
      app(
        'import { createMiddleware } from "@comvi/next/middleware";',
        'import { defineRouting } from "@comvi/next";',
        'const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });',
        "export default createMiddleware(routing);",
      ),
    );

    expect(shipped.filter((m) => m.includes("comvi-core") || m.includes("comvi-react"))).toEqual(
      [],
    );
    expect(shipped.filter((m) => /^dist\/(server|client)\//.test(m))).toEqual([]);
  });

  it("ships no createRedirect (5.1, server build only) through that wiring; control: using it ships it", async () => {
    const wiring = [
      'import { createMiddleware } from "@comvi/next/middleware";',
      'import { defineRouting } from "@comvi/next";',
      'export const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });',
      "export default createMiddleware(routing);",
    ];
    const { shipped } = await graphOf(app(...wiring));
    expect(shipped.filter((m) => m.startsWith("dist/routing/redirect"))).toEqual([]);
    const used = await graphOf(
      app(
        ...wiring,
        'import { createRedirect } from "@comvi/next";',
        "export const { redirect } = createRedirect(routing);",
      ),
    );
    expect(used.shipped).toContain("dist/routing/redirect.js");
  });

  it("the middleware and proxy entries export no createRedirect", async () => {
    const mod = (await import("@comvi/next/middleware")) as Record<string, unknown>;
    const proxy = (await import("@comvi/next/proxy")) as Record<string, unknown>;
    expect("createRedirect" in mod || "createRedirect" in proxy).toBe(false);
  });

  it("control: the same probe ships core when the middleware uses the server helper", async () => {
    const { shipped } = await graphOf(
      app(
        'import { createMiddleware } from "@comvi/next/middleware";',
        'import { createGetI18n } from "@comvi/next";',
        'export const getI18n = createGetI18n({ locales: ["en"], defaultLocale: "en", timeZone: "UTC" });',
        'export default createMiddleware({ locales: ["en", "de"], defaultLocale: "en" });',
      ),
    );

    expect(shipped).toContain("dist/server/getI18n.js");
    expect(shipped.filter((m) => m.includes("comvi-core")).length).toBeGreaterThan(0);
  });

  // Next 16 names the file `proxy.ts` (Node runtime by default); `@comvi/next/proxy`
  // is the same graph plus its one-line re-export, so it stays as portable.
  it("@comvi/next/proxy → the middleware graph with dist/proxy.js for dist/middleware.js, and no Node builtin", async () => {
    const proxy = await graphOf(PROXY);

    expect(proxy.modules.filter((m) => !m.startsWith("<"))).toEqual(
      MIDDLEWARE_MODULES.map((m) => (m == "dist/middleware.js" ? "dist/proxy.js" : m)).sort(),
    );
    expect(proxy.externals.filter((specifier) => NODE_BUILTIN.test(specifier))).toEqual([]);
  });

  it("control: the same probe reports dist/server modules for the root's server build", async () => {
    const { modules } = await graphOf(app('export * from "@comvi/next";'));

    expect(modules).toContain("dist/server/getI18n.js");
  });

  it("control: the same probe reports a Node builtin when the graph has one", async () => {
    const { externals } = await graphOf({
      stdin: {
        contents: 'import "node:buffer";\nexport {};',
        resolveDir: appRoot,
        loader: "js",
      },
    });

    expect(externals.filter((specifier) => NODE_BUILTIN.test(specifier))).toEqual(["node:buffer"]);
  });
});

/**
 * Lot B-Next item 1: `pathnames` is validated where a bad map fails `next build` (the server
 * `defineRouting`) and in development; the production Edge bundle and the production client
 * bundle carry no validator. The validator is a part of the private routing package, which
 * the built package inlines into one module, so this reads the shipped TEXT of a minified
 * production bundle for what only the validator has: its rule codes as arguments.
 */
const VALIDATOR_ONLY = [
  "unprefixed_shadow",
  "optional_shadow",
  "unprefixed_overlap",
  // the plugins' configuration checks (lot D1 integration, Next request 4): `checkUse` runs them
  // in the build phase too, still in neither production Edge nor production client bundle
  // (`link_origin` is not listed: like `use_missing`, the production middleware throws it, as a
  // short code, when `alternateLinks` has no usable origin and there are no domains)
  "domain_duplicate",
];

const shippedText = async (entry: Entry, conditions: string[]): Promise<string> => {
  const { outputFiles } = await esbuild.build({
    ...entry,
    absWorkingDir: packageRoot,
    minify: true,
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    mainFields: ["module", "main"],
    target: "es2022",
    logLevel: "silent",
    external: ["next", "next/*", "react", "react-dom", "react-dom/*", "react/*"],
    conditions,
  });
  return outputFiles.map((f) => f.text).join("\n");
};

/** A client app that uses every routing function with a pathnames map. */
const CLIENT = app(
  'import { defineRouting, createGetPathname, getAlternates } from "@comvi/next";',
  'import { Link, usePathname, useLocalizedRouter, useSwitchLocalePath } from "@comvi/next/navigation";',
  'import { LocaleParams } from "@comvi/next/navigation/extras";',
  'const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en", pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" }, "/admin": false } });',
  "export { routing, Link, LocaleParams, usePathname, useLocalizedRouter, useSwitchLocalePath, createGetPathname, getAlternates };",
);
const SERVER = app(
  'import { defineRouting } from "@comvi/next";',
  'export const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en", pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } } });',
);
const EDGE = app(
  'import { createMiddleware } from "@comvi/next/middleware";',
  'export default createMiddleware({ locales: ["en", "de"], defaultLocale: "en", pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } } });',
);

describe("the pathnames validator ships in no production bundle but the server's", () => {
  it.each([
    ["the production Edge middleware", EDGE, []],
    ["the production client (default condition)", CLIENT, []],
  ] as const)("%s carries no validator", async (_name, entry, conditions) => {
    const text = await shippedText(entry, [...conditions]);
    expect(VALIDATOR_ONLY.filter((code) => text.includes(code))).toEqual([]);
  });

  it.each([
    ["the development Edge middleware", EDGE, ["development"]],
    ["the development client", CLIENT, ["development"]],
    ["the production server (react-server)", SERVER, ["react-server"]],
  ] as const)("control: %s carries it", async (_name, entry, conditions) => {
    const text = await shippedText(entry, [...conditions]);
    expect(VALIDATOR_ONLY.filter((code) => text.includes(code))).toEqual(VALIDATOR_ONLY);
  });
});
