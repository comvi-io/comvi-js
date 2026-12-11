import fs from "node:fs";
import path from "node:path";
import url from "node:url";
import zlib from "node:zlib";
import { createRequire } from "node:module";

/**
 * Bundle-size gate: bundles each scripts/size-fixtures/ entry with esbuild and
 * asserts min+gz against scripts/size-budgets.json. Every row is gated.
 *
 * Entries resolve through the PUBLISHED `exports` map, never a dist/ path, so a
 * broken exports/conditions matrix fails the gate too, not only byte growth.
 */

const SCRIPT_DIR = path.dirname(url.fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");
const requireFromRoot = createRequire(path.join(REPO_ROOT, "package.json"));

/** Conditions a production bundler applies. Deliberately excludes "development" and "types". */
export const PRODUCTION_CONDITIONS = ["production", "import", "module", "browser"];

/**
 * Workspace packages whose imports the fixtures resolve through the PUBLISHED
 * exports map. Framework wrappers are here because the framework fixtures
 * (scripts/size-fixtures/framework/) measure wrapper-on-core graphs. Framework peer
 * deps (react, vue, solid-js, svelte, next, nuxt) are NOT here — fixtures mark
 * them external, so only the comvi graph counts. The workspace-private
 * locale-routing package is not here either: @comvi/next inlines it at build
 * time, so it reaches these graphs as next's own bytes, through no exports map.
 */
export const DEFAULT_PACKAGE_ROOTS = Object.fromEntries(
  ["core", "react", "solid", "svelte", "vue", "next", "nuxt"].map((dir) => [
    `@comvi/${dir}`,
    path.join(REPO_ROOT, "packages", dir),
  ]),
);

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Splits "@scope/pkg/sub/path" into the package name and an exports-map subpath key. */
export function parseSpecifier(specifier) {
  const parts = specifier.split("/");
  const nameLength = specifier.startsWith("@") ? 2 : 1;
  if (parts.length < nameLength) throw new Error(`Invalid specifier: ${specifier}`);
  const packageName = parts.slice(0, nameLength).join("/");
  const rest = parts.slice(nameLength).join("/");
  return { packageName, subpath: rest ? `./${rest}` : "." };
}

function resolveExportTarget(target, conditions) {
  if (typeof target === "string") return target;
  if (Array.isArray(target)) {
    for (const candidate of target) {
      const resolved = resolveExportTarget(candidate, conditions);
      if (resolved !== undefined) return resolved;
    }
    return undefined;
  }
  if (target !== null && typeof target === "object") {
    for (const [condition, value] of Object.entries(target)) {
      if (condition === "default" || conditions.includes(condition)) {
        const resolved = resolveExportTarget(value, conditions);
        if (resolved !== undefined) return resolved;
      }
    }
    return undefined;
  }
  return undefined;
}

/**
 * Node subpath-pattern lookup ("./x/*": "./dist/x/*"). Returns the matching
 * target plus the substring captured by `*`, longest prefix winning (Node's
 * PATTERN_KEY_COMPARE). @comvi/nuxt publishes no runtime subpath: its rows reach
 * the runtime files its module registers by path (`files`, `moduleRegistered`).
 */
function matchSubpathPattern(exportsField, subpath) {
  let best;
  for (const key of Object.keys(exportsField)) {
    const star = key.indexOf("*");
    if (star === -1 || key.indexOf("*", star + 1) !== -1) continue;
    const prefix = key.slice(0, star);
    const suffix = key.slice(star + 1);
    // An empty `*` capture names a directory, never a published file.
    if (subpath.length <= prefix.length + suffix.length) continue;
    if (!subpath.startsWith(prefix) || !subpath.endsWith(suffix)) continue;
    if (best !== undefined && prefix.length <= best.prefix.length) continue;
    best = {
      prefix,
      target: exportsField[key],
      match: subpath.slice(prefix.length, subpath.length - suffix.length),
    };
  }
  return best;
}

/**
 * Resolves an exports-map subpath ("." or "./slim") against a package.json
 * object under the given conditions. Returns the target path relative to the
 * package root, or undefined when the subpath is not exported. The legacy
 * `module`/`main` fields are intentionally never consulted: published
 * consumers of a package with an `exports` map cannot reach them.
 */
export function resolvePackageExport(pkgJson, subpath, conditions = PRODUCTION_CONDITIONS) {
  const exportsField = pkgJson.exports;
  if (exportsField === undefined || exportsField === null) {
    throw new Error(
      `${pkgJson.name}: no "exports" map; the size gate only measures published entry points`,
    );
  }
  let target;
  let patternMatch;
  if (typeof exportsField === "string" || Array.isArray(exportsField)) {
    target = subpath === "." ? exportsField : undefined;
  } else {
    const keys = Object.keys(exportsField);
    const isSubpathMap = keys.every((key) => key.startsWith("."));
    if (isSubpathMap) {
      target = exportsField[subpath];
      if (target === undefined) {
        const pattern = matchSubpathPattern(exportsField, subpath);
        if (pattern !== undefined) ({ target, match: patternMatch } = pattern);
      }
    } else {
      target = subpath === "." ? exportsField : undefined;
    }
  }
  if (target === undefined) return undefined;
  const resolved = resolveExportTarget(target, conditions);
  if (resolved === undefined) {
    throw new Error(
      `${pkgJson.name}: subpath "${subpath}" exists in the exports map but no target matches conditions [${conditions.join(", ")}]`,
    );
  }
  return patternMatch === undefined ? resolved : resolved.split("*").join(patternMatch);
}

/** Throws when a resolved export target would not be included in the published tarball. */
export function assertPublishedFile(pkgJson, relTarget) {
  const files = pkgJson.files;
  if (!Array.isArray(files)) return; // no "files" allowlist: everything ships
  // Normalized FIRST: `dist/../src/x.js` starts with `dist/` and is `src/x.js`.
  const normalized = path.posix.normalize(relTarget.replace(/\\/g, "/")).replace(/^\.\//, "");
  const covered = files.some((entry) => {
    const prefix = entry.replace(/^\.\//, "").replace(/\/$/, "");
    return normalized === prefix || normalized.startsWith(`${prefix}/`);
  });
  if (!covered) {
    throw new Error(
      `${pkgJson.name}: exports target "${relTarget}" is outside the published "files" allowlist [${files.join(", ")}]`,
    );
  }
}

function readPackageJson(pkgDir) {
  return JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8"));
}

/**
 * Resolves a bare specifier through the published exports map of one of the
 * given workspace packages. Returns an absolute file path, or undefined when
 * the subpath is not exported (yet).
 */
export function resolveFixtureSpecifier(
  specifier,
  packageRoots,
  conditions = PRODUCTION_CONDITIONS,
) {
  const { packageName, subpath } = parseSpecifier(specifier);
  const pkgDir = packageRoots[packageName];
  if (!pkgDir) throw new Error(`No package root configured for ${packageName}`);
  const pkgJson = readPackageJson(pkgDir);
  const relTarget = resolvePackageExport(pkgJson, subpath, conditions);
  if (relTarget === undefined) return undefined;
  assertPublishedFile(pkgJson, relTarget);
  return path.resolve(pkgDir, relTarget);
}

/**
 * A published file a row reaches by PATH, not through `exports`: what Next follows from a
 * server module to a `"use client"` module it renders (a client reference resolves the file
 * the server module imports, whatever the exports map says). Only a specifier the row lists in
 * its `files` resolves this way, and only to a file inside the package's `files` allowlist.
 * Returns the absolute path, or undefined when the row does not list the specifier.
 */
export function publishedFile(specifier, packageRoots, files = []) {
  if (!files.includes(specifier)) return undefined;
  const { packageName, subpath } = parseSpecifier(specifier);
  const pkgDir = packageRoots[packageName];
  if (!pkgDir) throw new Error(`No package root configured for ${packageName}`);
  assertPublishedFile(readPackageJson(pkgDir), subpath);
  const file = path.resolve(pkgDir, subpath);
  if (!fs.existsSync(file)) throw new Error(`${specifier}: ${file} does not exist (build first)`);
  return file;
}

/** The conditions of a production React Server Components build (Next's server graph). */
export const SERVER_CONDITIONS = ["react-server", "production", "import", "module", "node"];

/**
 * The client references of a package's PRODUCTION server roots: the `"use client"` modules the
 * `react-server` production builds of its entries render (the root's, and any other entry with
 * a `react-server` condition, such as `@comvi/next/navigation`), found by following their
 * relative imports through server modules (a `"use client"` module ends the server graph: what
 * it imports is client code). What a row may reach by path is one of these — not any file some
 * emitted module imports, which could be a stale boundary the provider no longer renders.
 */
export function clientReferences(packageName, packageRoots) {
  const pkgDir = packageRoots[packageName];
  if (!pkgDir) throw new Error(`No package root configured for ${packageName}`);
  const pkgJson = readPackageJson(pkgDir);
  const map = pkgJson.exports;
  const serverEntries =
    map && typeof map === "object" && Object.keys(map).every((k) => k.startsWith("."))
      ? Object.keys(map).filter(
          (k) => k === "." || JSON.stringify(map[k]).includes('"react-server"'),
        )
      : ["."];
  const refs = [];
  const seen = new Set();
  const todo = serverEntries
    .map((entry) => resolvePackageExport(pkgJson, entry, SERVER_CONDITIONS))
    .filter((rel) => rel !== undefined)
    .map((rel) => path.resolve(pkgDir, rel));
  while (todo.length) {
    const file = todo.pop();
    if (seen.has(file) || !fs.existsSync(file)) continue;
    seen.add(file);
    const code = fs.readFileSync(file, "utf8");
    if (/^\s*["']use client["']/.test(code)) {
      refs.push(file);
      continue;
    }
    for (const [, spec] of code.matchAll(/(?:from|import)\s*["'](\.{1,2}\/[^"']+)["']/g))
      todo.push(path.resolve(path.dirname(file), spec));
  }
  return refs.sort();
}

/**
 * Whether the package's root module (its `.` export) names the file `specifier` names by a
 * relative path string, extension left off (`resolve("./runtime/plugin")`): a runtime file a
 * Nuxt module registers with Nuxt by absolute path. Such a file is in every app that installs
 * the module, yet no `exports` subpath reaches it, so a row reaches it by path.
 */
export function moduleRegistered(specifier, packageRoots) {
  const { packageName, subpath } = parseSpecifier(specifier);
  const pkgDir = packageRoots[packageName];
  if (!pkgDir) throw new Error(`No package root configured for ${packageName}`);
  const root = resolveFixtureSpecifier(packageName, packageRoots);
  if (root === undefined || !fs.existsSync(root)) return false;
  const rel = path
    .relative(path.dirname(root), path.resolve(pkgDir, subpath))
    .split(path.sep)
    .join("/")
    .replace(/\.m?js$/, "");
  if (rel.startsWith("../")) return false;
  const code = fs.readFileSync(root, "utf8");
  return code.includes(`"./${rel}"`) || code.includes(`'./${rel}'`);
}

/**
 * Whether the published `sideEffects` field marks `relTarget` as side-effectful.
 *
 * esbuild applies this itself for paths IT resolves, but a PLUGIN-resolved path
 * defaults to side-effectful — so without this, an entry a real bundler prunes
 * stays in the measured graph, inflating both the bytes and the sentinel
 * verdict.
 */
export function hasDeclaredSideEffects(pkgJson, relTarget) {
  const declared = pkgJson.sideEffects;
  if (declared === undefined) return true;
  if (declared === false) return false;
  if (!Array.isArray(declared)) return true;
  const normalized = relTarget.replace(/^\.\//, "");
  return declared.some((pattern) => {
    const body = pattern.replace(/^\.\//, "");
    const source = body
      .split("**")
      .map((segment) =>
        segment
          .split("*")
          .map((literal) => escapeRegExp(literal))
          .join("[^/]*"),
      )
      .join(".*");
    return new RegExp(`^${source}$`).test(normalized);
  });
}

/**
 * esbuild plugin that routes every import of the configured packages through
 * resolvePackageExport, so bundles see exactly what a published consumer sees.
 */
export function exportsMapPlugin(packageRoots, conditions = PRODUCTION_CONDITIONS, files = []) {
  const names = Object.keys(packageRoots);
  const filter = new RegExp(`^(?:${names.map(escapeRegExp).join("|")})(?:/|$)`);
  return {
    name: "published-exports-map",
    setup(build) {
      build.onResolve({ filter }, (args) => {
        const file = publishedFile(args.path, packageRoots, files);
        if (file !== undefined) {
          const { packageName, subpath } = parseSpecifier(args.path);
          const pkgJson = readPackageJson(packageRoots[packageName]);
          return { path: file, sideEffects: hasDeclaredSideEffects(pkgJson, subpath) };
        }
        const resolved = resolveFixtureSpecifier(args.path, packageRoots, conditions);
        if (resolved === undefined) {
          return {
            errors: [
              {
                text: `"${args.path}" does not resolve through the published exports map (missing subpath)`,
              },
            ],
          };
        }
        const { packageName, subpath } = parseSpecifier(args.path);
        const pkgJson = readPackageJson(packageRoots[packageName]);
        const relTarget = resolvePackageExport(pkgJson, subpath, conditions);
        return { path: resolved, sideEffects: hasDeclaredSideEffects(pkgJson, relTarget) };
      });
    },
  };
}

/**
 * esbuild loader for the Svelte SFCs a published @comvi/svelte consumer
 * compiles with their own svelte plugin (dist/T.svelte is reachable from the
 * package index, so even a no-<T> fixture has to parse it). The compiler is
 * resolved from the @comvi/svelte package itself — the same version the
 * package is built and tested against.
 */
export function svelteComponentPlugin(packageRoots, folds = {}) {
  return {
    name: "svelte-component",
    setup(build) {
      let compiler;
      // `.svelte.js`: a module with runes (the binding's reactive cell), compiled like a component.
      build.onLoad({ filter: /\.svelte(\.js)?$/ }, async (args) => {
        if (compiler === undefined) {
          const pkgDir = packageRoots["@comvi/svelte"];
          if (pkgDir === undefined) {
            return { errors: [{ text: "no @comvi/svelte package root: cannot compile .svelte" }] };
          }
          compiler = createRequire(path.join(pkgDir, "package.json"))("svelte/compiler");
        }
        const source = await fs.promises.readFile(args.path, "utf8");
        const compile = args.path.endsWith(".js") ? compiler.compileModule : compiler.compile;
        const { js } = compile(source, {
          filename: args.path,
          generate: "client",
          dev: false,
        });
        return { contents: await foldImports(js.code, folds), loader: "js" };
      });
    },
  };
}

/**
 * The named imports a production bundler folds to literals: `esm-env`'s flags under the row's
 * conditions (what its exports map resolves `BROWSER`, `DEV` and `NODE` to) and, for a browser
 * row, Solid's `isServer` (`false` in the browser build of `solid-js/web`, which rows leave
 * external). Rollup and Rolldown propagate such a constant across modules and drop the branch it
 * guards; esbuild inlines the value but keeps the branch and its text, so the gate counted code
 * no production bundle ships.
 */
export function productionFolds(conditions) {
  const browser = conditions.includes("browser");
  return {
    "esm-env": {
      BROWSER: String(browser),
      DEV: String(conditions.includes("development")),
      NODE: String(conditions.includes("node")),
    },
    ...(browser && { "solid-js/web": { isServer: "false" } }),
  };
}

/**
 * Folds the imports `folds` names in one module, as Rollup does across modules: each
 * `import { a, b as c } from "<specifier>"` loses the folded names (an import left with none
 * goes), and the module's own references to them become the literals, through esbuild's
 * `define` on this module alone. The literal then folds with the branch it guards in the
 * minified bundle. (A module-level `const` would not: esbuild inlines none in a module that
 * imports.)
 */
export async function foldImports(code, folds) {
  const define = {};
  const rest = code.replace(
    /import\s*\{([^}]*)\}\s*from\s*(["'])([^"']+)\2;?/g,
    (statement, names, _q, specifier) => {
      const values = folds[specifier];
      if (!values) return statement;
      const kept = [];
      for (const part of names
        .split(",")
        .map((n) => n.trim())
        .filter(Boolean)) {
        const [name, local = name] = part.split(/\s+as\s+/);
        if (Object.hasOwn(values, name)) define[local] = values[name];
        else kept.push(part);
      }
      return kept.length ? `import { ${kept.join(", ")} } from "${specifier}";` : "";
    },
  );
  if (Object.keys(define).length === 0) return code;
  const esbuild = requireFromRoot("esbuild");
  return (await esbuild.transform(rest, { loader: "js", format: "esm", define })).code;
}

/** esbuild plugin that applies `foldImports` to every JS module that names a folded specifier. */
export function foldImportsPlugin(folds) {
  const specifiers = Object.keys(folds);
  return {
    name: "fold-imports",
    setup(build) {
      build.onLoad({ filter: /\.m?js$/ }, async (args) => {
        const source = await fs.promises.readFile(args.path, "utf8");
        if (!specifiers.some((specifier) => source.includes(specifier))) return undefined;
        return {
          contents: await foldImports(source, folds),
          loader: "js",
          resolveDir: path.dirname(args.path),
        };
      });
    },
  };
}

/** Bundles one fixture entry file and returns its min+gz byte sizes and its minified text. */
export async function measureFixture({
  entryFile,
  packageRoots,
  conditions = PRODUCTION_CONDITIONS,
  define = {},
  external = [],
  files = [],
}) {
  const esbuild = requireFromRoot("esbuild");
  const folds = productionFolds(conditions);
  const result = await esbuild.build({
    entryPoints: [entryFile],
    bundle: true,
    minify: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: "es2020",
    logLevel: "silent",
    external,
    // The row's conditions, for what esbuild resolves itself too (a transitive dependency:
    // `server-only` under `react-server`). `esm-env` is folded before it resolves: see
    // `productionFolds`. `import`/`require`/`default` esbuild sets on its own.
    conditions: conditions.filter((c) => !["import", "require", "default"].includes(c)),
    define: {
      __DEV__: "false",
      "process.env.NODE_ENV": JSON.stringify("production"),
      ...define,
    },
    plugins: [
      exportsMapPlugin(packageRoots, conditions, files),
      svelteComponentPlugin(packageRoots, folds),
      foldImportsPlugin(folds),
    ],
  });
  const code = result.outputFiles[0].contents;
  const gzipped = zlib.gzipSync(code, { level: 9 });
  return {
    minBytes: code.byteLength,
    gzipBytes: gzipped.byteLength,
    text: result.outputFiles[0].text,
  };
}

export function formatBytes(bytes) {
  return `${(bytes / 1024).toFixed(2)} KB (${bytes} B)`;
}

function fixtureEntries(entry) {
  return Array.isArray(entry) ? entry : [entry];
}

/**
 * Runs every budget entry. Every row declares a `gzipBudgetBytes`, so every
 * result is "pass" or "fail" — measured min+gz against that budget.
 *
 * A row may declare `ceilingBytes`, the design ceiling (reference-i18n rev 3,
 * R3-10): its `gzipBudgetBytes` must not exceed it, so re-baselining cannot
 * walk a row past the ceiling.
 */
export async function runSizeCheck({
  budgets,
  fixturesDir,
  packageRoots = DEFAULT_PACKAGE_ROOTS,
  conditions = PRODUCTION_CONDITIONS,
  define = {},
} = {}) {
  const results = [];
  for (const fixture of budgets.fixtures) {
    const budget = fixture.gzipBudgetBytes;
    if (typeof budget !== "number") {
      throw new Error(
        `${fixture.name}: every row needs a "gzipBudgetBytes"; ungated rows are not kept`,
      );
    }
    const specifiers = fixtureEntries(fixture.entry);
    if (typeof fixture.ceilingBytes === "number" && budget > fixture.ceilingBytes) {
      results.push({
        name: fixture.name,
        status: "fail",
        reason: `gzipBudgetBytes ${budget} exceeds the design ceiling ${fixture.ceilingBytes}`,
        budget,
        minBytes: NaN,
        gzipBytes: NaN,
      });
      continue;
    }
    // A row's own `conditions` (the `react-server` build of a root) and `files` (published
    // files it reaches by path: a client reference) override the run's.
    const rowConditions = fixture.conditions ?? conditions;
    const files = fixture.files ?? [];
    // A file reached by path stands for a client reference, or for a runtime file its package's
    // module registers with Nuxt: for the first, the package's production server
    // root must render it (a `"use client"` module its server graph imports), so the row can
    // neither name an internal file by hand nor keep measuring a boundary it no longer renders.
    for (const specifier of files) {
      const { packageName, subpath } = parseSpecifier(specifier);
      const pkgDir = packageRoots[packageName];
      if (!pkgDir) throw new Error(`No package root configured for ${packageName}`);
      if (
        !clientReferences(packageName, packageRoots).includes(path.resolve(pkgDir, subpath)) &&
        !moduleRegistered(specifier, packageRoots)
      )
        throw new Error(
          `${fixture.name}: "${specifier}" in \`files\` is no client reference of the production server root of ${packageName} and is registered by no module; a row reaches by path only a "use client" module that root's server graph renders`,
        );
    }
    const unresolved = specifiers.filter(
      (specifier) =>
        publishedFile(specifier, packageRoots, files) === undefined &&
        resolveFixtureSpecifier(specifier, packageRoots, rowConditions) === undefined,
    );
    if (unresolved.length > 0) {
      throw new Error(
        `${fixture.name}: entry specifier(s) [${unresolved.join(", ")}] do not resolve through the published exports map`,
      );
    }
    const entryFile = path.join(fixturesDir, fixture.fixture);
    const { minBytes, gzipBytes, text } = await measureFixture({
      entryFile,
      packageRoots,
      conditions: rowConditions,
      files,
      // A row's own `define` (e.g. Nuxt's client-build flags) wins over the run's.
      define: { ...define, ...fixture.define },
      external: fixture.external,
    });
    // Zero bytes for the unused (routing contract 5.12): text the row's minified bundle must
    // not have (the built-in routing plugins in an app without them) and, as the control, text
    // a row with the feature must have, so the gate is seen to read the bundle.
    const leaked = (fixture.absentText ?? []).find((t) => text.includes(t));
    const missing = (fixture.presentText ?? []).find((t) => !text.includes(t));
    const reason =
      leaked !== undefined
        ? `the bundle has \`${leaked}\`, which this row must not ship`
        : missing !== undefined
          ? `the bundle lacks \`${missing}\`, which this row is the control for`
          : undefined;
    results.push({
      name: fixture.name,
      status: gzipBytes <= budget && reason === undefined ? "pass" : "fail",
      ...(reason === undefined ? {} : { reason }),
      minBytes,
      gzipBytes,
      budget,
      ceiling: fixture.ceilingBytes,
    });
  }
  return results;
}

/**
 * Increment caps (reference-i18n R3-10, the provisional binding cap): a row may declare
 * `increment: { over, maxBytes }` — its min+gz may exceed row `over` (the same graph
 * without what the row adds, e.g. the framework binding) by at most `maxBytes`. Run after
 * every row is measured; a row over its cap fails with the increment in the reason, and a
 * cap whose base row was not measured fails too (an ungated cap is not kept).
 */
export function applyIncrementCaps(fixtures, results) {
  for (const fixture of fixtures) {
    if (!fixture.increment) continue;
    const result = results.find((r) => r.name === fixture.name);
    if (!result || !Number.isFinite(result.gzipBytes)) continue;
    const { over, maxBytes } = fixture.increment;
    const base = results.find((r) => r.name === over);
    if (!base || !Number.isFinite(base.gzipBytes)) {
      result.status = "fail";
      result.reason = `increment cap over "${over}", which was not measured`;
      continue;
    }
    result.increment = { over, bytes: result.gzipBytes - base.gzipBytes, maxBytes };
    if (result.increment.bytes > maxBytes) result.status = "fail";
  }
  return results;
}

export function renderResults(results) {
  return results
    .map((result) =>
      result.reason
        ? `x ${result.name}: ${result.reason}`
        : `${result.status === "pass" ? "+" : "x"} ${result.name}: ${formatBytes(result.gzipBytes)} min+gz ` +
          `${result.status === "pass" ? "<=" : "vs"} budget ${formatBytes(result.budget)} ` +
          `(${formatBytes(result.minBytes)} min)` +
          (result.ceiling === undefined ? "" : `, ceiling ${result.ceiling} B`) +
          (result.increment === undefined
            ? ""
            : `; +${result.increment.bytes} B over ${result.increment.over} ` +
              `${result.increment.bytes <= result.increment.maxBytes ? "<=" : "vs"} cap +${result.increment.maxBytes} B`),
    )
    .join("\n");
}

/**
 * Informational lines for design ceilings no row gates yet (R3-10 rows whose graph is
 * still incomplete): how many bytes are left under the ceiling for what is missing.
 */
export function renderDesignCeilings(ceilings = [], results) {
  return ceilings
    .map((c) => {
      const row = results.find((r) => r.name === c.measuredBy);
      if (!row || !Number.isFinite(row.gzipBytes))
        return `i ${c.name} <= ${c.bytes} B: ${c.measuredBy} not measured`;
      return (
        `i ${c.name} <= ${c.bytes} B: ${c.measuredBy} measures ${row.gzipBytes} B, ` +
        `${c.bytes - row.gzipBytes} B left for ${c.missing}`
      );
    })
    .join("\n");
}

/**
 * The size figures the READMEs print. Each file names the rows its figures come from; every
 * `N.N kB` in the file (a badge's `N.N%20kB` included) must be the current figure of one of
 * them, so a README cannot keep a size the gate no longer measures. A figure is printed in kB of
 * 1000 bytes with one decimal, as comvi.io and bundlejs print it; any other size figure (`KB`, a
 * second decimal) is reported too.
 */
export const README_SIZE_ROWS = {
  "README.md": ["core-icu", "fw-react-default", "fw-vue-default"],
  "packages/core/README.md": ["core-icu"],
  "packages/react/README.md": ["fw-react-default"],
  "packages/vue/README.md": ["fw-vue-default"],
  "packages/svelte/README.md": ["fw-svelte-default"],
  "packages/solid/README.md": ["fw-solid-default"],
};

/** `[{ file, figure, expected }]` for every README figure that is not its rows' current one. */
export function readmeSizeFindings(results, read, rows = README_SIZE_ROWS) {
  const findings = [];
  for (const [file, names] of Object.entries(rows)) {
    const expected = names.map((name) => {
      const row = results.find((r) => r.name === name);
      if (!row) throw new Error(`${file}: no measured row "${name}"`);
      return `${(row.gzipBytes / 1000).toFixed(1)} kB`;
    });
    const text = read(file);
    const seen = new Set();
    for (const [, number, unit] of text.matchAll(/(\d+\.\d+)(?:%20| )(kB|KB)\b/g)) {
      const figure = `${number} ${unit}`;
      seen.add(figure);
      if (!expected.includes(figure)) findings.push({ file, figure, expected });
    }
    for (const figure of expected)
      if (!seen.has(figure)) findings.push({ file, figure: null, expected: [figure] });
  }
  return findings;
}

async function main() {
  const budgetsPath = path.join(SCRIPT_DIR, "size-budgets.json");
  const budgets = JSON.parse(fs.readFileSync(budgetsPath, "utf8"));
  const corePkg = readPackageJson(DEFAULT_PACKAGE_ROOTS["@comvi/core"]);
  const results = await runSizeCheck({
    budgets,
    fixturesDir: path.join(SCRIPT_DIR, "size-fixtures"),
    define: { __VERSION__: JSON.stringify(corePkg.version) },
  });
  applyIncrementCaps(budgets.fixtures, results);
  console.log(renderResults(results));
  const info = renderDesignCeilings(budgets.designCeilings, results);
  if (info) console.log(info);
  const stale = readmeSizeFindings(results, (file) =>
    fs.readFileSync(path.join(SCRIPT_DIR, "..", file), "utf8"),
  );
  for (const { file, figure, expected } of stale)
    console.error(
      figure
        ? `${file} prints ${figure}; its rows measure ${expected.join(", ")}`
        : `${file} does not print ${expected[0]}, the figure of one of its rows`,
    );
  if (stale.length > 0) process.exitCode = 1;
  const failures = results.filter((result) => result.status === "fail");
  if (failures.length > 0) {
    console.error(`\nSize gate failed for: ${failures.map((result) => result.name).join(", ")}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === url.fileURLToPath(import.meta.url)) {
  await main();
}
