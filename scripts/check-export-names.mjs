#!/usr/bin/env node
// Do a published entry's runtime exports and its declarations name the same values?
//
// A runtime export the `.d.ts` does not declare is a public name nobody can see or is held to
// (0.7's `@comvi/solid` leaked `t`); a declared value the dist lacks is a crash at the call. For
// every `exports` entry of every published package, for every file the entry resolves to under a
// real combination of its conditions (first matching key in the map's order, as Node and the
// bundlers resolve, so a target no combination reaches is not counted):
//
//   runtime names (esbuild's view of the file, its own relative chunks followed, nothing
//   executed: a Svelte entry cannot load in plain Node) == the value exports of the entry's
//   `types` (the TypeScript checker; type-only exports do not count). An entry with a
//   `react-server` build declares both builds in one file: there each build's names are
//   declared, and every declared value is in at least one build.
//
// `export *` from another package hides names from this comparison, so it is a failure: entries
// use named re-exports only. A subpath pattern (`./x/*`) names no one entry and is left out.
//
// `node scripts/check-export-names.mjs` skips a package with no dist and says so, because
// `pnpm test:release-tools` also runs in the CI job that builds nothing; `--require-dist` (the
// `build` job, `pnpm check:export-names`) fails on it instead.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import ts from "typescript";
import { TYPED_PACKAGES } from "../tooling/typed-packages.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * The file `node` resolves to with the `active` conditions, the way Node and the bundlers
 * resolve: the FIRST key in the map's order that is active (a key below a matching `default`
 * is never reached).
 */
const resolveTarget = (node, active) => {
  if (typeof node === "string") return node;
  if (!node || typeof node !== "object") return undefined;
  for (const [condition, next] of Object.entries(node)) {
    if (!active.has(condition)) continue;
    const file = resolveTarget(next, active);
    if (file !== undefined) return file;
  }
  return undefined;
};

/** Conditions every resolver sets on its own; the others are the app's choice. */
const BASE = ["import", "require", "default", "types"];

/**
 * The `{ subpath, types, targets: [{ condition, file }] }` of one package's `exports` map.
 * `targets` are the files the entry resolves to under every real combination of its
 * conditions (each subset of the optional ones, with `import` or with `require`), in the
 * map's order; `condition` names the first combination that reaches the file. `unreachable`:
 * the files the map names that no combination reaches (a `default` above them shadows them).
 */
export function entriesOf(pkgDir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8"));
  const entries = [];
  for (const [subpath, value] of Object.entries(manifest.exports ?? {})) {
    if (subpath.includes("*") || subpath === "./package.json") continue;
    const optional = new Set();
    // Every file the map names (but its `types`): one no combination reaches is a dead build.
    const listed = new Set();
    const collect = (node, under) => {
      if (typeof node === "string" && under !== "types") listed.add(node);
      if (!node || typeof node !== "object") return;
      for (const [condition, next] of Object.entries(node)) {
        if (!BASE.includes(condition)) optional.add(condition);
        collect(next, condition);
      }
    };
    collect(value);
    const types = resolveTarget(value, new Set(["types", "import", "default"]));
    const names = [...optional];
    const targets = [];
    for (let mask = 0; mask < 1 << names.length; mask++) {
      const chosen = names.filter((_, i) => mask & (1 << i));
      for (const mode of ["import", "require"]) {
        const file = resolveTarget(value, new Set([...chosen, mode, "default"]));
        if (file === undefined || file === types || targets.some((t) => t.file === file)) continue;
        const label = mode == "require" ? [...chosen, mode] : chosen;
        targets.push({ condition: label.join(".") || "default", file });
      }
    }
    const unreachable = [...listed].filter(
      (f) => f !== types && !targets.some((t) => t.file === f),
    );
    if (types !== undefined) entries.push({ subpath, types, targets, unreachable });
  }
  return entries;
}

/** The export names of a built JS entry, or a `failure` when `export *` hides some. */
export async function runtimeNames(file) {
  // A CommonJS entry (`@comvi/next/plugin`'s `require` target): bundled as ESM it shows only a
  // `default`; Node's own import of it reads the names it exports (cjs-module-lexer).
  if (file.endsWith(".cjs")) {
    const mod = await import(pathToFileURL(file).href);
    return {
      names: Object.keys(mod)
        .filter((n) => n !== "default" && n !== "module.exports")
        .sort(),
      failure: undefined,
    };
  }
  const result = await build({
    entryPoints: [file],
    bundle: true,
    packages: "external",
    format: "esm",
    platform: "neutral",
    write: false,
    metafile: true,
    outfile: "out.js",
    logLevel: "silent",
    // `@comvi/svelte` publishes `T.svelte` as source; what a component exports is not at issue.
    loader: { ".svelte": "empty" },
  });
  const [output] = Object.values(result.metafile.outputs);
  const star = /export\s*\*\s*from\s*"([^"]+)"/.exec(result.outputFiles[0].text);
  return {
    names: [...output.exports].sort(),
    failure: star ? `\`export *\` from ${star[1]} hides names from this check` : undefined,
  };
}

/** Reads the value exports of each `.d.ts` in `files` through ONE program: `Map<file, names>`. */
export function declaredValueNames(files) {
  const program = ts.createProgram(files, {
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
  });
  const checker = program.getTypeChecker();
  return new Map(
    files.map((file) => {
      const source = program.getSourceFile(file);
      const symbol = source && checker.getSymbolAtLocation(source);
      if (!symbol) return [file, null];
      const names = checker
        .getExportsOfModule(symbol)
        .filter((s) => {
          // `export type { Foo }` of a class: its target is a value, this export is not.
          if (s.declarations?.some((d) => ts.isTypeOnlyImportOrExportDeclaration(d))) return false;
          const target = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
          // An alias the checker cannot follow is reported as a value, so it shows up as a
          // difference instead of passing unseen.
          return checker.isUnknownSymbol(target) || (target.flags & ts.SymbolFlags.Value) !== 0;
        })
        .map((s) => s.name);
      return [file, names.sort()];
    }),
  );
}

/** One line per difference between `runtime` and `declared` (empty when they agree). */
export function compareNames(runtime, declared) {
  const missing = runtime.filter((n) => !declared.includes(n));
  const absent = declared.filter((n) => !runtime.includes(n));
  return [
    ...(missing.length ? [`in the dist, not in the .d.ts: ${missing.join(", ")}`] : []),
    ...(absent.length ? [`in the .d.ts, not in the dist: ${absent.join(", ")}`] : []),
  ];
}

/** The bindings an app's barrel may `export *` next to `@comvi/core`. */
export const BARREL_BINDINGS = ["@comvi/react", "@comvi/vue", "@comvi/solid", "@comvi/svelte"];

/**
 * Clashes a barrel of core and a binding has on purpose: `@comvi/vue`'s `createI18n()` returns a
 * Vue plugin, not the core instance. Such a barrel names the one it means.
 */
export const BARREL_CLASHES = { "@comvi/vue": ["createI18n"] };

/**
 * Compiles `export * from "@comvi/core"; export * from "<binding>";` for each binding over the
 * built declarations; returns one line per diagnostic. A name both export as different
 * declarations is TS2308 in such a barrel; that is why the core's params type is
 * `CoreUntypedParams`, and each binding's own `UntypedParams`.
 */
export function barrelDiagnostics(bindings = BARREL_BINDINGS, root = ROOT) {
  const files = new Map(
    bindings.map((b) => [
      path.join(root, `__barrel-${b.split("/").pop()}.ts`).replaceAll("\\", "/"),
      `export * from "@comvi/core";\nexport * from "${b}";\n`,
    ]),
  );
  const options = {
    noEmit: true,
    strict: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = (f) => files.has(f) || fileExists(f);
  host.readFile = (f) => files.get(f) ?? readFile(f);
  host.getSourceFile = (f, ...rest) =>
    files.has(f)
      ? ts.createSourceFile(f, files.get(f), ts.ScriptTarget.ES2022)
      : getSourceFile(f, ...rest);
  const program = ts.createProgram([...files.keys()], options, host);
  return [...files.keys()].flatMap((f, i) =>
    ts
      .getPreEmitDiagnostics(program, program.getSourceFile(f))
      .filter(
        (d) =>
          d.code !== 2308 ||
          !(BARREL_CLASHES[bindings[i]] ?? []).some((n) =>
            ts.flattenDiagnosticMessageText(d.messageText, " ").includes(`member named '${n}'`),
          ),
      )
      .map(
        (d) =>
          `barrel core + ${bindings[i]}: TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`,
      ),
  );
}

/**
 * The core's user-facing types a framework app names (a key or its params type). One package per
 * app: a package that depends on `@comvi/core` hands them over from its root, so an app never
 * imports them from the core. A wrapper's `t` is the binding's own `UseI18n<NS>["t"]`, never the
 * core's `TranslateFn` (whose rich key renders the core's parts).
 */
export const CORE_USER_TYPES = ["KeysOf", "ParamsFor"];

/**
 * One line per published package in `pkgDirs` that depends on `@comvi/core` and whose root
 * declaration (`.`'s `types`) does not export every name of `names` (types count).
 */
export function rootTypeGaps(pkgDirs, names = CORE_USER_TYPES) {
  const jobs = [];
  for (const dir of pkgDirs) {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    if (manifest.private || !manifest.dependencies?.["@comvi/core"]) continue;
    const root = entriesOf(dir).find((e) => e.subpath === ".");
    if (!root) {
      jobs.push({ name: manifest.name, missing: "no root entry" });
      continue;
    }
    jobs.push({ name: manifest.name, file: path.join(dir, root.types) });
  }
  const files = jobs.filter((j) => j.file && fs.existsSync(j.file)).map((j) => j.file);
  const program = ts.createProgram(files, {
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
  });
  const checker = program.getTypeChecker();
  return jobs.flatMap(({ name, file, missing }) => {
    if (missing) return [`${name}: ${missing}`];
    const source = fs.existsSync(file) && program.getSourceFile(file);
    const symbol = source && checker.getSymbolAtLocation(source);
    if (!symbol) return [`${name}: ${file} did not load`];
    const have = new Set(checker.getExportsOfModule(symbol).map((s) => s.name));
    const gone = names.filter((n) => !have.has(n));
    return gone.length ? [`${name} root does not export the core's ${gone.join(", ")}`] : [];
  });
}

/** Checks `pkgDirs`; returns `{ failures, checked, skipped }`. */
/**
 * Development-only tombstones: names a package's development build exports, undeclared, only to
 * throw an error that names their new entry (`@comvi/next`'s root: the routing names that moved
 * to `@comvi/next/navigation`; `./navigation`: the opt-ins that moved to
 * `@comvi/next/navigation/extras`). Allowed under a `development` condition only; a production build
 * that exports one fails like any other undeclared name.
 */
export const DEV_TOMBSTONES = {
  "@comvi/next": {
    ".": [
      "CanonicalPath",
      "Link",
      "LocaleParams",
      "MapCookieRule",
      "useLocalizedRouter",
      "usePathname",
      "useSwitchLocalePath",
    ],
    "./navigation": ["CanonicalPath", "LocaleParams", "MapCookieRule"],
  },
};

export async function checkPackages(pkgDirs, tombstones = DEV_TOMBSTONES) {
  const failures = [];
  const skipped = [];
  const jobs = [];
  for (const dir of pkgDirs) {
    const name = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).name;
    for (const { subpath, types, targets, unreachable } of entriesOf(dir)) {
      for (const file of unreachable)
        failures.push(
          `${name} ${subpath}: ${file} is in the exports map, but no combination of conditions reaches it (a key above it matches first)`,
        );
      const typesFile = path.join(dir, types);
      const present = targets.filter((t) => fs.existsSync(path.join(dir, t.file)));
      if (!fs.existsSync(typesFile) || present.length < targets.length) {
        skipped.push(`${name} ${subpath}`);
        continue;
      }
      jobs.push({ name, subpath, typesFile, dir, targets });
    }
  }
  const declared = declaredValueNames([...new Set(jobs.map((j) => j.typesFile))]);
  let checked = 0;
  for (const { name, subpath, typesFile, dir, targets } of jobs) {
    const names = declared.get(typesFile);
    if (!names) {
      failures.push(`${name} ${subpath}: ${path.relative(dir, typesFile)} did not load`);
      continue;
    }
    // An entry with a `react-server` build (`@comvi/next`'s root) has two builds with different
    // names under ONE declaration file: each build's names must be declared, and every declared
    // value must be in at least one build.
    const split = targets.some((t) => t.condition.split(".").includes("react-server"));
    const union = new Set();
    for (const { condition, file } of targets) {
      checked++;
      const label = `${name} ${subpath} [${condition}] ${file}`;
      const runtime = await runtimeNames(path.join(dir, file));
      if (runtime.failure) failures.push(`${label}: ${runtime.failure}`);
      const dead = condition.split(".").includes("development")
        ? (tombstones[name]?.[subpath] ?? [])
        : [];
      if (dead.length) runtime.names = runtime.names.filter((n) => !dead.includes(n));
      if (!split) {
        for (const line of compareNames(runtime.names, names)) failures.push(`${label}: ${line}`);
        continue;
      }
      for (const n of runtime.names) union.add(n);
      const leak = runtime.names.filter((n) => !names.includes(n));
      if (leak.length) failures.push(`${label}: in the dist, not in the .d.ts: ${leak.join(", ")}`);
    }
    const none = names.filter((n) => split && !union.has(n));
    if (none.length)
      failures.push(`${name} ${subpath}: in the .d.ts, not in any build: ${none.join(", ")}`);
  }
  return { failures, checked, skipped };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { failures, checked, skipped } = await checkPackages(
    TYPED_PACKAGES.map((dir) => path.join(ROOT, "packages", dir)),
  );
  for (const entry of skipped) console.log(`check-export-names: no dist for ${entry}`);
  if (process.argv.includes("--require-dist") && skipped.length > 0) {
    console.error("check-export-names: FAIL — run `pnpm build` first");
    process.exit(1);
  }
  const built = ["core", ...BARREL_BINDINGS.map((b) => b.split("/").pop())].every((d) =>
    fs.existsSync(path.join(ROOT, "packages", d, "dist/index.d.ts")),
  );
  if (built) failures.push(...barrelDiagnostics());
  if (skipped.length === 0)
    failures.push(...rootTypeGaps(TYPED_PACKAGES.map((dir) => path.join(ROOT, "packages", dir))));
  else console.log("check-export-names: no dist for the barrel check");
  if (failures.length > 0) {
    for (const failure of failures) console.error(`check-export-names: FAIL ${failure}`);
    process.exit(1);
  }
  console.log(
    `check-export-names: ${checked} built entries match their declarations` +
      (built ? `; \`export *\` of core with each of ${BARREL_BINDINGS.join(", ")} compiles` : ""),
  );
}
