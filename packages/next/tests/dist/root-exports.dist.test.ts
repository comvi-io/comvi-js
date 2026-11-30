/**
 * One package: an app imports everything from the `@comvi/next` root (lot 0a, COM-220). The
 * only other entries are for code that runs elsewhere: `./middleware`, `./proxy` (the Edge /
 * proxy layer) and `./plugin` (next.config). Read from the package's own `exports` map and the
 * BUILT entries, never from a list of names:
 *
 * - every export of any other subpath is an export of the root;
 * - the root's one `types` target declares exactly what its builds export: a value it declares
 *   is in at least one build, and every build's export is declared;
 * - the `react-server` build exports no hook (`use…`), and the default build no server helper
 *   that exists only in the `react-server` one — the condition split is real;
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
const subpaths = Object.keys(pkg.exports).filter((k) => k !== "." && !OTHER_ENVIRONMENT.has(k));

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

  it.each(subpaths.length ? subpaths : ["(none)"])(
    "every export of the subpath %s is an export of the root",
    (sub) => {
      if (sub === "(none)") return;
      const t = targets(pkg.exports[sub]);
      for (const [cond, f] of Object.entries(t)) {
        if (cond === "types") {
          const missing = declared(f).all.filter((n) => !rootTypes.all.includes(n));
          expect(missing, `${sub} types`).toEqual([]);
        } else {
          const missing = runtime(f).filter((n) => !rootRuntime.includes(n));
          expect(missing, `${sub} ${cond}`).toEqual([]);
        }
      }
    },
  );

  it("declares exactly the values its builds export", () => {
    expect(rootTypes.values).toEqual(rootRuntime);
  });

  it("the react-server build exports no hook; the default build no server-only helper", () => {
    const server = runtime(root["react-server.default"]);
    const client = runtime(root.default);
    expect(server.filter((n) => /^use[A-Z]/.test(n))).toEqual([]);
    expect(client.filter((n) => /^use[A-Z]/.test(n)).length).toBeGreaterThan(0);
    // Only in the server build: what needs the request (a server helper), never a client name.
    const serverOnly = server.filter((n) => !client.includes(n));
    expect(serverOnly.length).toBeGreaterThan(0);
    for (const n of serverOnly) expect(n).not.toMatch(/^use[A-Z]/);
  });

  it("each development build exports what its production build does", () => {
    expect(runtime(root.development)).toEqual(runtime(root.default));
    expect(runtime(root["react-server.development"])).toEqual(
      runtime(root["react-server.default"]),
    );
  });
});
