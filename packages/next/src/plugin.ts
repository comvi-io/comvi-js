/**
 * `@comvi/next/plugin`: the next.config plugin. Node only — next.config
 * imports it, and nothing here reaches a bundle.
 *
 * `withComvi({ types })` writes the typed-translations declaration from the
 * app's JSON catalogs while the config loads (`./pluginTypes`). With locale routing it
 * generates the routing the browser reads, `@comvi/next/routing-data` (`./pluginRouting`).
 */
import type { NextConfig } from "next";
import { runTypes, validateTypes, type WithComviTypes } from "./pluginTypes";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEV_OUT, findRouting, prepareRouting, withRoutingAlias } from "./pluginRouting";

export type { WithComviTypes } from "./pluginTypes";

/** The options of `withComvi`. */
export interface WithComviOptions {
  /**
   * Writes the typed-translations declaration from the app's JSON catalogs: on
   * `next dev` (and on every change), once on `next build`. The same bytes as
   * `comvi typegen --from`. It generates once per
   * `next build` process: two builds are two commands; a second build started inside the
   * same Node process reuses the first one's result and is not supported.
   * @example { from: "./src/locales", sourceLocale: "en" }
   */
  types?: WithComviTypes;
  /**
   * The routing file (`export const routing = defineRouting(...)`), resolved against the Next
   * app's directory (the directory of `next.config`). The routed `<I18nProvider>` of
   * `@comvi/next/navigation` reads its routing in the browser from the module generated from it
   * in `.comvi/` by `next dev` (regenerated on every change of the routing file or a local file
   * it imports) and `next build`; `next start` and the other phases read nothing. It is
   * evaluated in plain Node, its TypeScript compiled with the app's `typescript`: it imports
   * `@comvi/next` and the app's own files by relative path (no path alias). It may read
   * `process.env`: the values when `next build` (or `next dev`) starts.
   * @default "i18n/routing.ts", else "src/i18n/routing.ts" (none: no routing is generated)
   */
  routing?: string;
}

/** The function form of next.config: Next calls it with the phase, sync or async. */
export type NextConfigFn = (
  phase: string,
  context: { defaultConfig: NextConfig },
) => NextConfig | Promise<NextConfig>;

/**
 * What `withComvi(options)` returns: it wraps an object or a function config and always returns
 * the function form, which Next calls with the phase (only `next dev` and `next build`
 * generate).
 */
export type WithComvi = (nextConfig?: NextConfig | NextConfigFn) => NextConfigFn;

const DEV = "phase-development-server";
const BUILD = "phase-production-build";

/**
 * A Next config file's name: `next.config.js`, `.mjs`, `.cjs`, `.ts`, `.mts` or `.cts`, and
 * `next.config.compiled.js` (the name Next loads a TypeScript config under); not
 * `next.config.base.mjs`, a shared module of another directory.
 */
const NEXT_CONFIG = /(^|[\\/])next\.config\.(?:compiled\.)?[cm]?[jt]s$/;

/**
 * The directory a `next` command names (`next build apps/web`), when it holds a next.config:
 * the first argument after the command that is such a directory (a flag's value is not).
 */
function namedDir(): string | undefined {
  const [, bin, ...args] = process.argv;
  if (!bin || !/[\\/]next(?:[\\/]dist[\\/]bin[\\/]next(?:\.js)?)?$/.test(bin)) return;
  for (const arg of args.slice(1)) {
    if (arg.startsWith("-")) continue;
    const dir = path.resolve(arg);
    try {
      if (fs.readdirSync(dir).some((name) => NEXT_CONFIG.test(name))) return dir;
    } catch {
      // not a directory
    }
  }
}

/**
 * The Next app's directory: that of the `next.config` file on the stack (Next loads it from the
 * app's directory, which `next build apps/web` names); else (`withComvi()` called from a module
 * next.config imports) the directory the `next` command names; else `process.cwd()`.
 */
function appDir(): string {
  const prepare = Error.prepareStackTrace;
  const limit = Error.stackTraceLimit;
  try {
    Error.stackTraceLimit = 64;
    Error.prepareStackTrace = (_error, sites) => sites;
    const sites = new Error().stack as unknown as { getFileName(): string | null | undefined }[];
    for (const site of sites) {
      const name = site.getFileName();
      if (!name || !NEXT_CONFIG.test(name)) continue;
      return path.dirname(name.startsWith("file:") ? fileURLToPath(name) : name);
    }
  } finally {
    Error.prepareStackTrace = prepare;
    Error.stackTraceLimit = limit;
  }
  return namedDir() ?? process.cwd();
}

/**
 * Wrap the app's next.config. It wraps an object or a function config, keeps every option of
 * it and returns the function form.
 *
 * @example
 * ```ts
 * // next.config.ts
 * import { withComvi } from "@comvi/next/plugin";
 *
 * export default withComvi()({});
 * ```
 */
export function withComvi(options: WithComviOptions = {}): WithComvi {
  const root = appDir();
  const { types } = options;
  if (types) validateTypes(types);
  const routing = findRouting(root, options.routing);
  // Next's own `i18n` is the Pages Router's locale routing: it consumes the locale prefix
  // before the middleware and the App Router see it.
  const apply = (nextConfig: NextConfig, phase: string): NextConfig => {
    if (nextConfig && (nextConfig as { i18n?: unknown }).i18n)
      throw new Error(
        "[@comvi/next] next.config `i18n` is the Pages Router's locale routing; it takes the locale prefix before Comvi's middleware sees it. Remove it: `defineRouting()` and the middleware route the locales of the App Router.",
      );
    if (!routing) return nextConfig;
    // Only `next dev` and `next build` bundle: every other phase (`next start` among them)
    // gets the alias and never reads the routing file.
    const { out, prefixOnly } =
      phase === DEV || phase === BUILD
        ? prepareRouting(root, routing, phase === DEV)
        : { out: path.resolve(root, DEV_OUT), prefixOnly: false };
    return withRoutingAlias(nextConfig, root, out, prefixOnly);
  };

  return (nextConfig = {}) =>
    async (phase, context) => {
      if (types) await runTypes(phase, types, root);
      return apply(
        typeof nextConfig === "function" ? await nextConfig(phase, context) : nextConfig,
        phase,
      );
    };
}
