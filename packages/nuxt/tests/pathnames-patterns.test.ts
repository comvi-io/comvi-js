/**
 * Fix round 2, B-3: no generated route pattern uses a lookbehind (`(?<`): Safari before 16.4
 * cannot compile one, and vue-router compiles every record with `new RegExp` in
 * `createRouter`, so such an app would never hydrate there. The test walks the generated table
 * of the fixtures (paths and aliases, children included), and checks the root tail's values on
 * real vue-router 4 and 5.
 */
import { describe, expect, it } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter } from "vue-router";
import {
  createMemoryHistory as createMemoryHistory4,
  createRouter as createRouter4,
} from "vue-router-4";
import { generateRoutes } from "../src/routes";

const SCAN = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
  { name: "blog-slug", path: "/blog/:slug()" },
  { name: "section-help", path: "/:section()/help" },
  { name: "opt", path: "/:o?/x" },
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
