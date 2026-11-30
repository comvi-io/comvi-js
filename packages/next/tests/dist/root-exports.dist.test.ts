/**
 * One package: an app imports everything from the `@comvi/next` root (lot 0a, COM-220). The
 * only other entries are for code that runs elsewhere: `./middleware`, `./proxy` (the Edge /
 * proxy layer) and `./plugin` (next.config). Read from the package's own `exports` map and the
 * BUILT entries, never from a list of names:
 *
 * - the public entries are exactly the root and those three;
 * - the root's one `types` target declares exactly what its builds export, and EACH build
 *   exports every declared value but the ones only the other build has: the hooks and `<T>`
 *   (default build only) and `createGetI18n` (`react-server` build only). A shared export
 *   missing from one build fails;
 * - the development twin of each build exports what the production one does.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const require = createRequire(path.join(ROOT, "package.json"));
const ts = require("typescript") as typeof import("typescript");

/** Entries for code that runs in another environment: not part of the app's root. */
const OTHER_ENVIRONMENT = new Set(["./middleware", "./proxy", "./plugin"]);

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as {
  exports: Record<string, unknown>;
};

/** Every file target of an export entry, by its condition path (`react-server.default`, …). */
const targets = (entry: unknown, at = ""): Record<string, string> => {
  if (typeof entry === "string") return { [at]: entry };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(entry as Record<string, unknown>))
    Object.assign(out, targets(v, at ? `${at}.${k}` : k));
  return out;
};

const file = (rel: string) => {
  const f = path.join(ROOT, rel);
  if (!fs.existsSync(f)) throw new Error(`${f} is missing — run \`pnpm build\``);
  return f;
};

/** The names a built preserved-module ESM file exports (its `export { … }` lists). */
const runtime = (rel: string): string[] => {
  const src = fs.readFileSync(file(rel), "utf8");
  const names = new Set<string>();
  for (const m of src.matchAll(/^export\s*\{([^}]*)\}/gm))
    for (const part of m[1].split(",")) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        ?.trim();
      if (name) names.add(name);
    }
  for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|class)\s+([\w$]+)/gm))
    names.add(m[1]);
  return [...names].sort();
};

/** What a declaration file exports: `{ all, values }`, by name. */
const declared = (rel: string) => {
  const f = file(rel);
  const program = ts.createProgram([f], { strict: true, noEmit: true, skipLibCheck: true });
  const checker = program.getTypeChecker();
  const sym = checker.getSymbolAtLocation(program.getSourceFile(f)!)!;
  const exports = checker.getExportsOfModule(sym);
  const isValue = (s: import("typescript").Symbol) => {
    const t = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
    return (t.flags & ts.SymbolFlags.Value) !== 0;
  };
  return {
    all: exports.map((s) => s.name).sort(),
    values: exports
      .filter(isValue)
      .map((s) => s.name)
      .sort(),
  };
};

const root = targets(pkg.exports["."]);
const rootFiles = Object.entries(root).filter(([k]) => k !== "types");
const rootRuntime = [...new Set(rootFiles.flatMap(([, f]) => runtime(f)))].sort();
const rootTypes = declared(root.types);

/**
 * Each build's contract: every value the root declares, but the ones only the other build
 * has. Client-only: the hooks (`use…`, by rule) and `<T>`, which renders through one. Server-only:
 * `createGetI18n`, which reads the request.
 */
const CLIENT_ONLY = (n: string) => /^use[A-Z]/.test(n) || n === "T";
const SERVER_ONLY = new Set(["createGetI18n"]);
const contract = {
  "react-server": rootTypes.values.filter((n) => !CLIENT_ONLY(n)),
  default: rootTypes.values.filter((n) => !SERVER_ONLY.has(n)),
};

describe("the @comvi/next root", () => {
  it("has a `types` target, a react-server build and a default build", () => {
    expect(Object.keys(root).sort()).toEqual(
      [
        "default",
        "development",
        "react-server.default",
        "react-server.development",
        "types",
      ].sort(),
    );
  });

  it("has exactly four public entries: the root, ./middleware, ./proxy and ./plugin", () => {
    expect(Object.keys(pkg.exports).sort()).toEqual([".", ...OTHER_ENVIRONMENT].sort());
  });

  it("declares exactly the values its builds export", () => {
    expect(rootTypes.values).toEqual(rootRuntime);
  });

  it.each(["react-server.default", "react-server.development", "default", "development"])(
    "the %s build exports exactly its contract",
    (cond) => {
      const want = cond.startsWith("react-server") ? contract["react-server"] : contract.default;
      expect(runtime(root[cond]), cond).toEqual(want);
    },
  );

  it("the condition split is real: each build has names the other lacks", () => {
    expect(contract.default.filter((n) => CLIENT_ONLY(n)).length).toBeGreaterThan(0);
    expect(contract["react-server"].filter((n) => SERVER_ONLY.has(n))).toEqual([
      ...SERVER_ONLY,
    ]);
  });

  it("each development build exports what its production build does", () => {
    expect(runtime(root.development)).toEqual(runtime(root.default));
    expect(runtime(root["react-server.development"])).toEqual(
      runtime(root["react-server.default"]),
    );
  });
});
