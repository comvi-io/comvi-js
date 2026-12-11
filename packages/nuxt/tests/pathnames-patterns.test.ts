/**
 * Fix round 2, B-3: no generated route pattern uses a lookbehind (`(?<`): Safari before 16.4
 * cannot compile one, and vue-router compiles every record with `new RegExp` in
 * `createRouter`, so such an app would never hydrate there. The test walks the generated table
 * of the fixtures (paths and aliases, children included), and checks the root tail's values on
 * real vue-router 4 and 5.
 *
 * Review R2b, B1: every record of the generated tables, in every mode, matches in linear work
 * on real vue-router 4 and 5 (counted, paths up to 4,000 segments), and the module writes the
 * root catch-all with the core's own `catchAllPattern`, the function the property gate checks.
 */
import { PREFIX_AND_DEFAULT } from "./modes";
import { describe, expect, it } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter } from "vue-router";
import {
  createMemoryHistory as createMemoryHistory4,
  createRouter as createRouter4,
} from "vue-router-4";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createRouterMatcher, START_LOCATION } from "vue-router";
import {
  createRouterMatcher as createRouterMatcher4,
  START_LOCATION as START_LOCATION4,
} from "vue-router-4";
import { linearWork, routePatterns } from "@comvi/test-utils/regexSteps";
import { generateRoutes } from "../src/routes";
import { catchAllPattern, type LocalePrefixMode } from "../src/runtime/_vendor/locale-routing";

const SCAN = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
  { name: "blog-slug", path: "/blog/:slug()" },
  { name: "section-help", path: "/:section()/help" },
  { name: "slug", path: "/:slug(.*)*" },
  { name: "team", path: "/team", children: [{ name: "team-m", path: ":m()" }] },
];
const MAP = { "/about": { de: "/ueber-uns" }, "/blog/[slug]": { de: "/artikel/[slug]" } };

const tables = () =>
  (["as-needed", "always"] as const).map((localePrefix) => {
    const pages = SCAN();
    generateRoutes(
      pages,
      { pathnames: MAP, locales: ["en", "de"], defaultLocale: "en", localePrefix },
      {},
    );
    return pages;
  });

const patterns = (pages: NuxtPage[]): string[] =>
  pages.flatMap((p) => [
    p.path,
    ...[p.alias ?? []].flat().filter((a): a is string => typeof a === "string"),
    ...patterns(p.children ?? []),
  ]);

describe("generated route patterns (B-3)", () => {
  it("walks the generated tables", () => {
    expect(tables().flatMap(patterns).length).toBeGreaterThan(20);
  });

  it("no pattern has a lookbehind", () => {
    for (const path of tables().flatMap(patterns)) expect(path, path).not.toContain("(?<");
  });

  it.each([5, 4] as const)(
    "vue-router %d: the unprefixed root tail's values and stringify",
    (major) => {
      const pages = tables()[0]!;
      const routes = pages.map((p) => ({ path: p.path, name: p.name, component: {} }));
      const router =
        major === 5
          ? createRouter({ history: createMemoryHistory(), routes })
          : (createRouter4({
              history: createMemoryHistory4(),
              routes: routes as never,
            }) as never as ReturnType<typeof createRouter>);
      const at = (url: string) => {
        const r = router.resolve(url);
        return [r.name, JSON.stringify(r.params)];
      };
      expect(at("/y")).toEqual(["slug", '{"slug":["y"]}']);
      expect(at("/x/y/")).toEqual(["slug", '{"slug":["x","y"]}']);
      expect(at("/x/de/y")).toEqual(["slug", '{"slug":["x","de","y"]}']);
      expect(at("/den/a")).toEqual(["slug", '{"slug":["den","a"]}']);
      expect(at("/DE/x")[0]).not.toBe("slug");
      expect(at("/dE/x/y")[0]).not.toBe("slug");
      expect(at("/de/x/y")).toEqual(["slug___de", '{"slug":["x","y"]}']);
      expect(
        router.resolve({ name: "slug", params: { slug: ["a b", "c/d", "de"] } }).fullPath,
      ).toBe("/a%20b/c%2Fd/de");
    },
  );
});

describe("linear matching of every generated record (R2b B1)", () => {
  const MODES: LocalePrefixMode[] = ["as-needed", PREFIX_AND_DEFAULT, "never", "always"];
  // The root catch-all twice: outside the map (the fixture's `slug`) and as a key of the map.
  // (a configuration the module rejects, e.g. the page outside the map under `never`, has no table)
  const tables = (map: object, scan: () => NuxtPage[]) =>
    MODES.flatMap((localePrefix) => {
      const pages = scan();
      try {
        generateRoutes(
          pages,
          { pathnames: map as never, locales: ["en", "de"], defaultLocale: "en", localePrefix },
          {},
        );
      } catch {
        return [];
      }
      return [[localePrefix, pages] as const];
    });
  const all = [
    ...tables(MAP, SCAN),
    ...tables({ ...MAP, "/[...slug]": {} }, SCAN),
    ...tables({ "/[...slug]": { de: "/[...slug]" }, "/[section]/help": {} }, () =>
      SCAN().filter((p) => p.name !== "team"),
    ),
  ];
  const records = (pages: NuxtPage[]): object[] =>
    pages.map((p) => ({
      path: p.path,
      name: p.name,
      component: {},
      ...((p.meta?.comvi as { key?: string } | undefined)?.key ? { sensitive: true } : {}),
      ...(p.children ? { children: records(p.children) } : {}),
    }));

  it("the unprefixed root catch-all is the core's pattern, in every mode with an unprefixed table", () => {
    for (const mode of ["as-needed", PREFIX_AND_DEFAULT, "never"])
      expect(
        all.some(([m, pages]) => m === mode && pages.some((p) => p.path.startsWith("/:slug((?!"))),
        mode,
      ).toBe(true);
    const [, pages] = all.find(([mode]) => mode === "as-needed")!;
    expect(pages.find((p) => p.name === "slug")!.path).toBe(
      "/:slug" + catchAllPattern("/[...slug]", ["en", "de"]),
    );
    expect(pages.find((p) => p.name === "slug___de")!.path).toBe(
      "/de/:slug" + catchAllPattern("/[...slug]"),
    );
  });

  // (work is counted, not timed; the budget only keeps a loaded machine from cutting it short)
  it(
    "counted work grows linearly with the path, on vue-router 5 and 4",
    { timeout: 60_000 },
    () => {
      const patterns = new Map<string, ReturnType<typeof routePatterns>[number]>();
      for (const [, pages] of all)
        for (const p of [
          ...routePatterns("5", createRouterMatcher(records(pages) as never, {}), START_LOCATION),
          ...routePatterns("4", createRouterMatcher4(records(pages) as never, {}), START_LOCATION4),
        ])
          patterns.set(p.id, p);
      const report = linearWork(patterns.values(), [500, 1000, 2000, 4000]);
      expect(report.failures, report.failures.join("\n")).toEqual([]);
      // every mode with an unprefixed table has its root catch-all, on both routers
      expect(report.rootTails, JSON.stringify(report)).toBeGreaterThanOrEqual(2);
      expect(report.patterns, JSON.stringify(report)).toBeGreaterThan(40);
    },
  );
});

describe("no RegExp is built from configuration (R2b S6)", () => {
  // Every source file of the module, its runtime and the vendored routing core. The only
  // patterns built from configuration are vue-router path patterns (`localeFreeSegment`,
  // `catchAllPattern`), from locale codes and custom prefixes the option checks have already
  // limited to letters, digits and inner `-` `_` `.` (`locale_chars`, `prefix_value`), each
  // letter written as a class and `.` escaped; nothing calls the RegExp constructor.
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? files(join(dir, e.name))
        : e.name.endsWith(".ts")
          ? [join(dir, e.name)]
          : [],
    );
  const sources = files(join(__dirname, "../src"));

  it("walks the sources", () => {
    expect(sources.length).toBeGreaterThan(20);
    expect(sources.some((f) => f.endsWith("_vendor/pathnames.ts"))).toBe(true);
  });

  it("no source calls the RegExp constructor", () => {
    for (const file of sources)
      expect(readFileSync(file, "utf8"), file).not.toMatch(/\bRegExp\s*\(/);
  });
});
