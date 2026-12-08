/**
 * `withComvi()`: the browser's routing, generated from the app's routing file. Node only, like
 * the rest of `@comvi/next/plugin`.
 *
 * The routed `<I18nProvider>` of `@comvi/next/navigation` reads the routing in the browser from
 * `@comvi/next/routing-data`, a module, never from the page's payload: this evaluates the
 * routing file (`i18n/routing.ts` or `src/i18n/routing.ts`, else the `routing` option) in a
 * child Node process and writes the module. Only `next dev` and `next build` generate it; every
 * other phase only sets the alias. `next build` writes an immutable module per content
 * (`.comvi/routing.<hash>.js`), so builds with another routing or another `distDir` never share
 * one; `next dev` rewrites `.comvi/routing.js` and regenerates it on every change of the routing
 * file or a local file it imports. Every write is a new file renamed into place. The config
 * gets the alias of the specifier to the module for Turbopack (`turbopack.resolveAlias`) and
 * webpack (`resolve.alias`).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import type { NextConfig } from "next";
import { browserTable, type PathnamesMap } from "@comvi/locale-routing";
import type { Pathnames } from "./routing/types";
import { routingHash } from "./routing/routingHash";

const PREFIX = "[@comvi/next]";
/** The specifier `routing/Boundary` imports; the package's own export of it throws. */
export const ROUTING_DATA = "@comvi/next/routing-data";
/**
 * INTERNAL specifiers (no public API): the map seam of the browser's href contract
 * (`routing/core`), and its prefix-only core (`routing/core.prefix`: no table, every map answer
 * "not the map's"), which the browser build of a prefix-only routing takes ({@link isPrefixOnly}).
 */
export const ROUTING_CORE = "@comvi/next/routing-core";
export const ROUTING_CORE_PREFIX = "@comvi/next/routing-core/prefix";
/** Where the routing file is looked for when the option names none, in this order. */
export const DEFAULT_ROUTING = ["i18n/routing.ts", "src/i18n/routing.ts"];
/** The module `next dev` writes (and every phase that does not generate aliases), from the app's root. */
export const DEV_OUT = ".comvi/routing.js";
/** `next build`'s modules: `routing.<16 hex digits of the content's sha256>.js`. */
const BUILD_OUT = /^routing\.[0-9a-f]{16}\.js$/;
/** How many of `next build`'s modules stay: the most recently used. */
const KEEP = 10;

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
      throw new Error(`${PREFIX} withComvi: the routing file ${option} does not exist in ${root}`);
    return file;
  }
  return DEFAULT_ROUTING.map((f) => path.resolve(root, f)).find((f) => fs.existsSync(f));
}

/**
 * The child's module hooks. `resolve`: a relative import without its file extension
 * (`./routing`, as TypeScript apps write them) is tried with `.ts`, `.tsx`, `.mts` and
 * `/index.ts`. `load`: the app's own TypeScript files are compiled with Next's own compiler
 * (SWC, the one `next.config.ts` is compiled with), so neither the app's `typescript` (whose
 * major 7 has no JavaScript compiler) nor Node's type stripping (which keeps an import used
 * only as a type without the `type` keyword, and rejects `enum`) is needed. A `.cts` file is
 * compiled too, as CommonJS (its `import()` stays `import()`): Node 22 before 22.18 strips no
 * types. Standard decorators get TypeScript's semantics: Next 16's compiler has them
 * ({@link decoratorsOf}); on Next 15, whose compiler has only the 2022-03 ones, a module the
 * compiler found a decorator in is compiled again by the app's own TypeScript when it has a
 * JavaScript compiler (major 6 or older), else keeps the 2022-03 semantics. The compiler is
 * loaded once, for the first TypeScript file: a routing whose local imports are all JavaScript
 * needs none. A compiler error becomes a `SyntaxError` with the diagnostic (`  x Expected ',', got '}'` and the
 * excerpt), without its trailer. Every local file loaded is appended to the dependency list,
 * which `next dev` watches. Kept short: the hooks ship as a string the minifier cannot shrink.
 */
const HOOKS = `import{appendFileSync as a,readFileSync as r}from"node:fs";import{fileURLToPath as u}from"node:url";
let d,w,v;export function initialize(x){d=x}
const f=c=>{throw Object.assign(Error(c),{code:c})};
const swc=()=>w??=(async()=>{if(!d.swc)f("NO_SWC");const m=(await import(d.swc)).default;
if(typeof m?.loadBindings!="function"||typeof m?.transform!="function")f("SWC_API");await m.loadBindings();return m})();
export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(!/^\\.\\.?\\//.test(s))throw e;
for(const x of[".ts",".tsx",".mts","/index.ts"])try{return await n(s+x,c)}catch{}throw e}}
export async function load(l,c,n){if(!l.startsWith("file:")||l.includes("/node_modules/"))return n(l,c);
const p=u(l);a(d.deps,p+"\\n");if(!/\\.([mc]?ts|tsx)$/.test(p))return n(l,c);const j=p.endsWith(".cts");
const t=r(p,"utf8");let{code}=await(await swc()).transform(t,{filename:p,swcrc:false,...j&&{module:{type:"commonjs",ignoreDynamic:!0}},jsc:{parser:{syntax:"typescript",tsx:p.endsWith(".tsx"),decorators:!0},target:"es2022",transform:{decoratorVersion:d.dec,react:{runtime:"automatic"}},experimental:{keepImportAttributes:!0}}})
.catch(e=>{throw SyntaxError(String(e?.message??e).split("\\nCaused by:")[0].replace(/^\\s*x\\s+/,""))});
if(d.ts&&code.includes("_apply_decs_2203")){const s=await(v??=import(d.ts).then(m=>m.default,()=>{}));
const o=s?.transpileModule?.(t,{fileName:p,compilerOptions:{target:"es2022",module:j?"nodenext":"esnext",jsx:"react-jsx"}}).outputText;if(o?.includes("__esDecorate"))code=o}
return{format:j?"commonjs":"module",source:code,shortCircuit:true}}`;

/** The internal module Next compiles `next.config.ts` with. */
const NEXT_SWC = "next/dist/build/swc/index.js";

/** Next's compiler as resolved from the app: its file URL, or why it does not resolve. */
function nextCompilerOf(root: string): { url?: string; error?: Error } {
  try {
    return {
      url: pathToFileURL(createRequire(path.join(root, "package.json")).resolve(NEXT_SWC)).href,
    };
  } catch (error) {
    return { error: error as Error };
  }
}

/** The version of the `next` the app installs, for an error message. */
function nextVersionOf(root: string): string {
  try {
    const require = createRequire(path.join(root, "package.json"));
    return String((require("next/package.json") as { version?: unknown }).version);
  } catch {
    return "unknown";
  }
}

/**
 * The standard decorators' version Next's compiler is given: `2023-11`, TypeScript's (a field
 * decorator's initializer sees the field); Next 15's compiler has only `2022-03` (its `2023-11`
 * panics), so on Next 15 the file URL of the app's `typescript` comes too, for a module with a
 * decorator.
 */
function decoratorsOf(root: string): { dec: string; ts?: string } {
  if (Number(nextVersionOf(root).split(".")[0]) >= 16) return { dec: "2023-11" };
  try {
    const ts = createRequire(path.join(root, "package.json")).resolve("typescript");
    return { dec: "2022-03", ts: pathToFileURL(ts).href };
  } catch {
    return { dec: "2022-03" };
  }
}

/** What `evaluate` returns: the routing, and the local files it read (the routing file first). */
interface Evaluated {
  routing: RoutingJson;
  deps: string[];
}

/** What the child writes: the routing (`null`: no export), or the error that stopped it. */
type ChildResult = { routing: RoutingJson | null } | { error: ChildError };

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;

/** What the child reports of the error that stopped it. */
interface ChildError {
  name: string;
  code?: string;
  message: string;
  stack?: string;
}

/**
 * Why the routing file did not evaluate, for the error message: the error's own first lines
 * (`TypeError: …`, Node's `Cannot find module …`, the compiler's first diagnostic), the first
 * stack frame in one of the app's own files (its line in the compiled file, so approximate),
 * and for a package Node cannot find, the hint about a path alias of tsconfig.json (`@/config`
 * reads as a package).
 */
function causeOf(error: ChildError): string {
  const first = error.message
    .replace(ANSI, "")
    .split("\n")
    .filter((line) => line.trim());
  const lines = [
    `${error.name}${error.code ? ` [${error.code}]` : ""}: ${first.slice(0, 6).join("\n")}`,
  ];
  const frame = (error.stack ?? "")
    .split("\n")
    .find((line) => /^\s+at .*file:\/\//.test(line) && !line.includes("/node_modules/"));
  if (frame) lines.push(frame.trim());
  const pkg = /^Cannot find package '([^']+)'/.exec(error.message)?.[1];
  if (error.code === "ERR_MODULE_NOT_FOUND" && pkg)
    lines.push(
      `If '${pkg}' is a tsconfig.json path alias: the routing file runs in plain Node, where aliases do not resolve; import the app's own files by relative path. Otherwise install '${pkg}'.`,
    );
  return lines.join("\n");
}

/**
 * What a child that stopped before it wrote its result printed: the error lines without stack
 * frames, a "Failed to load SWC binary" line first (Next prints a warning per attempt before
 * it), then the first and the last lines.
 */
function stderrOf(stderr: string): string {
  const lines = stderr
    .replace(ANSI, "")
    .split("\n")
    .filter((line) => line.trim() && !/^\s+at /.test(line));
  const swc = lines.find((line) => line.includes("Failed to load SWC binary"));
  const shown = lines.length > 8 ? [...lines.slice(0, 4), "…", ...lines.slice(-4)] : lines;
  return [...(swc && !shown.includes(swc) ? [swc] : []), ...shown].join("\n");
}

/**
 * The routing file's `routing` export, evaluated in a child Node process. The result (or the
 * error that stopped it) comes back in a file of its own, so the routing module's output (a
 * `console.log`) never reaches it.
 */
function evaluate(root: string, file: string): Evaluated {
  const shown = path.relative(root, file) || file;
  const compiler = nextCompilerOf(root);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-routing-"));
  const result = path.join(dir, "result.json");
  const deps = path.join(dir, "deps.txt");
  const code =
    'import { register } from "node:module";' +
    'import { writeFileSync } from "node:fs";' +
    "let out;" +
    "try {" +
    `register(${JSON.stringify("data:text/javascript," + encodeURIComponent(HOOKS))}, { data: ${JSON.stringify({ swc: compiler.url, deps, ...decoratorsOf(root) })} });` +
    `const m = await import(${JSON.stringify(pathToFileURL(file).href)});` +
    "const r = m.routing ?? m.default;" +
    "out = JSON.stringify({ routing: r === undefined ? null : r });" +
    "} catch (e) {" +
    "out = JSON.stringify({ error: { name: e?.name ?? 'Error', code: typeof e?.code === 'string' ? e.code : undefined, message: String(e?.message ?? e), stack: String(e?.stack ?? '') } });" +
    "}" +
    `writeFileSync(${JSON.stringify(result)}, out);` +
    // a handle the routing's modules left open (a timer, a watcher) must not keep it alive
    "process.exit();";
  const fail = (cause: string, error?: Error): never => {
    throw Object.assign(
      new Error(
        `${PREFIX} withComvi: cannot evaluate ${shown} in Node to generate the browser's routing:\n${cause}`,
      ),
      { cause: error },
    );
  };
  try {
    fs.writeFileSync(deps, "");
    const child = spawnSync(
      process.execPath,
      ["--no-warnings", "--input-type=module", "-e", code],
      {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "inherit", "pipe"],
      },
    );
    if (child.error) fail(child.error.message, child.error);
    if (child.status !== 0 || !fs.existsSync(result)) {
      fail(stderrOf(String(child.stderr ?? "")) || `the process exited with ${child.status}`);
    }
    const out = JSON.parse(fs.readFileSync(result, "utf8")) as ChildResult;
    if ("error" in out) {
      if (out.error.code === "NO_SWC")
        throw Object.assign(
          new Error(
            `${PREFIX} withComvi: cannot find Next's compiler (${NEXT_SWC}) from ${root} to compile ${shown}: install \`next\` in the app's directory.`,
          ),
          { cause: compiler.error },
        );
      if (out.error.code === "SWC_API")
        throw new Error(
          `${PREFIX} withComvi: Next ${nextVersionOf(root)}'s compiler (${NEXT_SWC}) has no loadBindings() or transform() to compile ${shown}: install a \`next\` in @comvi/next's peer range.`,
        );
      return fail(causeOf(out.error));
    }
    const routing = out.routing;
    if (!routing || !Array.isArray(routing.locales))
      throw new Error(
        `${PREFIX} withComvi: ${shown} exports no routing: \`export const routing = defineRouting({ ... })\``,
      );
    const read = fs.readFileSync(deps, "utf8").split("\n").filter(Boolean);
    return { routing, deps: [...new Set([file, ...read])] };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The module's source for a routing: the routing as data without `use` and `domains` (the
 * server hands the request's destinations over), an empty map left out. With a map, each build
 * gets the one form its browser reads: `next build` the table (`t`: the engine's
 * `browserTable`, the map read, the templates parsed and the patterns ranked here, so the
 * production browser only looks things up) and not the map; `next dev` the map as written (the
 * development provider checks it and computes the table itself), with the routing's hash (`h`),
 * which the development server compares with its own routing's.
 */
export function routingModule(routing: RoutingJson, dev = false): string {
  const { pathnames, use: _use, domains: _domains, ...rest } = routing;
  const data: Record<string, unknown> =
    pathnames && Object.keys(pathnames).length
      ? dev
        ? { ...rest, pathnames }
        : { ...rest, t: browserTable(pathnames as PathnamesMap, [...new Set(routing.locales)]) }
      : { ...rest };
  if (dev) {
    data.h = routingHash(routing);
    // the browser's development check of a mapped routing (`PREFIX_ONLY` in ./routing/core)
    if (isPrefixOnly(routing)) data.p = 1;
  }
  return (
    "// Generated by withComvi() (@comvi/next/plugin) from the app's routing file. Do not edit.\n" +
    `export default ${JSON.stringify(data)};\n`
  );
}

/** Writes `source` to `out` atomically: a new file in the same directory, renamed into place. */
function writeAtomic(out: string, source: string): void {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const temp = `${out}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(temp, source);
    fs.renameSync(temp, out);
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
}

/**
 * Removes `next build`'s modules beyond the `KEEP` most recently used, never `keep` (this
 * build's). A build that runs beside this one used its module last, so it stays.
 */
function prune(dir: string, keep: string): void {
  const old = fs
    .readdirSync(dir)
    .filter((name) => BUILD_OUT.test(name) && name !== path.basename(keep))
    .map((name) => {
      const file = path.join(dir, name);
      try {
        return { file, used: fs.statSync(file).mtimeMs };
      } catch {
        return undefined;
      }
    })
    .filter((entry) => entry !== undefined)
    .sort((a, b) => b.used - a.used);
  for (const { file } of old.slice(KEEP - 1)) fs.rmSync(file, { force: true });
}

/** What `generateRouting` returns: the module's file and the files its routing was read from. */
export interface Generated {
  out: string;
  deps: string[];
  /** {@link isPrefixOnly}: the browser build may take the prefix-only core. */
  prefixOnly: boolean;
}

/**
 * A PREFIX-ONLY routing, whose production browser build takes the prefix-only core: no
 * `pathnames` entry (the option absent or `{}`), so the generated module carries no table (`t`),
 * and no `domains` entry. Any `pathnames` entry makes the routing a map, even an identity one
 * (`{ "/about": {} }`) or a page `false` (a key is a template `<Link>` fills, a page outside
 * i18n has one URL): the full core. The one condition {@link routingModule}'s table follows.
 */
export const isPrefixOnly = (routing: {
  pathnames?: Record<string, unknown>;
  domains?: unknown;
}): boolean =>
  !(routing.pathnames && Object.keys(routing.pathnames).length) &&
  !(Array.isArray(routing.domains) && routing.domains.length);

/**
 * Writes the module of `file`'s routing. `next dev`: `.comvi/routing.js`, rewritten when its
 * content changes. `next build`: `.comvi/routing.<hash>.js`, written once per content (a later
 * build with the same routing only marks it used), the old ones pruned.
 */
export function generateRouting(root: string, file: string, dev: boolean): Generated {
  const { routing, deps } = evaluate(root, file);
  const source = routingModule(routing, dev);
  const prefixOnly = isPrefixOnly(routing);
  if (dev) {
    const out = path.resolve(root, DEV_OUT);
    if (!fs.existsSync(out) || fs.readFileSync(out, "utf8") !== source) writeAtomic(out, source);
    return { out, deps, prefixOnly };
  }
  const hash = crypto.createHash("sha256").update(source).digest("hex").slice(0, 16);
  const out = path.resolve(root, `.comvi/routing.${hash}.js`);
  if (fs.existsSync(out)) {
    const now = new Date();
    fs.utimesSync(out, now, now);
  } else writeAtomic(out, source);
  prune(path.dirname(out), out);
  return { out, deps, prefixOnly };
}

/**
 * This process's generation state per routing file: the stamps of the files it was generated
 * from, its module, and in development the watchers. On `globalThis`, so a config Next loads
 * again (in the same process, through a fresh module registry) neither evaluates an unchanged
 * routing again nor starts second watchers.
 */
interface Entry {
  dev?: boolean;
  stamps?: Map<string, string>;
  out?: string;
  prefixOnly?: boolean;
  watchers?: fs.FSWatcher[];
}
const state: Map<string, Entry> = ((globalThis as Record<symbol, unknown>)[
  Symbol.for("comvi.next.routing")
] ??= new Map()) as Map<string, Entry>;

const stampOf = (file: string): string => {
  try {
    const s = fs.statSync(file);
    return `${s.mtimeMs}:${s.size}`;
  } catch {
    return "";
  }
};

const changed = (entry: Entry): boolean =>
  !entry.stamps || [...entry.stamps].some(([file, stamp]) => stampOf(file) !== stamp);

function generate(root: string, file: string, dev: boolean, entry: Entry): void {
  const { out, deps, prefixOnly } = generateRouting(root, file, dev);
  entry.dev = dev;
  entry.out = out;
  entry.prefixOnly = prefixOnly;
  entry.stamps = new Map(deps.map((dep) => [dep, stampOf(dep)]));
}

/**
 * Watches the directories of the files the routing was read from (a directory, not a file: an
 * editor that saves by rename replaces the file's inode), and regenerates on a change of one of
 * them; the set of watched directories follows the routing's imports.
 */
function watch(root: string, file: string, entry: Entry): void {
  for (const watcher of entry.watchers ?? []) watcher.close();
  const dirs = new Map<string, Set<string>>();
  for (const dep of entry.stamps?.keys() ?? []) {
    const names = dirs.get(path.dirname(dep)) ?? new Set();
    names.add(path.basename(dep));
    dirs.set(path.dirname(dep), names);
  }
  entry.watchers = [...dirs].map(([dir, names]) => {
    const watcher = fs.watch(dir, (_event, name) => {
      if (name !== null && !names.has(String(name))) return;
      try {
        if (!fs.existsSync(file) || !changed(entry)) return;
        const before = [...(entry.stamps?.keys() ?? [])].join("\n");
        generate(root, file, true, entry);
        if ([...(entry.stamps?.keys() ?? [])].join("\n") !== before) watch(root, file, entry);
      } catch (error) {
        console.error((error as Error).message);
      }
    });
    watcher.unref();
    return watcher;
  });
}

/**
 * Generates the module of `file` (once per change of the files it reads in this process) and in
 * development watches those files; returns the module's file. A routing file that does not
 * evaluate throws: the config does not load, so `next build` and `next dev` stop with the
 * reason. In the watcher an error is reported and the last module stays.
 */
export function prepareRouting(
  root: string,
  file: string,
  dev: boolean,
): { out: string; prefixOnly: boolean } {
  const entry = state.get(file) ?? {};
  state.set(file, entry);
  if (entry.dev !== dev || changed(entry) || !entry.out || !fs.existsSync(entry.out))
    generate(root, file, dev, entry);
  if (dev && !entry.watchers) watch(root, file, entry);
  // `next dev` regenerates the routing while the config (and its aliases) stays: always the full core
  return { out: entry.out!, prefixOnly: !dev && !!entry.prefixOnly };
}

type Webpack = NonNullable<NextConfig["webpack"]>;

/**
 * The prefix-only core reads no table: a generated module that has one (`t`) or a map, under
 * the prefix-only alias, would ship links that ignore the map. Never silent: the build stops.
 */
function checkNoTable(out: string): void {
  const source = fs.readFileSync(out, "utf8");
  const json = source.slice(source.indexOf("export default ") + 15).replace(/;\s*$/, "");
  const data = JSON.parse(json) as { t?: unknown; pathnames?: Record<string, unknown> };
  if (data.t !== undefined || !isPrefixOnly(data))
    throw new Error(
      `${PREFIX} COMVI_PREFIX_CORE_TABLE: withComvi selected the prefix-only browser core, but the generated routing ${out} has a pathnames table. This is a bug in @comvi/next: please report it.`,
    );
}

/**
 * The config with `@comvi/next/routing-data` aliased to `out` (absolute), both bundlers:
 * Turbopack's alias from the app's root, webpack's absolute. `prefixOnly` (`next build` of a
 * routing without `pathnames`): the BROWSER's `@comvi/next/routing-core` is the prefix-only core
 * (the server keeps the full one: a server helper may be handed another routing).
 */
export function withRoutingAlias(
  nextConfig: NextConfig,
  root: string,
  out: string,
  prefixOnly = false,
): NextConfig {
  if (prefixOnly) checkNoTable(out);
  const own = nextConfig.webpack;
  const webpack: Webpack = (config, context) => {
    const resolved = (own ? own(config, context) : config) as {
      resolve?: { alias?: Record<string, unknown> };
    };
    resolved.resolve = resolved.resolve ?? {};
    resolved.resolve.alias = {
      ...resolved.resolve.alias,
      [ROUTING_DATA]: out,
      // exact (`$`): the target's own specifier starts with this one
      ...(prefixOnly && !context.isServer && { [ROUTING_CORE + "$"]: ROUTING_CORE_PREFIX }),
    };
    return resolved;
  };
  return {
    ...nextConfig,
    turbopack: {
      ...nextConfig.turbopack,
      resolveAlias: {
        ...nextConfig.turbopack?.resolveAlias,
        [ROUTING_DATA]: "./" + path.relative(root, out).split(path.sep).join("/"),
        ...(prefixOnly && { [ROUTING_CORE]: { browser: ROUTING_CORE_PREFIX } }),
      },
    },
    webpack,
  };
}
