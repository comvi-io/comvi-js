/**
 * One package: an app imports everything from the `@comvi/next` root (lot 0a, COM-220), and the
 * routing-aware client APIs from `./navigation`, its opt-ins from `./navigation/extras`. The other entries are for code that runs
 * elsewhere: `./middleware`, `./proxy` (the Edge / proxy layer) and `./plugin` (next.config), and
 * `./routing-data`, the specifier `withComvi()` aliases to the app's generated routing, and the
 * internal `./routing-core` pair (the browser routing core `withComvi()` picks). Read from
 * the package's own `exports` map and the BUILT entries, never from a list of names:
 *
 * - the entries are exactly the root, `./navigation`, `./navigation/extras` and those six;
 * - the root's one `types` target declares exactly what its builds export, and EACH build
 *   exports every declared value but the ones only the other build has: the hooks and `<T>`
 *   (default build only) and `createGetI18n` (`react-server` build only). A shared export
 *   missing from one build fails;
 * - the development twin of each build exports what the production one does, and the root's
 *   also the tombstones of the names `./navigation` exports (they throw where to import from);
 *   the production root has none of them;
 * - under each of the four condition combinations an app's bundler or Node uses (react-server
 *   or not, development or not) the map RESOLVES — first matching key, in its order — to a build
 *   of its own that exports that build's contract (lot 0e: a `default` above `development`
 *   would silently give RSC development the production build);
 * - the public names an app imports are pinned here, apart from the declarations, so a name
 *   deleted from the builds and the declarations together fails too.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const require = createRequire(path.join(ROOT, "package.json"));
const ts = require("typescript") as typeof import("typescript");

/** Entries for code that runs in another environment: not part of the app's root. */
const OTHER_ENVIRONMENT = new Set([
  "./middleware",
  "./proxy",
  "./plugin",
  "./routing-data",
  // INTERNAL (no public API, undocumented): the browser routing core's map seam, which
  // `withComvi()` aliases to `./routing-core/prefix` in the browser build of a routing without
  // `pathnames` (`src/types/routing-core.d.ts`)
  "./routing-core",
  "./routing-core/prefix",
]);
/** The routing-aware client APIs: `./navigation`'s, a development tombstone in the root. */
const NAVIGATION = [
  "I18nProvider",
  "Link",
  "useLocalizedRouter",
  "usePathname",
  "useSwitchLocalePath",
];
/**
 * The opt-ins: `./navigation/extras`'s, a development tombstone in `./navigation` (a webpack
 * build follows every re-export of its server barrel, so they cannot live there).
 */
const EXTRAS = ["LocaleParams", "MapCookieRule"];
/** The root's: `./navigation`'s names but the routed provider, and the opt-ins. */
const TOMBSTONES = [...NAVIGATION.filter((n) => n !== "I18nProvider"), ...EXTRAS].sort();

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

/**
 * The names a built preserved-module ESM file exports (its `export { … }` lists, and what an
 * `export * from` re-exports).
 */
const runtime = (rel: string): string[] => {
  const src = fs.readFileSync(file(rel), "utf8");
  const names = new Set<string>();
  for (const m of src.matchAll(/^export\s*\*\s*from\s*"(\.[^"]+)"/gm))
    for (const n of runtime(path.join(path.dirname(rel), m[1]))) names.add(n);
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

/** One program for the three entries' declarations: each program parses React's and Next's types. */
const program = ts.createProgram(
  [".", "./navigation", "./navigation/extras"].map((e) => file(targets(pkg.exports[e]).types)),
  { strict: true, noEmit: true, skipLibCheck: true },
);
const checker = program.getTypeChecker();

/** What a declaration file exports: `{ all, values }`, by name. */
const declared = (rel: string) => {
  const sym = checker.getSymbolAtLocation(program.getSourceFile(file(rel))!)!;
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
 * Each build's contract. Server-only: `createGetI18n`, which reads the request, and
 * `createRedirect`, Next's server `redirect` — the default build lacks them. Client-only: the
 * hooks (`use…`, by rule) and `<T>`, which renders through one — the server build has every one
 * of them too, as a stub that throws what to do (release review R, B8), so it has every value.
 */
const CLIENT_ONLY = (n: string) => /^use[A-Z]/.test(n) || n === "T";
const SERVER_ONLY = new Set(["createGetI18n", "createRedirect"]);
const contract = {
  "react-server": rootTypes.values,
  default: rootTypes.values.filter((n) => !SERVER_ONLY.has(n)),
};

/**
 * The file `node` resolves to under `active`, as Node and the bundlers resolve: the FIRST key in
 * the map's order that is active (`default` always is, `types` never).
 */
const resolve = (node: unknown, active: Set<string>): string | undefined => {
  if (typeof node === "string") return node;
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === "types" || (k !== "default" && !active.has(k))) continue;
    const f = resolve(v, active);
    if (f !== undefined) return f;
  }
  return undefined;
};
const COMBINATIONS: [string, string[]][] = [
  ["react-server + development", ["react-server", "development", "import"]],
  ["react-server", ["react-server", "import"]],
  ["development", ["development", "import"]],
  ["production", ["import"]],
];

/** The values an app imports from the root, pinned apart from the declarations. */
const PINNED = {
  both: [
    "I18nClientOptions",
    "I18nProvider",
    "api",
    "cdn",
    "createCatalogStore",
    "createGetPathname",
    "createI18n",
    "defineRouting",
    "detect",
    "devtools",
    "displayName",
    "domains",
    "formatCurrency",
    "formatDate",
    "formatDateRange",
    "formatList",
    "formatNumber",
    "formatRelativeTime",
    "getAlternates",
    "hasLocale",
    "negotiate",
    "persist",
  ],
  client: ["T", "useFormat", "useI18n", "useLocale"],
  server: ["createGetI18n", "createRedirect"],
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

  it("has exactly nine entries: the root, ./navigation, ./navigation/extras, ./middleware, ./proxy, ./plugin, ./routing-data and the two internal ./routing-core entries", () => {
    expect(Object.keys(pkg.exports).sort()).toEqual(
      [".", "./navigation", "./navigation/extras", ...OTHER_ENVIRONMENT].sort(),
    );
  });

  it("declares exactly the values its builds export, the development tombstones apart", () => {
    expect(rootTypes.values).toEqual(rootRuntime.filter((n) => !TOMBSTONES.includes(n)));
  });

  it.each(["react-server.default", "react-server.development", "default", "development"])(
    "the %s build exports exactly its contract",
    (cond) => {
      const want = cond.startsWith("react-server") ? contract["react-server"] : contract.default;
      const dev = cond.endsWith("development") ? TOMBSTONES : [];
      expect(runtime(root[cond]), cond).toEqual([...want, ...dev].sort());
    },
  );

  it("the condition split is real: the server build has the server-only names, both the client-only ones", () => {
    expect(contract.default.filter((n) => CLIENT_ONLY(n)).length).toBeGreaterThan(0);
    expect(contract["react-server"].filter((n) => CLIENT_ONLY(n))).toEqual(
      contract.default.filter((n) => CLIENT_ONLY(n)),
    );
    expect(contract["react-server"].filter((n) => SERVER_ONLY.has(n))).toEqual([...SERVER_ONLY]);
  });

  it.each(COMBINATIONS)(
    "under %s the map resolves to a build of its own, which exports exactly its contract",
    (_, conds) => {
      const files = COMBINATIONS.map(([, c]) => resolve(pkg.exports["."], new Set(c)));
      // Four combinations, four builds: none shadowed by a key above it.
      expect(new Set(files).size).toBe(4);
      const f = resolve(pkg.exports["."], new Set(conds))!;
      const want = conds.includes("react-server") ? contract["react-server"] : contract.default;
      const dev = conds.includes("development") ? TOMBSTONES : [];
      expect(runtime(f)).toEqual([...want, ...dev].sort());
    },
  );

  it("exports the pinned public names: the shared ones from both builds, each build its own", () => {
    expect(contract.default).toEqual([...PINNED.both, ...PINNED.client].sort());
    expect(contract["react-server"]).toEqual(
      [...PINNED.both, ...PINNED.client, ...PINNED.server].sort(),
    );
  });

  it("each development build exports what its production build does, and the tombstones", () => {
    expect(runtime(root.development)).toEqual([...runtime(root.default), ...TOMBSTONES].sort());
    expect(runtime(root["react-server.development"])).toEqual(
      [...runtime(root["react-server.default"]), ...TOMBSTONES].sort(),
    );
  });

  it("the production builds have no tombstone, nor a module of them", () => {
    for (const cond of ["default", "react-server.default"]) {
      expect(
        runtime(root[cond]).filter((n) => TOMBSTONES.includes(n)),
        cond,
      ).toEqual([]);
      expect(fs.readFileSync(file(root[cond]), "utf8"), cond).not.toContain("tombstones");
    }
  });
});

describe("@comvi/next/navigation", () => {
  const nav = targets(pkg.exports["./navigation"]);

  it("has the root's conditions: a types target, react-server and default builds, each with a development twin", () => {
    expect(Object.keys(nav).sort()).toEqual(Object.keys(root).sort());
  });

  it("declares exactly the routing-aware client APIs, no opt-in", () => {
    expect(declared(nav.types).values).toEqual(NAVIGATION);
  });

  it.each(COMBINATIONS)(
    "under %s it resolves to a build of its own exporting all of them, and in development the opt-ins' tombstones",
    (_, conds) => {
      const files = COMBINATIONS.map(([, c]) => resolve(pkg.exports["./navigation"], new Set(c)));
      expect(new Set(files).size).toBe(4);
      const dev = conds.includes("development") ? EXTRAS : [];
      expect(runtime(resolve(pkg.exports["./navigation"], new Set(conds))!)).toEqual(
        [...NAVIGATION, ...dev].sort(),
      );
    },
  );

  it("the production builds have no tombstone, nor a module of them", () => {
    for (const cond of ["default", "react-server.default"]) {
      expect(
        runtime(nav[cond]).filter((n) => EXTRAS.includes(n)),
        cond,
      ).toEqual([]);
      expect(fs.readFileSync(file(nav[cond]), "utf8"), cond).not.toMatch(/tombstones/i);
    }
  });
});

describe("@comvi/next/navigation/extras", () => {
  const extras = targets(pkg.exports["./navigation/extras"]);

  it("has the root's conditions: a types target, react-server and default builds, each with a development twin", () => {
    expect(Object.keys(extras).sort()).toEqual(Object.keys(root).sort());
  });

  it("declares exactly the opt-ins", () => {
    expect(declared(extras.types).values).toEqual(EXTRAS);
  });

  it.each(COMBINATIONS)("under %s it resolves to a build exporting the opt-ins", (_, conds) => {
    expect(runtime(resolve(pkg.exports["./navigation/extras"], new Set(conds))!)).toEqual(EXTRAS);
  });
});
