/**
 * `withComvi()`: the browser's routing, generated from the app's routing file. Node only, like
 * the rest of `@comvi/next/plugin`.
 *
 * The routed `<I18nProvider>` of `@comvi/next/navigation` reads the routing in the browser from
 * `@comvi/next/routing-data`, a module, never from the page's payload: this evaluates the
 * routing file (`i18n/routing.ts` or `src/i18n/routing.ts`, else the `routing` option) in a
 * child Node process (type stripping: the config loader's own require hook would break an
 * in-process `import()`) and writes
 * `.comvi/routing.js`, only when its content changes. The config gets the alias of the
 * specifier to that file for Turbopack (`turbopack.resolveAlias`) and webpack
 * (`resolve.alias`). In `next dev` a watcher regenerates it on every change of the routing file.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import type { NextConfig } from "next";
import { browserTable, type PathnamesMap } from "@comvi/locale-routing";
import type { Pathnames } from "./routing/types";

const PREFIX = "[@comvi/next]";
/** The specifier `routing/Boundary` imports; the package's own export of it throws. */
export const ROUTING_DATA = "@comvi/next/routing-data";
/** Where the routing file is looked for when the option names none, in this order. */
export const DEFAULT_ROUTING = ["i18n/routing.ts", "src/i18n/routing.ts"];
/** The generated module, relative to the app's root. */
export const ROUTING_OUT = ".comvi/routing.js";

/** What a routing file exports (`routing`, else `default`): the object of `defineRouting()`, as JSON. */
interface RoutingJson {
  locales: string[];
  pathnames?: Pathnames;
  use?: unknown;
  domains?: unknown;
  [key: string]: unknown;
}

/**
 * The routing file of the app: the option's (it must exist), else the first default that
 * exists; `undefined` for an app without one (no locale routing: nothing to generate).
 */
export function findRouting(root: string, option: string | undefined): string | undefined {
  if (option !== undefined) {
    const file = path.resolve(root, option);
    if (!fs.existsSync(file))
      throw new Error(`${PREFIX} withComvi: the routing file ${option} does not exist`);
    return file;
  }
  return DEFAULT_ROUTING.map((f) => path.resolve(root, f)).find((f) => fs.existsSync(f));
}

/**
 * The child's resolve hook: a relative import without its file extension (`./routing`, as
 * TypeScript apps write them) is tried with `.ts`, `.tsx`, `.mts` and `/index.ts`.
 */
const EXTENSIONS_HOOK =
  "export async function resolve(s, c, next) {" +
  " try { return await next(s, c); } catch (e) {" +
  " if (!/^\\.\\.?\\//.test(s)) throw e;" +
  ' for (const x of [".ts", ".tsx", ".mts", "/index.ts"]) { try { return await next(s + x, c); } catch {} }' +
  " throw e; } }";

/** The routing file's `routing` export, evaluated in a child Node process. */
function evaluate(root: string, file: string): RoutingJson {
  const code =
    'import { register } from "node:module";' +
    `register(${JSON.stringify("data:text/javascript," + encodeURIComponent(EXTENSIONS_HOOK))});` +
    `const m = await import(${JSON.stringify(pathToFileURL(file).href)});` +
    "const r = m.routing ?? m.default;" +
    "process.stdout.write(JSON.stringify(r === undefined ? null : r));";
  const strip = (process.features as { typescript?: unknown }).typescript
    ? []
    : ["--experimental-strip-types"];
  const shown = path.relative(root, file) || file;
  let out: string;
  try {
    out = execFileSync(
      process.execPath,
      [...strip, "--no-warnings", "--input-type=module", "-e", code],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch (error) {
    const stderr = String((error as { stderr?: unknown }).stderr ?? "").trim();
    throw Object.assign(
      new Error(
        `${PREFIX} withComvi: cannot evaluate ${shown} in Node to generate the browser's routing. ` +
          "The routing file must run in plain Node: it imports @comvi/next and the app's own files by relative path (no path alias)." +
          (stderr ? `\n${stderr.split("\n").slice(-8).join("\n")}` : ""),
      ),
      { cause: error },
    );
  }
  const routing = JSON.parse(out) as RoutingJson | null;
  if (!routing || !Array.isArray(routing.locales))
    throw new Error(
      `${PREFIX} withComvi: ${shown} exports no routing: \`export const routing = defineRouting({ ... })\``,
    );
  return routing;
}

/**
 * The module's source for a routing: the routing as data without `use` and `domains` (the
 * server hands the request's destinations over), an empty map left out; with a map, its table
 * (`t`: the engine's `browserTable`, the map read, the templates parsed and the patterns ranked
 * here, at build, so the browser only looks things up).
 */
export function routingModule(routing: RoutingJson): string {
  const { pathnames, use: _use, domains: _domains, ...rest } = routing;
  const data =
    pathnames && Object.keys(pathnames).length
      ? {
          ...rest,
          pathnames,
          t: browserTable(pathnames as PathnamesMap, [...new Set(routing.locales)]),
        }
      : rest;
  return (
    "// Generated by withComvi() (@comvi/next/plugin) from the app's routing file. Do not edit.\n" +
    `export default ${JSON.stringify(data)};\n`
  );
}

/** Writes the module of `file`'s routing; `true` when its content changed (content-addressed). */
export function generateRouting(root: string, file: string): boolean {
  const out = path.resolve(root, ROUTING_OUT);
  const source = routingModule(evaluate(root, file));
  if (fs.existsSync(out) && fs.readFileSync(out, "utf8") === source) return false;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, source);
  return true;
}

/**
 * This process's generation state per routing file: the file's stamp when it was last
 * generated, and its watcher. On `globalThis`, so a config Next loads again (in the same
 * process, through a fresh module registry) neither evaluates an unchanged file again nor
 * starts a second watcher.
 */
const state: Map<string, { stamp?: string; watcher?: fs.FSWatcher }> = ((
  globalThis as Record<symbol, unknown>
)[Symbol.for("comvi.next.routing")] ??= new Map()) as Map<
  string,
  { stamp?: string; watcher?: fs.FSWatcher }
>;

const stampOf = (file: string): string => {
  const s = fs.statSync(file);
  return `${s.mtimeMs}:${s.size}`;
};

/**
 * Generates the module of `file` (once per change of the file in this process) and in
 * development watches the file. A routing file that does not evaluate throws: the config does
 * not load, so `next build` and `next dev` stop with the reason. In the watcher an error is
 * reported and the last module stays.
 */
export function prepareRouting(root: string, file: string, dev: boolean): void {
  const entry = state.get(file) ?? {};
  state.set(file, entry);
  const stamp = stampOf(file);
  if (entry.stamp !== stamp || !fs.existsSync(path.resolve(root, ROUTING_OUT))) {
    generateRouting(root, file);
    entry.stamp = stamp;
  }
  if (!dev || entry.watcher) return;
  // The directory, not the file: an editor that saves by rename replaces the file's inode.
  const name = path.basename(file);
  entry.watcher = fs.watch(path.dirname(file), (_event, changed) => {
    if (changed !== null && String(changed) !== name) return;
    try {
      if (!fs.existsSync(file)) return;
      const next = stampOf(file);
      if (next === entry.stamp) return;
      generateRouting(root, file);
      entry.stamp = next;
    } catch (error) {
      console.error((error as Error).message);
    }
  });
  entry.watcher.unref();
}

type Webpack = NonNullable<NextConfig["webpack"]>;

/** The config with `@comvi/next/routing-data` aliased to the generated module, both bundlers. */
export function withRoutingAlias(nextConfig: NextConfig, root: string): NextConfig {
  const out = path.resolve(root, ROUTING_OUT);
  const own = nextConfig.webpack;
  const webpack: Webpack = (config, context) => {
    const resolved = (own ? own(config, context) : config) as {
      resolve?: { alias?: Record<string, unknown> };
    };
    resolved.resolve = resolved.resolve ?? {};
    resolved.resolve.alias = { ...resolved.resolve.alias, [ROUTING_DATA]: out };
    return resolved;
  };
  return {
    ...nextConfig,
    turbopack: {
      ...nextConfig.turbopack,
      resolveAlias: {
        ...nextConfig.turbopack?.resolveAlias,
        [ROUTING_DATA]: `./${ROUTING_OUT}`,
      },
    },
    webpack,
  };
}
