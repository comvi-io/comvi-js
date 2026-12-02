/**
 * Routing contract 5.3 in the route table (lot C1, design note C.1; the property gate's
 * `nuxtTable` is the model): a page `false` (outside i18n) is ONE route at its key path, not
 * cloned and not removed under `always`, case-sensitive, through the one translation into
 * vue-router syntax; a locale `false` gets no route of the page. Checked in the REAL
 * vue-router (5 and 4).
 */
import { describe, expect, it } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import {
  createMemoryHistory as createMemoryHistory4,
  createRouter as createRouter4,
} from "vue-router-4";
import { generateRoutes, type RouteOptions } from "../src/routes";
import type { PathnamesMap } from "../src/runtime/_vendor/locale-routing";

const LOCALES = ["en", "de", "uk"];

const scan = (): NuxtPage[] => [
  { name: "index", path: "/", file: "/app/pages/index.vue" },
  { name: "about", path: "/about", file: "/app/pages/about.vue" },
  { name: "admin", path: "/admin", file: "/app/pages/admin.vue" },
  { name: "admin-users", path: "/admin/users", file: "/app/pages/admin/users.vue" },
  { name: "ops-path", path: "/ops/:path(.*)*", file: "/app/pages/ops/[...path].vue" },
  { name: "blog-slug", path: "/blog/:slug()", file: "/app/pages/blog/[slug].vue" },
];

const MAP: PathnamesMap = {
  "/admin": false,
  "/ops/[...path]": false,
  "/about": { de: false, uk: "/pro-nas" },
  "/blog/[slug]": { de: "/artikel/[slug]" },
};

const generate = (o: Partial<RouteOptions> = {}, pages = scan()) => {
  const result = generateRoutes(
    pages,
    { pathnames: MAP, locales: LOCALES, defaultLocale: "en", localePrefix: "as-needed", ...o },
    {},
  );
  return { pages, ...result };
};

const records = (pages: NuxtPage[]): RouteRecordRaw[] =>
  pages.map(
    (p) =>
      ({
        path: p.path,
        name: p.name,
        component: {},
        ...((p.meta?.comvi as { key?: string } | undefined)?.key ? { sensitive: true } : {}),
        ...(p.children ? { children: records(p.children) } : {}),
      }) as RouteRecordRaw,
  );

function routerOf(pages: NuxtPage[], major: 4 | 5) {
  const router: { resolve(url: string): { name?: unknown; params: unknown; matched: unknown[] } } =
    major === 5
      ? createRouter({ history: createMemoryHistory(), routes: records(pages) })
      : (createRouter4({
          history: createMemoryHistory4(),
          routes: records(pages) as never,
        }) as never);
  return (url: string) => {
    const r = router.resolve(url);
    return r.matched.length
      ? { name: String(r.name), params: JSON.parse(JSON.stringify(r.params)) }
      : undefined;
  };
}

describe("5.3: a page outside i18n is ONE route at its key path", () => {
  it.each(["as-needed", "always"] as const)("%s: one record, not cloned, not removed", (mode) => {
    const { pages, tables } = generate({ localePrefix: mode });
    const admin = pages.filter((p) => p.file === "/app/pages/admin.vue");
    expect(admin.map((p) => [p.name, p.path])).toEqual([["admin", "/admin"]]);
    expect((admin[0]!.meta!.comvi as { key?: string }).key).toBe("/admin");
    expect(admin[0]!.meta!.comvi).toMatchObject({ src: "/admin", key: "/admin" });
    // Its route name names the page in the name table.
    expect(tables.names.filter(([, [source]]) => source === "admin")).toEqual([
      ["admin", ["admin", "/admin", "en"]],
    ]);
    // The catch-all section outside i18n: one record, the core's pattern.
    const ops = pages.filter((p) => p.file === "/app/pages/ops/[...path].vue");
    expect(ops.map((p) => p.path)).toEqual(["/ops/:path(.*)*"]);
  });

  it.each([5, 4] as const)(
    "vue-router %s: /admin is the page; no prefixed URL, no other case",
    (major) => {
      for (const mode of ["as-needed", "always"] as const) {
        const match = routerOf(generate({ localePrefix: mode }).pages, major);
        expect(match("/admin")).toEqual({ name: "admin", params: {} });
        expect(match("/de/admin")).toBeUndefined();
        expect(match("/en/admin")).toBeUndefined();
        expect(match("/ADMIN")).toBeUndefined();
        expect(match("/ops/a/b")).toEqual({ name: "ops-path", params: { path: ["a", "b"] } });
        expect(match("/de/ops/a")).toBeUndefined();
        // Deeper paths inherit nothing (2.5): /admin/users is an ordinary localized page.
        expect(match("/admin/users")?.name).toBe(mode === "always" ? undefined : "admin-users");
        expect(match("/de/admin/users")?.name).toBe("admin-users___de");
      }
    },
  );

  it.each([5, 4] as const)("vue-router %s: a locale `false` gets no route of the page", (major) => {
    const { pages } = generate();
    expect(pages.filter((p) => p.file === "/app/pages/about.vue").map((p) => p.name)).toEqual([
      "about",
      "about___uk",
    ]);
    const match = routerOf(pages, major);
    expect(match("/about")?.name).toBe("about");
    expect(match("/uk/pro-nas")?.name).toBe("about___uk");
    expect(match("/de/about")).toBeUndefined();
    expect(match("/de/ueber-uns")).toBeUndefined();
    // The default locale switched off: no unprefixed record either.
    const off = generateRoutes(
      scan(),
      {
        pathnames: { "/about": { en: false } },
        locales: LOCALES,
        defaultLocale: "en",
        localePrefix: "as-needed",
      },
      {},
    );
    expect(off.tables.names.filter(([, [s]]) => s === "about").map(([n]) => n)).toEqual([
      "about___de",
      "about___uk",
    ]);
  });

  it("a page `false` (wholly or in a locale) with child pages, or a nested page `false`: false_nested", () => {
    const nested = (): NuxtPage[] => [
      {
        name: "team",
        path: "/team",
        file: "/app/pages/team.vue",
        children: [{ name: "team-x", path: "x", file: "/app/pages/team/x.vue" }],
      },
    ];
    const run = (map: PathnamesMap) => {
      const pages = nested();
      generateRoutes(
        pages,
        { pathnames: map, locales: LOCALES, defaultLocale: "en", localePrefix: "as-needed" },
        {},
      );
      return { pages };
    };
    for (const map of [
      { "/team": false },
      { "/team": { de: false } },
      { "/team/x": false },
    ] as const)
      expect(() => run(map as unknown as PathnamesMap)).toThrow(
        expect.objectContaining({ code: "false_nested" }),
      );
    // A nested page switched off in one locale is left out of that locale's parent only.
    const { pages } = run({ "/team/x": { de: false } });
    expect(pages.find((p) => p.name === "team___de")!.children).toEqual([]);
    expect(pages.find((p) => p.name === "team___uk")!.children!.map((c) => c.name)).toEqual([
      "team-x___uk",
    ]);
  });
});

describe("fix S6/S7: a section out of i18n with a nested layout", () => {
  /** `pages/admin.vue` + `admin/index.vue` + `admin/users.vue`, as Nuxt scans them. */
  const nested = (): NuxtPage[] => [
    { name: "index", path: "/", file: "/app/pages/index.vue" },
    {
      path: "/admin",
      file: "/app/pages/admin.vue",
      children: [
        { name: "admin", path: "", file: "/app/pages/admin/index.vue" },
        { name: "admin-users", path: "users", file: "/app/pages/admin/users.vue" },
      ],
    },
  ];
  const run = (map: PathnamesMap, pages = nested()) => {
    generateRoutes(
      pages,
      { pathnames: map, locales: LOCALES, defaultLocale: "en", localePrefix: "as-needed" },
      {},
    );
    return pages;
  };
  const codeOf = (map: PathnamesMap) => {
    try {
      run(map);
    } catch (e) {
      return [(e as { code?: string }).code, (e as Error).message];
    }
  };

  it.each([5, 4] as const)(
    "every page of the subtree false: one unprefixed subtree (vue-router %s)",
    (major) => {
      const pages = run({ "/admin": false, "/admin/users": false });
      expect(pages.map((p) => p.path)).toEqual(["/admin", "/", "/de", "/uk"]);
      const admin = pages[0]!;
      expect((admin.meta!.comvi as { key?: string }).key).toBe("/admin");
      expect(admin.children!.map((c) => [c.name, c.path])).toEqual([
        ["admin", "/admin"],
        ["admin-users", "/admin/users"],
      ]);
      const match = routerOf(pages, major);
      expect(match("/admin")?.name).toBe("admin");
      expect(match("/admin/users")?.name).toBe("admin-users");
      expect(match("/de/admin/users")).toBeUndefined();
    },
  );

  it("a mixed subtree stays false_nested and says so", () => {
    for (const map of [{ "/admin": false }, { "/admin/users": false }] as PathnamesMap[]) {
      const [code, message] = codeOf(map)!;
      expect(code).toBe("false_nested");
      expect(message).toContain("List every page under");
    }
  });

  it("a page with children switched off in one locale: its own sentence", () => {
    const [code, message] = codeOf({ "/admin": { de: false } })!;
    expect(code).toBe("false_nested");
    expect(message).not.toContain("List every page under");
  });
});
