/**
 * The fix round of lot B-Nuxt (`.omc/handoffs/lotBXr-nuxt-fixes.md`), items A1–A9, B1–B5 and
 * C1 at the unit level: the generated table in a REAL vue-router (5 and 4), the route
 * middleware on what that router matched, and the composables.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import {
  createMemoryHistory as createMemoryHistory4,
  createRouter as createRouter4,
} from "vue-router-4";
import middleware from "../src/runtime/middleware/i18n.global";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { useLocaleHead } from "../src/runtime/composables/useLocaleHead";
import NuxtLinkLocale from "../src/runtime/components/NuxtLinkLocale";
import { switchPath } from "../src/runtime/utils/locale-path";
import { checkPageMeta, generateRoutes, type GenerateState } from "../src/routes";
import type { PathnamesMap } from "../src/runtime/_vendor/locale-routing";
import {
  endNavigation,
  fakeInstance,
  mockRuntimeConfig,
  resetMocks,
  setMockI18n,
  setMockRoute,
  setRouterOverride,
  setMockCookie,
  getMockCookieWrites,
} from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { useNuxtApp, useState } from "#app";
import { mount } from "@vue/test-utils";

const LOCALES = ["en", "de"];
const opts = (pathnames: PathnamesMap) =>
  ({ pathnames, locales: LOCALES, defaultLocale: "en", localePrefix: "as-needed" }) as const;

const records = (pages: NuxtPage[]): RouteRecordRaw[] =>
  pages.map(
    (p) =>
      ({
        path: p.path,
        name: p.name,
        component: {},
        meta: p.meta,
        ...(p.alias === undefined ? {} : { alias: p.alias }),
        ...(p.redirect === undefined ? {} : { redirect: p.redirect }),
        ...((p.meta?.comvi as { key?: string } | undefined)?.key ? { sensitive: true } : {}),
        ...(p.children ? { children: records(p.children) } : {}),
      }) as RouteRecordRaw,
  );

/** An app: the module's table for `pages` and `map`, a real router over it, the runtime data. */
function app(pages: NuxtPage[], map: PathnamesMap, major: 4 | 5 = 5) {
  const { map: effective, tables } = generateRoutes(pages, opts(map), {});
  setPathnames(structuredClone(effective), { unprefixed: ["en"], names: tables.names });
  const router =
    major === 5
      ? createRouter({ history: createMemoryHistory(), routes: records(pages) })
      : (createRouter4({
          history: createMemoryHistory4(),
          routes: records(pages) as never,
        }) as unknown as ReturnType<typeof createRouter>);
  setRouterOverride(router);
  return { router, pages, tables };
}

/** The middleware on the route the router matched for `url`, with its own `matched` list. */
async function visit(router: ReturnType<typeof createRouter>, url: string, start = "en") {
  setMockI18n(fakeInstance(start));
  const r = router.resolve(url);
  const result = (await middleware({
    name: r.name,
    path: r.path,
    fullPath: url,
    params: r.params as Record<string, string>,
    matched: r.matched,
    query: {},
  })) as { path?: string; aborted?: { statusCode: number } } | undefined;
  if (result === undefined) endNavigation();
  return result?.path !== undefined
    ? { redirect: result.path }
    : result?.aborted
      ? { status: result.aborted.statusCode }
      : { page: r.name === undefined ? undefined : String(r.name), params: { ...r.params } };
}

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = LOCALES;
  mockRuntimeConfig.public.comvi.localeObjects = {};
});
afterEach(() => setRouterOverride(null));

const BLOG: NuxtPage[] = [
  { name: "index", path: "/" },
  { name: "blog-slug", path: "/blog/:slug()" },
  { name: "blog-new", path: "/blog/new" },
];
const BLOG_MAP: PathnamesMap = {
  "/blog/[slug]": { de: "/artikel/[slug]" },
  "/blog/new": { de: "/artikel/neu" },
};

describe("A1: one page, whatever the spelling", () => {
  it.each([true, false])(
    "server %s: /de/artikel/%%6Eeu goes to the static page's URL",
    async (server) => {
      vi.stubGlobal("__COMVI_TEST_SERVER__", server);
      const { router } = app(structuredClone(BLOG), BLOG_MAP);
      // vue-router decodes %6E and matches the [slug] page with slug "neu"; the map's page is
      // the static one: the navigation goes to its URL.
      expect(router.resolve("/de/artikel/%6Eeu").name).toBe("blog-slug___de");
      expect(await visit(router, "/de/artikel/%6Eeu", "de")).toEqual({
        redirect: "/de/artikel/neu",
      });
      expect(await visit(router, "/de/artikel/neu", "de")).toEqual({
        page: "blog-new___de",
        params: {},
      });
    },
  );

  it("an encoded record and a readable alias across two segments: the mixed spelling goes to the page", async () => {
    vi.stubGlobal("__COMVI_TEST_SERVER__", false);
    const { router } = app(
      [
        { name: "index", path: "/" },
        { name: "a", path: "/a" },
        { name: "slug", path: "/:slug(.*)*" },
      ],
      { "/a": { de: "/über/öl" } },
    );
    expect(router.resolve("/de/über/%C3%B6l").name).toBe("slug___de");
    expect(await visit(router, "/de/über/%C3%B6l", "de")).toEqual({
      redirect: "/de/%C3%BCber/%C3%B6l",
    });
    expect(await visit(router, "/de/%C3%BCber/%C3%B6l", "de")).toEqual({
      page: "a___de",
      params: {},
    });
  });

  it("another page at the very URL the map gives: development throws, production renders the 404", async () => {
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    const { router, tables } = app(structuredClone(BLOG), BLOG_MAP);
    // A defect planted in the name table: the static page's route named as the [slug] page.
    const names: [string, [string, string, string]][] = tables.names.map(([n, e]) =>
      n === "blog-new___de" ? [n, ["blog-slug", "/blog/[slug]", "de"]] : [n, e],
    );
    setPathnames(structuredClone(BLOG_MAP), { unprefixed: ["en"], names });
    expect(await visit(router, "/de/artikel/neu", "de")).toEqual({ status: 404 });
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    await expect(visit(router, "/de/artikel/neu", "de")).rejects.toThrow(
      '[@comvi/nuxt] /de/artikel/neu matched the route "blog-new___de", but comvi.pathnames resolves it to "/blog/new".',
    );
  });
});

describe("A2: a locale prefix in another case never reaches an unprefixed dynamic record", () => {
  const PAGES = (): NuxtPage[] => [
    { name: "index", path: "/" },
    { name: "about", path: "/about" },
    { name: "help", path: "/help" },
    { name: "blog-slug", path: "/blog/:slug()" },
    { name: "section", path: "/:section()" },
    // a page outside the map that overlaps nothing of it: not listed, still locale-free
    { name: "deep", path: "/:id()/zz/qq" },
    // a root catch-all whose record redirects (record redirects run before guards)
    { name: "slug", path: "/:slug(.*)*", redirect: "/help" },
  ];
  const MAP: PathnamesMap = {
    "/about": { de: "/ueber" },
    "/blog/[slug]": { de: "/artikel/[slug]" },
  };

  it.each([5, 4] as const)("vue-router %d", async (major) => {
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    const { router } = app(PAGES(), MAP, major);
    for (const url of [
      "/DE",
      "/DE/",
      "/DE/artikel/hello",
      "/De/help",
      "/DE/ueber",
      "/DE/x",
      "/DE/zz/qq",
    ]) {
      const r = router.resolve(url);
      // No unprefixed dynamic record answers it (the catch-all's redirect included).
      expect([url, r.name, r.redirectedFrom?.fullPath]).not.toEqual(
        expect.arrayContaining(["section", "slug", "deep"]),
      );
      expect(
        r.matched.some((m) => ["section", "slug", "opt"].includes(String(m.name))),
        url,
      ).toBe(false);
    }
    expect(await visit(router, "/DE/artikel/hello")).toEqual({ redirect: "/de/artikel/hello" });
    expect(await visit(router, "/DE/ueber")).toEqual({ redirect: "/de/ueber" });
    expect(await visit(router, "/De/help")).toEqual({ redirect: "/de/help" });
    expect(await visit(router, "/DE")).toEqual({ redirect: "/de" });
    // An ordinary unprefixed value still reaches them.
    expect(router.resolve("/fr").name).toBe("section");
    expect(router.resolve("/fr/zz/qq").name).toBe("deep");
  });
});

describe("A2: a page outside the map with a dynamic first segment", () => {
  it.each([5, 4] as const)("vue-router %d: /DE/zz/qq reaches no unprefixed record", (major) => {
    const { router, pages } = app(
      [
        { name: "index", path: "/" },
        { name: "about", path: "/about" },
        { name: "deep", path: "/:id()/zz/qq" },
      ],
      { "/about": { de: "/ueber" } },
      major,
    );
    expect(pages.find((p) => p.name === "deep")!.meta!.comvi).not.toHaveProperty("key");
    expect(router.resolve("/DE/zz/qq").name).toBeUndefined();
    expect(router.resolve("/fr/zz/qq").name).toBe("deep");
  });
});

describe("A3: /de/ is the index page, with and without a map", () => {
  // Lot D2 (5.7): a slash alone is never a redirect: `/de/` is answered where it stands (it was
  // redirected to `/de` before `trailingSlash`); `trailingSlash` shapes the URLs the module makes.
  it("the root catch-all refuses an empty tail; the middleware answers /de/ where it stands", async () => {
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    const { router } = app(
      [
        { name: "index", path: "/" },
        { name: "about", path: "/about" },
        { name: "slug", path: "/:slug(.*)*" },
      ],
      { "/about": { de: "/ueber" } },
    );
    expect(router.resolve("/de/").name).toBe("index___de");
    expect(await visit(router, "/de/", "de")).toEqual({ page: "index___de", params: {} });
    // Without a map: the same rule.
    resetMocks();
    mockRuntimeConfig.public.comvi.locales = LOCALES;
    setMockI18n(fakeInstance("de"));
    const result = await middleware({
      path: "/de/",
      fullPath: "/de/",
      params: {},
      query: {},
    });
    expect(result).toBeUndefined();
  });
});

describe("A4: pages the module cannot convert or would list wrongly", () => {
  it("a page outside the map that differs only in case is listed, so the routers agree", async () => {
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    const { router } = app(
      [
        { name: "index", path: "/" },
        { name: "section-help", path: "/:section()/help" },
        { name: "support-HELP", path: "/support/HELP" },
      ],
      { "/[section]/help": { de: "/[section]/hilfe" } },
    );
    expect(await visit(router, "/support/help")).toEqual({
      page: "section-help",
      params: { section: "support" },
    });
    expect(await visit(router, "/support/HELP")).toEqual({ page: "support-HELP", params: {} });
  });
});

describe("A5: every alias of every page is checked", () => {
  it.each([
    [
      "a mapped page's alias on another page's URL",
      { name: "about", path: "/about", alias: "/blog/sale" },
    ],
    ["an alias on a mapped page's key", { name: "contact", path: "/contact", alias: "/about" }],
    [
      "an alias on a mapped page's localized path",
      { name: "contact", path: "/contact", alias: "/ueber" },
    ],
  ])("%s is a build error", (_, page) => {
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      ...structuredClone(BLOG).slice(1),
      ...(page.name === "about" ? [] : [{ name: "about", path: "/about" }]),
      page,
    ];
    expect(() =>
      generateRoutes(pages, opts({ ...BLOG_MAP, "/about": { de: "/ueber" } }), {}),
    ).toThrow(expect.objectContaining({ code: "alias_overlap" }));
  });

  it("a locale-prefixed alias is a build error, not cloned into every locale", () => {
    expect(() =>
      generateRoutes(
        [
          { name: "index", path: "/" },
          { name: "about", path: "/about", alias: "/de/legacy-about" },
        ],
        opts({ "/about": { de: "/ueber" } }),
        {},
      ),
    ).toThrow(expect.objectContaining({ code: "alias_locale" }));
  });
});

describe("A6: record redirects, followed through the router and the middleware", () => {
  const PAGES = (): NuxtPage[] => [
    { name: "index", path: "/" },
    { name: "about", path: "/about" },
    { name: "old", path: "/old", redirect: "about" },
    { name: "root", path: "/root", redirect: "/de?x=1#h" },
    { name: "evil", path: "/evil", redirect: "/de//evil.com" },
    { name: "legal-imprint", path: "/legal/imprint" },
    { name: "legal-old", path: "/legal/old", redirect: "imprint" },
  ];
  it.each([
    ["/de/old", "/de/ueber-uns"],
    ["/old", "/about"],
    ["/de/root", "/de?x=1#h"],
    ["/root", "/?x=1#h"],
    ["/de/evil", "/de/evil.com"],
    ["/de/legal/old", "/de/rechtliches/impressum"],
  ])("%s → %s", async (from, to) => {
    vi.stubGlobal("__COMVI_TEST_SERVER__", false);
    const { router } = app(PAGES(), {
      "/about": { de: "/ueber-uns" },
      "/legal/imprint": { de: "/rechtliches/impressum" },
    });
    await router.push(from);
    expect(router.currentRoute.value.fullPath).toBe(to);
    const done = await visit(
      router,
      router.currentRoute.value.path,
      from.startsWith("/de") ? "de" : "en",
    );
    expect(done).not.toHaveProperty("status");
  });
});

describe("A9: reruns", () => {
  it("a child a later pass adds under a generated parent is kept", () => {
    const state: GenerateState = {};
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      { name: "team", path: "/team", children: [] },
    ];
    const map = { "/team": { de: "/mannschaft" } };
    generateRoutes(pages, opts(map), state);
    for (const p of pages)
      if (p.name?.startsWith("team")) p.children!.push({ name: "team-x", path: "x" });
    generateRoutes(pages, opts(map), state);
    expect(
      pages.find((p) => p.name === "team___de")!.children!.map((c) => [c.name, c.path]),
    ).toEqual([["team-x___de", "/de/team/x"]]);
  });

  it("a source page with its own truthy meta.comvi is not taken for a generated record", () => {
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      { name: "a", path: "/a", meta: { comvi: { mine: true } } },
    ];
    generateRoutes(pages, opts({ "/a": { de: "/b" } }), {});
    expect(pages.map((p) => p.path)).toEqual(["/", "/a", "/de", "/de/b"]);
  });
});

describe("B1: a named target is built from the page's identity", () => {
  it.each([
    [
      { "/blog/[slug]": { de: "/artikel/[slug]" }, "/artikel/[id]": { de: "/produkt/[id]" } },
      [
        { name: "index", path: "/" },
        { name: "blog-slug", path: "/blog/:slug()" },
        { name: "artikel-id", path: "/artikel/:id()" },
      ],
      { name: "blog-slug", params: { slug: "x" } },
      "/de/artikel/x",
    ],
    [
      { "/a/[x]": { de: "/b/[x]" }, "/b/[x]": { de: "/a/[x]" } },
      [
        { name: "index", path: "/" },
        { name: "a-x", path: "/a/:x()" },
        { name: "b-x", path: "/b/:x()" },
      ],
      { name: "a-x", params: { x: "1" }, query: { q: "1" }, hash: "#h" },
      "/de/b/1?q=1#h",
    ],
  ] as const)("%j", (map, pages, target, expected) => {
    app(structuredClone(pages) as unknown as NuxtPage[], map as PathnamesMap);
    expect(useLocalePath()(target as never, "de")).toBe(expected);
  });
});

describe("B2: params are encoded once", () => {
  it.each([
    ["100%", "/blog/100%25"],
    ["%41", "/blog/%2541"],
    ["a/b", "/blog/a%2Fb"],
  ])("%s", (slug, expected) => {
    app(structuredClone(BLOG), BLOG_MAP);
    setMockRoute({
      name: "blog-slug___de",
      path: "/de/artikel/x",
      fullPath: "/de/artikel/x",
      params: { slug },
    });
    useState("i18n-locale", () => "de").value = "de";
    expect(useSwitchLocalePath()("en")).toBe("/en" + expected);
  });
});

describe("B2: rest params are encoded once, per element", () => {
  it("a catch-all", () => {
    app(
      [
        { name: "index", path: "/" },
        { name: "docs-path", path: "/docs/:path(.*)*" },
      ],
      { "/docs/[...path]": { de: "/doku/[...path]" } },
    );
    setMockRoute({
      name: "docs-path___de",
      path: "/de/doku/x",
      fullPath: "/de/doku/x",
      params: { path: ["100%", "%41", "a/b"] },
    });
    useState("i18n-locale", () => "de").value = "de";
    expect(useSwitchLocalePath()("en")).toBe("/en/docs/100%25/%2541/a%2Fb");
  });
});

describe("B2: a trailing slash on a catch-all is no empty element", () => {
  it("/de/doku/a/ reads [a]", () => {
    app(
      [
        { name: "index", path: "/" },
        { name: "docs-path", path: "/docs/:path(.*)*" },
      ],
      { "/docs/[...path]": { de: "/doku/[...path]" } },
    );
    setMockRoute({
      name: "docs-path___de",
      path: "/de/doku/a/",
      fullPath: "/de/doku/a/",
      params: { path: ["a", ""] },
    });
    useState("i18n-locale", () => "de").value = "de";
    expect(useSwitchLocalePath()("en")).toBe("/en/docs/a/");
  });
});

describe("B3: a locale outside `locales` is never a raw prefix", () => {
  it.each(["", "/", "//x", "\\"])("switchPath %j", (locale) => {
    for (const mode of ["never", "as-needed"] as const)
      expect(
        new URL(
          switchPath("/about?x=1", locale, {
            locales: ["en", "de"],
            defaultLocale: "en",
            localePrefix: mode,
          }),
          "https://app.test",
        ).origin,
      ).toBe("https://app.test");
  });

  it.each(["", "/", "//x", "\\"])("%j", (locale) => {
    mockRuntimeConfig.public.comvi.localePrefix = "never";
    for (const href of [useLocalePath()("/about", locale)]) {
      expect(new URL(href, "https://app.test").origin).toBe("https://app.test");
    }
    // An unknown locale is no URL (review R3 k05): the link is inert, else same-origin.
    const wrapper = mount(NuxtLinkLocale, { props: { to: "/about", locale } });
    if (locale) {
      expect(wrapper.find("a").attributes("href")).toBeUndefined();
      expect(wrapper.find("a").attributes("aria-disabled")).toBe("true");
    } else {
      const to = wrapper.findComponent({ name: "NuxtLink" }).props("to") as string;
      expect(new URL(to, "https://app.test").origin).toBe("https://app.test");
    }
  });
});

describe("B4: a route named like an Object.prototype member", () => {
  it.each(["constructor", "__proto__", "toString"])("%s", (name) => {
    app(
      [
        { name: "index", path: "/" },
        { name, path: "/purchase" },
      ],
      { "/purchase": { de: "/kauf" } },
    );
    expect(useLocalePath()({ name }, "de")).toBe("/de/kauf");
  });
});

describe("B5: alternates never name another page", () => {
  const MAP: PathnamesMap = {
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/news": { de: "/artikel/neu" },
  };
  const PAGES = (): NuxtPage[] => [
    { name: "index", path: "/" },
    { name: "blog-slug", path: "/blog/:slug()" },
    { name: "news", path: "/news" },
  ];

  it("/blog/neu in English has no German alternate (that URL is /news's)", () => {
    app(PAGES(), MAP);
    setMockRoute({
      name: "blog-slug",
      path: "/blog/neu",
      fullPath: "/blog/neu",
      params: { slug: "neu" },
    });
    useState("i18n-locale", () => "en").value = "en";
    const head = useLocaleHead({ origin: "https://x.test" }).value as {
      link: Array<Record<string, string>>;
    };
    expect(head.link.map((l) => l.hreflang ?? l.rel)).toEqual(["canonical", "en", "x-default"]);
  });

  it('a switch to that locale is inert: switchLocalePath gives "", <NuxtLinkLocale> no link to /news', () => {
    app(PAGES(), MAP);
    setMockRoute({
      name: "blog-slug",
      path: "/blog/neu",
      fullPath: "/blog/neu",
      params: { slug: "neu" },
    });
    useState("i18n-locale", () => "en").value = "en";
    expect(useSwitchLocalePath()("de")).toBe("");
    expect(useLocalePath()({ name: "blog-slug", params: { slug: "neu" } }, "de")).toBe("");
    expect(useLocalePath()("/blog/neu", "de")).toBe("");
    const wrapper = mount(NuxtLinkLocale, {
      props: { to: "/blog/neu", locale: "de" },
      attrs: { onClick: () => {}, class: "x" },
      slots: { default: () => "Deutsch" },
    });
    expect(wrapper.findComponent({ name: "NuxtLink" }).exists()).toBe(false);
    const a = wrapper.find("a");
    expect([
      a.attributes("href"),
      a.attributes("aria-disabled"),
      a.attributes("role"),
      a.text(),
      a.classes(),
    ]).toEqual([undefined, "true", "link", "Deutsch", ["x"]]);
  });

  it("a switch to de that fails on /de/blog/neu answers /blog/neu (the render locale's fixed point)", async () => {
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    const { router } = app(PAGES(), MAP);
    setMockI18n({ ...fakeInstance("en"), setLocale: async () => {} });
    const r = router.resolve("/de/blog/neu");
    const result = (await middleware({
      name: r.name,
      path: r.path,
      fullPath: "/de/blog/neu",
      params: r.params as Record<string, string>,
      matched: r.matched,
      query: {},
    })) as { path: string };
    expect(result.path).toBe("/blog/neu");
  });
});

describe("C1: the identity rule knows aliases and malformed paths", () => {
  it("an alias of a mapped page, %FF and %ZZ pass in development", async () => {
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    const { router } = app(
      [
        { name: "index", path: "/" },
        { name: "about", path: "/about", alias: "/about-us" },
        ...structuredClone(BLOG).slice(1),
      ],
      { "/about": { de: "/ueber-uns" }, ...BLOG_MAP },
    );
    expect(await visit(router, "/de/about-us", "de")).toEqual({ page: "about___de", params: {} });
    expect((await visit(router, "/de/artikel/%FF", "de")).page).toBe("blog-slug___de");
    expect((await visit(router, "/de/artikel/%ZZ", "de")).page).toBe("blog-slug___de");
  });
});

describe("fix round 2, B-2: a non-final optional or catch-all segment beside the map", () => {
  it.each([
    ["/:opt?/faq", "[[opt]]/faq.vue"],
    ["/shop/:opt?/list", "shop/[[opt]]/list.vue"],
    ["/:x(.*)*/edit", "[...x]/edit.vue"],
  ])("%s (%s) is unsupported_page beside a map and a root catch-all", (path, file) => {
    expect(() =>
      generateRoutes(
        [
          { name: "index", path: "/" },
          { name: "about", path: "/about" },
          { name: "slug", path: "/:slug(.*)*" },
          { name: "odd", path, file: `/app/pages/${file}` },
        ],
        opts({ "/about": { de: "/ueber" } }),
        {},
      ),
    ).toThrow(expect.objectContaining({ code: "unsupported_page" }));
  });

  it.each([5, 4] as const)(
    "vue-router %d: such a page that overlaps nothing still works",
    (major) => {
      const { router } = app(
        [
          { name: "index", path: "/" },
          { name: "about", path: "/about" },
          { name: "odd", path: "/shop/:opt?/list" },
        ],
        { "/about": { de: "/ueber" } },
        major,
      );
      expect(router.resolve("/de/shop/x/list").name).toBe("odd___de");
      expect(router.resolve("/shop/list").name).toBe("odd");
    },
  );
});

describe("fix round 2, B-1: a direct entry is judged on the request as the browser sent it", () => {
  /** The server's run: Nuxt hands the router a DECODED path; the request line keeps the spelling. */
  async function serverVisit(
    router: ReturnType<typeof createRouter>,
    raw: string,
    decoded: string,
  ) {
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    setMockI18n(fakeInstance("de"));
    (useNuxtApp() as { ssrContext?: unknown }).ssrContext = {
      event: { node: { req: { url: raw } } },
    };
    const r = router.resolve(decoded);
    const result = (await middleware({
      name: r.name,
      path: r.path,
      fullPath: decoded,
      params: r.params as Record<string, string>,
      matched: r.matched,
      query: {},
    })) as { path?: string; external?: boolean } | undefined;
    if (result?.path) expect(result.external).toBe(true);
    return result?.path ?? null;
  }

  it.each([
    ["/de/artikel/%6Eeu", "/de/artikel/neu", "/de/artikel/neu"],
    ["/de/%61rtikel/hello", "/de/artikel/hello", "/de/artikel/hello"],
    ["/de/artikel/%6Eeu?x=1", "/de/artikel/neu?x=1", "/de/artikel/neu?x=1"],
  ])("%s → 307 %s", async (raw, decoded, location) => {
    const { router } = app(structuredClone(BLOG), BLOG_MAP);
    expect(await serverVisit(router, raw, decoded)).toBe(location);
  });

  it("review R2d S3: under app.baseURL the redirect keeps the base path", async () => {
    mockRuntimeConfig.app.baseURL = "/shop/";
    const { router } = app(structuredClone(BLOG), BLOG_MAP);
    expect(await serverVisit(router, "/shop/de/artikel/%6Eeu?x=1", "/de/artikel/neu?x=1")).toBe(
      "/shop/de/artikel/neu?x=1",
    );
    expect(await serverVisit(router, "/shop/de/artikel/neu", "/de/artikel/neu")).toBeNull();
  });

  it("review R3 x29: a request line that names ANOTHER page (a record redirect on the server) is no spelling of the route", async () => {
    const { router } = app(structuredClone(BLOG), BLOG_MAP);
    // the router redirected /de/artikel/neu to /de/artikel/hello inside the request: the page
    // renders (no redirect, no 404)
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    setMockI18n(fakeInstance("de"));
    (useNuxtApp() as { ssrContext?: unknown }).ssrContext = {
      event: { node: { req: { url: "/de/artikel/neu" } } },
    };
    const r = router.resolve("/de/artikel/hello");
    expect(
      await middleware({
        name: r.name,
        path: r.path,
        fullPath: "/de/artikel/hello",
        params: r.params as Record<string, string>,
        matched: r.matched,
        query: {},
      }),
    ).toBeUndefined();
  });

  it("the request as written is the page's URL: no redirect", async () => {
    const { router } = app(structuredClone(BLOG), BLOG_MAP);
    expect(await serverVisit(router, "/de/artikel/neu", "/de/artikel/neu")).toBeNull();
  });

  it("a server-side redirect of the router (another route than the request): the route's path", async () => {
    const { router } = app(structuredClone(BLOG), BLOG_MAP);
    expect(await serverVisit(router, "/de/old", "/de/artikel/neu")).toBeNull();
  });
});

describe("fix round 2, S-1: the page-meta check reads the top-level keys", () => {
  const META_DIR = join(__dirname, ".tmp-meta2");
  const page = (code: string) => {
    mkdirSync(META_DIR, { recursive: true });
    const file = join(META_DIR, `p${Math.random().toString(36).slice(2)}.vue`);
    writeFileSync(file, `<script setup lang="ts">\n${code}\n</script>\n`);
    return [{ name: "p", path: "/p", file }];
  };
  afterAll(() => rmSync(META_DIR, { recursive: true, force: true }));

  it.each([
    'definePageMeta({ layout: "wide", pageTransition: { name: "fade" } })',
    'definePageMeta({\n  // name: "old",\n  layout: "x",\n})',
    'definePageMeta({ layout: "a, name: b" })',
    "definePageMeta({ middleware: ['auth'], /* path: '/x' */ })",
  ])("no error: %s", (code) => expect(() => checkPageMeta(page(code))).not.toThrow());

  it.each([
    "const name = 'x'\ndefinePageMeta({ name })",
    'definePageMeta({ "name": "x" })',
    "definePageMeta({ 'path': '/x' })",
    "definePageMeta({ layout: 'x', alias: ['/y'] })",
    "definePageMeta({ redirect() { return '/' } })",
    "definePageMeta({ ...shared })",
  ])("page_meta: %s", (code) =>
    expect(() => checkPageMeta(page(code))).toThrow(expect.objectContaining({ code: "page_meta" })),
  );
});

describe("the page-meta check reads the real definePageMeta, not a commented-out one", () => {
  const META_DIR = join(__dirname, ".tmp-meta-comments");
  const file = (content: string, ext = "vue") => {
    mkdirSync(META_DIR, { recursive: true });
    const path = join(META_DIR, `p${Math.random().toString(36).slice(2)}.${ext}`);
    writeFileSync(path, content);
    return [{ name: "p", path: "/p", file: path }];
  };
  const script = (code: string) => file(`<script setup lang="ts">\n${code}\n</script>\n`);
  afterAll(() => rmSync(META_DIR, { recursive: true, force: true }));

  it.each([
    "// definePageMeta({ path: '/old' })",
    "/* definePageMeta({ name: 'old' }) */",
    "/*\n * definePageMeta({\n *   alias: ['/old'],\n * })\n */",
    "// definePageMeta({ path: '/old' })\ndefinePageMeta({ layout: 'x' })",
    "/* definePageMeta({ name: 'old' }) */\ndefinePageMeta({ layout: 'x' })",
    "  // definePageMeta({ path: '/old' })\r\ndefinePageMeta({ layout: 'x' })",
    "\t/* definePageMeta({\r * name: 'old' }) */\rdefinePageMeta({ layout: 'x' })",
  ])("no error, a commented-out call at the start of a line: %s", (code) =>
    expect(() => checkPageMeta(script(code))).not.toThrow(),
  );

  it.each([
    "// definePageMeta({ layout: 'x' })\ndefinePageMeta({ path: '/x' })",
    "/* definePageMeta({ layout: 'x' }) */ definePageMeta({ name: 'x' })",
    "definePageMeta({ path: '/x' })\n// definePageMeta({ layout: 'x' })",
    "const docs = import.meta.glob('./*.md')\ndefinePageMeta({ path: '/x' })",
    'const home = "https://example.com/"; definePageMeta({ alias: ["/y"] })',
    "const quote = /'/\ndefinePageMeta({ path: '/x' })",
    "const s = `a ${`//`} b`; definePageMeta({ redirect: '/' })",
    'const s = `${"`"} /*`; definePageMeta({ name: "x" })',
    'const s = `${ {}[0] ?? "`" }`; definePageMeta({ path: "/x" })',
    // A regular expression or JSX text before the call: neither opens a comment or a template.
    'const clean = (p) => p.replace(/\\/*$/, "")\ndefinePageMeta({ path: "/x" })',
    'const clean = (p) => p.replace(/^\\/*/, "")\ndefinePageMeta({ path: "/x" })',
    "const r = /[/*]/\ndefinePageMeta({ path: '/x' })",
    "const r = /a\\/*b/\ndefinePageMeta({ path: '/x' })",
    'const clean = (p) => p.replace(/\\/*$/, "")\ndefinePageMeta({ path: "/x" })\n/* a note */',
    "const tick = /`/\ndefinePageMeta({ path: '/x' })",
    "const fence = /```/\ndefinePageMeta({ path: '/x' })",
    "const s = `${a.replace(/{/g, '')}`\ndefinePageMeta({ path: '/x' })",
    "/^https?:\\/\\//.test(x); definePageMeta({ path: '/x' })",
    "/'/; definePageMeta({ path: '/x' })",
    "// a note\rdefinePageMeta({ path: '/x' })",
    "/* an unclosed note\ndefinePageMeta({ path: '/x' })",
    "const s = 'unclosed; definePageMeta({ path: '/x' })",
    "const s = `unclosed\ndefinePageMeta({ path: '/x' })",
  ])("page_meta: %s", (code) =>
    expect(() => checkPageMeta(script(code))).toThrow(
      expect.objectContaining({ code: "page_meta" }),
    ),
  );

  it.each([
    "const A = () => <p>a /* b</p>\ndefinePageMeta({ path: '/x' })",
    "const A = () => <p>a ` b</p>\ndefinePageMeta({ path: '/x' })",
    "const A = () => <a>http://x</a>; definePageMeta({ path: '/x' })",
  ])('page_meta, JSX text before the call (`lang="tsx"`): %s', (code) =>
    expect(() => checkPageMeta(file(`<script setup lang="tsx">\n${code}\n</script>\n`))).toThrow(
      expect.objectContaining({ code: "page_meta" }),
    ),
  );

  it("page_meta: a `generic` with `>` on the script tag, the call on the tag's line", () => {
    expect(() =>
      checkPageMeta(
        file(
          `<script setup lang="ts" generic="T extends A<B>">definePageMeta({ path: '/x' })\n</script>\n`,
        ),
      ),
    ).toThrow(expect.objectContaining({ code: "page_meta" }));
  });

  it.each([
    "/* a note */ // definePageMeta({ redirect: '/' })\ndefinePageMeta({ layout: 'x' })",
    "foo() // definePageMeta({ path: '/old' })\ndefinePageMeta({ layout: 'x' })",
    "foo() /* definePageMeta({ path: '/old' }) */\ndefinePageMeta({ layout: 'x' })",
  ])("page_meta, a comment that starts after code on its line is read (loud): %s", (code) =>
    expect(() => checkPageMeta(script(code))).toThrow(
      expect.objectContaining({ code: "page_meta" }),
    ),
  );

  it("page_meta, a call inside a string is read (loud)", () => {
    expect(() =>
      checkPageMeta(
        script(`const s = "definePageMeta({ path: '/old' })"\ndefinePageMeta({ layout: 'x' })`),
      ),
    ).toThrow(expect.objectContaining({ code: "page_meta" }));
  });

  it("a .vue file is read inside its script blocks: the template's text or an HTML comment is not read, and hides no call", () => {
    const template =
      "<template>\n  <!-- definePageMeta({ path: '/old' }) -->\n  <p>Don't /* go</p>\n</template>\n";
    expect(() =>
      checkPageMeta(
        file(`${template}<script setup>\ndefinePageMeta({ layout: 'x' })\n</script>\n`),
      ),
    ).not.toThrow();
    const text = "<template>\n  <p>Don't /* go ` here</p>\n</template>\n";
    expect(() =>
      checkPageMeta(file(`${text}<script setup>\ndefinePageMeta({ layout: 'x' })\n</script>\n`)),
    ).not.toThrow();
    expect(() =>
      checkPageMeta(file(`${text}<script setup>\ndefinePageMeta({ path: '/x' })\n</script>\n`)),
    ).toThrow(expect.objectContaining({ code: "page_meta" }));
  });

  it("a page outside a .vue file is read as code", () => {
    expect(() =>
      checkPageMeta(
        file("// definePageMeta({ path: '/old' })\ndefinePageMeta({ name: 'x' })\n", "tsx"),
      ),
    ).toThrow(expect.objectContaining({ code: "page_meta" }));
    expect(() => checkPageMeta(file("// definePageMeta({ path: '/old' })\n", "tsx"))).not.toThrow();
    expect(() =>
      checkPageMeta(
        file(
          "const clean = (p) => p.replace(/\\/*$/, '')\ndefinePageMeta({ path: '/x' })\n",
          "tsx",
        ),
      ),
    ).toThrow(expect.objectContaining({ code: "page_meta" }));
  });

  it.each([
    "const a = 1 // definePageMeta({ layout: 'x' })\ndefinePageMeta({ path: '/x' })",
    "const a = 1 /* definePageMeta({ layout: 'x' }) */\ndefinePageMeta({ path: '/x' })",
    `const hint = "definePageMeta({ layout: 'x' })"\ndefinePageMeta({ path: '/x' })`,
    "definePageMeta({ layout: 'x' })\ndefinePageMeta({ name: 'x' })",
  ])("page_meta, every call that is not commented out is read, not only the first: %s", (code) =>
    expect(() => checkPageMeta(script(code))).toThrow(
      expect.objectContaining({ code: "page_meta" }),
    ),
  );

  it.each([
    "<template>\n  <pre>definePageMeta({ layout: 'docs' })</pre>\n</template>\n",
    "<template>\n  <!-- definePageMeta({ layout: 'docs' }) -->\n</template>\n",
  ])("page_meta, a .vue template's call before the script hides no later call: %s", (template) =>
    expect(() =>
      checkPageMeta(file(`${template}<script setup>\ndefinePageMeta({ path: '/x' })\n</script>\n`)),
    ).toThrow(expect.objectContaining({ code: "page_meta" })),
  );

  it.each([
    "const meta = { path: '/x' }\ndefinePageMeta(meta)",
    "definePageMeta(makeMeta())",
    "definePageMeta ( shared )",
    "import { meta } from '~/meta'\ndefinePageMeta(meta)",
    "definePageMeta(<PageMeta>{ layout: 'x' })",
  ])("no error, a call passed no object literal contributes no keys: %s", (code) =>
    expect(() => checkPageMeta(script(code))).not.toThrow(),
  );

  const vue = (code: string) => `<script setup lang="ts">\n${code}\n</script>\n`;

  it.each([
    ["a comment between ( and {, block", vue("definePageMeta(/* the page */ { layout: 'x' })")],
    [
      "a comment between ( and {, line",
      vue("definePageMeta(\n  // the page\n  { layout: 'x' },\n)"),
    ],
    [
      "a mid-line comment after the call mentions the macro with a variable",
      vue("definePageMeta({ layout: 'x' })\nconst a = 1 // see definePageMeta(meta) in the docs"),
    ],
    [
      "a mid-line comment after the call mentions the macro with an object that has path",
      vue("definePageMeta({ layout: 'x' })\nconst a = 1 // not definePageMeta({ path: '/x' })"),
    ],
    [
      "template text after the script shows a sample with path",
      `${vue("definePageMeta({ layout: 'docs' })")}<template>\n  <pre>definePageMeta({ path: '/x' })</pre>\n</template>\n`,
    ],
    [
      "template prose after the script",
      `${vue("definePageMeta({ layout: 'docs' })")}<template>\n  <p>Call definePageMeta(options) in a page.</p>\n</template>\n`,
    ],
    [
      "template prose before the script",
      `<template>\n  <p>Call definePageMeta(options) in a page.</p>\n</template>\n${vue("definePageMeta({ layout: 'docs' })")}`,
    ],
    [
      "a string in the call's own value mentions the macro",
      vue("definePageMeta({ title: 'how definePageMeta(x) works' })"),
    ],
    [
      "a template string elsewhere mentions the macro",
      vue("definePageMeta({ layout: 'x' })\nconst s = `use definePageMeta(meta)`"),
    ],
    ["an imported constant", vue("import { meta } from '~/meta'\ndefinePageMeta(meta)")],
    ["an angle-bracket cast", vue("definePageMeta(<PageMeta>{ layout: 'x' })")],
    [
      "a helper whose name ends with the macro's",
      vue("definePageMeta({ layout: 'x' })\nconst m = _definePageMeta(a)"),
    ],
    [
      "a member call obj.definePageMeta(x)",
      vue("definePageMeta({ layout: 'x' })\nhelpers.definePageMeta(a)"),
    ],
    [
      "a multi-line block comment that starts after code mentions the macro",
      vue("definePageMeta({ layout: 'x' })\nconst a = 1 /* see\n definePageMeta(meta)\n*/"),
    ],
    [
      "an HTML comment mentions the macro",
      `<template>\n  <!-- TODO definePageMeta(meta) -->\n  <div/>\n</template>\n${vue("definePageMeta({ layout: 'x' })")}`,
    ],
    [
      "a string mentions definePageMeta(...)",
      vue("definePageMeta({ layout: 'x' })\nconst hint = 'definePageMeta(...) is a macro'"),
    ],
  ])("no error, a page that sets no route field builds: %s", (_, content) =>
    expect(() => checkPageMeta(file(content))).not.toThrow(),
  );

  it("no error: a .tsx page whose JSX text mentions the macro", () => {
    expect(() =>
      checkPageMeta(
        file(
          "export default defineComponent({ setup() { definePageMeta({ layout: 'x' }); return () => <p>definePageMeta(meta)</p> } })",
          "tsx",
        ),
      ),
    ).not.toThrow();
  });

  it.each([
    "definePageMeta(/* the page */ { path: '/x' })",
    "definePageMeta(\n  // the page\n  { name: 'x' },\n)",
    "const hint = 'definePageMeta(meta)'\ndefinePageMeta({ path: '/x' })",
    "// see definePageMeta(meta) below\nconst a = 1 // definePageMeta(meta)\ndefinePageMeta({ alias: ['/y'] })",
  ])("page_meta, a route field behind a comment or after a mention is read: %s", (code) =>
    expect(() => checkPageMeta(script(code))).toThrow(
      expect.objectContaining({ code: "page_meta" }),
    ),
  );

  it.each([
    "definePageMeta({ layout: 'x' })\nconst hint = \"definePageMeta({ middleware: 'y' })\"",
    "// definePageMeta(meta)\ndefinePageMeta({ layout: 'x' })",
    "/* definePageMeta(/* old */\ndefinePageMeta({ layout: 'x' })",
    "definePageMeta()",
    "definePageMeta(\n  {\n    layout: 'x',\n  },\n)",
  ])("no error: %s", (code) => expect(() => checkPageMeta(script(code))).not.toThrow());
});

describe("fix round 2, S-2: a literal alias beside a root dynamic page", () => {
  const PAGES = (alias: string | string[]): NuxtPage[] => [
    { name: "index", path: "/" },
    { name: "about", path: "/about" },
    { name: "blog-slug", path: "/blog/:slug()" },
    { name: "slug", path: "/:slug(.*)*" },
    { name: "old", path: "/old-about", alias },
  ];
  const MAP: PathnamesMap = {
    "/about": { de: "/ueber" },
    "/blog/[slug]": { de: "/artikel/[slug]" },
  };

  it.each([5, 4] as const)(
    "vue-router %d: accepted, the alias renders its page in every locale",
    async (major) => {
      vi.stubGlobal("__COMVI_TEST_SERVER__", true);
      const { router } = app(PAGES("/legacy-page"), MAP, major);
      expect(await visit(router, "/legacy-page")).toEqual({ page: "old", params: {} });
      expect(await visit(router, "/de/legacy-page", "de")).toEqual({
        page: "old___de",
        params: {},
      });
    },
  );

  it.each([
    ["another locale moves it", "/blog/sale"],
    ["a literal record", "/about"],
    ["a localized literal record", "/ueber"],
    ["with parameters", "/x/:id()"],
  ])("rejected: %s", (_, alias) => {
    expect(() => generateRoutes(PAGES(alias), opts(MAP), {})).toThrow(
      expect.objectContaining({ code: "alias_overlap" }),
    );
  });
});

describe("fix round 2, S-3: the inert <NuxtLinkLocale>", () => {
  const setupInert = () => {
    app(
      [
        { name: "index", path: "/" },
        { name: "blog-slug", path: "/blog/:slug()" },
        { name: "news", path: "/news" },
      ],
      { "/blog/[slug]": { de: "/artikel/[slug]" }, "/news": { de: "/artikel/neu" } },
    );
    useState("i18n-locale", () => "en").value = "en";
  };

  it("a custom slot gets NuxtLink's slot props, inert, and no wrapper", () => {
    setupInert();
    let props: Record<string, unknown> | undefined;
    const wrapper = mount(NuxtLinkLocale, {
      props: { to: "/blog/neu", locale: "de" },
      attrs: { custom: true },
      slots: {
        default: (p: Record<string, unknown>) => {
          props = p;
          return "x";
        },
      },
    });
    expect(wrapper.find("a").exists()).toBe(false);
    // NuxtLink's custom slot props (Nuxt 4.6.2 `getCustomSlotProps`: prefetch, prefetched and
    // shouldPrefetch added to 3.7.0's set), inert (fix round N2).
    expect({
      ...props,
      navigate: typeof props!.navigate,
      prefetch: typeof props!.prefetch,
      shouldPrefetch: (props!.shouldPrefetch as (on: string) => boolean)("interaction"),
    }).toEqual({
      href: undefined,
      navigate: "function",
      route: undefined,
      rel: null,
      target: null,
      isExternal: false,
      isActive: false,
      isExactActive: false,
      prefetch: "function",
      prefetched: false,
      shouldPrefetch: false,
    });
  });

  it("NuxtLink-only attributes do not land on the <a>", () => {
    setupInert();
    const wrapper = mount(NuxtLinkLocale, {
      props: { to: "/blog/neu", locale: "de" },
      attrs: {
        activeClass: "a",
        exactActiveClass: "b",
        prefetch: true,
        noPrefetch: true,
        replace: true,
        noRel: true,
        prefetchOn: "visibility",
        prefetchedClass: "c",
        // as a template passes them
        "active-class": "a",
        "exact-active-class": "b",
        "no-prefetch": "",
        "no-rel": "",
        "prefetch-on": "visibility",
        "prefetched-class": "c",
        rel: "nofollow",
        target: "_blank",
        download: "",
        "data-x": "1",
      },
      slots: { default: () => "Deutsch" },
    });
    const attrs = wrapper.find("a").attributes();
    expect(Object.keys(attrs).sort()).toEqual([
      "aria-disabled",
      "data-comvi-disabled",
      "data-x",
      "role",
    ]);
  });

  // Lot C1 (coordinator, parity with Next): `to=""` is the answer of a helper for a locale the
  // page has no URL in (`:to="switchLocalePath(l)"`), so it is the inert link too (this pinned
  // an ordinary NuxtLink before).
  it('to="" is the inert link', () => {
    setupInert();
    const wrapper = mount(NuxtLinkLocale, { props: { to: "" }, slots: { default: () => "x" } });
    expect(wrapper.findComponent({ name: "NuxtLink" }).exists()).toBe(false);
  });
});

describe("fix round 2, small items", () => {
  it("a table defect at a decoded non-ASCII URL is a 404, not a redirect to the same URL", async () => {
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      { name: "a", path: "/a" },
      { name: "b", path: "/b" },
    ];
    const { router, tables } = app(pages, { "/a": { de: "/über" } });
    // Planted defect: the German record of /a is named as /b's.
    const names = tables.names.map(([n, e]): [string, [string, string, string]] =>
      n === "a___de" ? [n, ["b", "/b", "de"]] : [n, e],
    );
    setPathnames({ "/a": { de: "/über" }, "/b": {} }, { unprefixed: ["en"], names });
    setMockI18n(fakeInstance("de"));
    const r = router.resolve("/de/%C3%BCber");
    const result = (await middleware({
      name: r.name,
      path: "/de/über",
      fullPath: "/de/über",
      params: {},
      matched: r.matched,
      query: {},
    })) as { aborted?: { statusCode: number }; path?: string };
    expect(result.aborted?.statusCode).toBe(404);
  });

  it("the cookie is written once per request, after the verdict, also when the error render runs the middleware again", async () => {
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    const { router } = app(structuredClone(BLOG), BLOG_MAP);
    const event = { context: {}, node: { req: { url: "/de/artikel/x" } } };
    for (let i = 0; i < 2; i++) {
      setMockI18n(fakeInstance("en"));
      (useNuxtApp() as { ssrContext?: unknown }).ssrContext = { event };
      setMockCookie("comvi_locale", "en");
      const r = router.resolve("/de/artikel/x");
      await middleware({
        name: r.name,
        path: r.path,
        fullPath: r.fullPath,
        params: r.params as Record<string, string>,
        matched: r.matched,
        query: {},
      });
    }
    expect(getMockCookieWrites("comvi_locale").filter((v) => v === "de")).toEqual(["de"]);
  });
});

describe("page_meta reads a .vue page's script blocks only", () => {
  const dir = join(__dirname, ".tmp-meta-script-blocks");
  let n = 0;
  const file = (content: string, ext = "vue") => {
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `p${n++}.${ext}`);
    writeFileSync(path, content);
    return [{ name: "p", path: "/p", file: path }];
  };
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const real = "<script setup lang=\"ts\">\ndefinePageMeta({ layout: 'docs' })\n</script>\n";

  it.each([
    [
      "sample code in a <pre> after the script",
      `${real}<template>\n  <pre>\ndefinePageMeta({\n  path: '/about',\n})\n  </pre>\n</template>\n`,
    ],
    [
      "a v-pre block after the script",
      `${real}<template>\n  <div v-pre>\n    definePageMeta({ name: 'custom' })\n  </div>\n</template>\n`,
    ],
    [
      "a multi-line HTML comment after the script",
      `${real}<template>\n  <!--\n  definePageMeta({ path: '/old' })\n  -->\n  <div />\n</template>\n`,
    ],
    [
      "a multi-line HTML comment before the script",
      `<!--\ndefinePageMeta({ path: '/old' })\n-->\n${real}`,
    ],
    [
      "a <docs> block after the script",
      `${real}<docs>\n\`\`\`ts\ndefinePageMeta({ path: '/x' })\n\`\`\`\n</docs>\n`,
    ],
    [
      "template text with a sample before the script",
      `<template>\n  <pre>definePageMeta({ path: '/x' })</pre>\n</template>\n${real}`,
    ],
    [
      "template text with a sample and a script without a call",
      "<script setup>\nconst a = 1\n</script>\n<template>\n  <pre>definePageMeta({ path: '/x' })</pre>\n</template>\n",
    ],
  ])("builds: %s", (_, content) => expect(() => checkPageMeta(file(content))).not.toThrow());

  it("throws: a call on the line of its <script> tag", () =>
    expect(() =>
      checkPageMeta(file(`${real}<script>definePageMeta({ path: '/x' })</script>\n`)),
    ).toThrow(expect.objectContaining({ code: "page_meta" })));

  it("throws: a call in a script block after a template that mentions it", () =>
    expect(() =>
      checkPageMeta(
        file(
          `<template>\n  <pre>definePageMeta({ layout: 'y' })</pre>\n</template>\n<script setup>\ndefinePageMeta({ path: '/x' })\n</script>\n`,
        ),
      ),
    ).toThrow(expect.objectContaining({ code: "page_meta" })));

  it("a non-.vue page file is read whole", () =>
    expect(() => checkPageMeta(file("definePageMeta({ path: '/x' })\n", "tsx"))).toThrow(
      expect.objectContaining({ code: "page_meta" }),
    ));
});
