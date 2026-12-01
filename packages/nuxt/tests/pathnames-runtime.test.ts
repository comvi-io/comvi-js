/**
 * `comvi.pathnames` at runtime (lot B-Nuxt items 4, 5, 8): the route middleware (design note
 * C.4: one core call with a decode and a render locale, one redirect, the development
 * assertion), the composables and the head through the page's identity (C.5), and the
 * counted work. The table, the map and the name tables are what the module generates for
 * the fixture's pages; the router is a real vue-router over that table.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import middleware from "../src/runtime/middleware/i18n.global";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { useLocaleHead } from "../src/runtime/composables/useLocaleHead";
import { generateRoutes } from "../src/routes";
import { routingWork, type PathnamesMap } from "../src/runtime/_vendor/locale-routing";
import {
  endNavigation,
  fakeInstance,
  mockRuntimeConfig,
  resetMocks,
  setMockI18n,
  setMockRoute,
  setRouterOverride,
} from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { useState } from "#app";

const LOCALES = ["en", "de", "uk"];
const MAP: PathnamesMap = {
  "/about": { de: "/ueber-uns", uk: "/про-нас" },
  "/blog/[slug]": { de: "/artikel/[slug]" },
  "/blog/new": { de: "/artikel/neu" },
  "/docs/[...path]": { de: "/doku/[...path]" },
  "/news/[id]": { de: "/neu/[id]" },
  "/news/sale": { de: "/rabatt" },
};
const scan = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
  { name: "blog-slug", path: "/blog/:slug()" },
  { name: "blog-new", path: "/blog/new" },
  { name: "docs-path", path: "/docs/:path(.*)*" },
  { name: "news-id", path: "/news/:id()" },
  { name: "news-sale", path: "/news/sale" },
  { name: "help", path: "/help" },
];

const records = (pages: NuxtPage[]): RouteRecordRaw[] =>
  pages.map(
    (p) =>
      ({
        path: p.path,
        name: p.name,
        component: {},
        ...(p.alias === undefined ? {} : { alias: p.alias }),
        ...((p as { sensitive?: boolean }).sensitive ? { sensitive: true } : {}),
      }) as RouteRecordRaw,
  );

let router: ReturnType<typeof createRouter>;

/** The app of the fixture: its generated table, map and name tables, and a real router. */
function app(map: PathnamesMap | null = MAP) {
  const pages = scan();
  if (map) {
    const { map: effective, tables } = generateRoutes(
      pages,
      { pathnames: map, locales: LOCALES, defaultLocale: "en", localePrefix: "as-needed" },
      {},
    );
    // The runtime's map is another object: the template's JSON, not the build's.
    setPathnames(structuredClone(effective), { unprefixed: ["en"], ...tables });
  }
  router = createRouter({ history: createMemoryHistory(), routes: records(pages) });
  setRouterOverride(router);
}

/** The middleware on a URL, as vue-router hands it the route (its name included). */
async function visit(url: string, startLocale = "en") {
  setMockI18n(fakeInstance(startLocale));
  const r = router.resolve(url);
  const result = (await middleware({
    name: r.name,
    path: r.path,
    fullPath: url,
    params: r.params as Record<string, string>,
    query: {},
  })) as { path: string; redirectCode: number } | undefined;
  if (result === undefined) endNavigation();
  return result ? { redirect: result.path, status: result.redirectCode } : { page: r.name };
}

beforeEach(() => {
  resetMocks();
  vi.stubGlobal("__COMVI_TEST_SERVER__", true);
  mockRuntimeConfig.public.comvi.locales = LOCALES;
  app();
});
afterEach(() => setRouterOverride(null));

describe("the route middleware with pathnames (C.4)", () => {
  it.each([
    // one redirect to the fixed point (B.3)
    ["/de/neu/sale", { redirect: "/de/rabatt", status: 307 }],
    ["/de/news/sale", { redirect: "/de/rabatt", status: 307 }],
    ["/de/blog/hello", { redirect: "/de/artikel/hello", status: 307 }],
    // a trailing slash is kept as written (the policy is lot D2)
    ["/de/blog/hello/", { redirect: "/de/artikel/hello/", status: 307 }],
    ["/de/docs/a/b", { redirect: "/de/doku/a/b", status: 307 }],
    ["/en/ueber-uns", { redirect: "/about", status: 307 }],
    ["/de/a-propos-de", { page: undefined }],
    ["/de/about/team", { page: undefined }],
    // the page, no redirect
    ["/de/neu/7", { page: "news-id___de" }],
    ["/de/artikel/neu", { page: "blog-new___de" }],
    ["/de/artikel/NEU", { page: "blog-slug___de" }],
    ["/de/artikel/a%2Fb", { page: "blog-slug___de" }],
    ["/de/artikel/x/", { page: "blog-slug___de" }],
    ["/de/doku", { page: "docs-path___de" }],
    ["/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81", { page: "about___uk" }],
    // a decoded path (Nuxt 3.7.0, probe #4) is the same URL
    ["/uk/про-нас", { page: "about___uk" }],
    ["/de/help", { page: "help___de" }],
    // a lower-case escape: the map's records are registered in the upper-case form
    [
      "/uk/%d0%bf%d1%80%d0%be-%d0%bd%d0%b0%d1%81",
      { redirect: "/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81", status: 307 },
    ],
  ])("%s", async (url, expected) => {
    expect(await visit(url, url.split("/")[1] === "de" ? "de" : "en")).toEqual(expected);
  });

  it("a malformed escape is off the map: passed through untouched, also in development", async () => {
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    // vue-router matches `%ZZ` as the [slug] page's parameter (the named case); the core does not.
    expect(await visit("/de/artikel/%ZZ", "de")).toEqual({ page: "blog-slug___de" });
    expect(await visit("/de/artikel/5%", "de")).toEqual({ page: "blog-slug___de" });
    // The displaced key with a malformed escape: no redirect to the German path either.
    expect(await visit("/de/blog/%ZZ", "de")).toEqual({ page: undefined });
  });

  it("decodes in the prefix's locale, answers in the locale on screen after a failed switch", async () => {
    // The switch to `de` fails: the page stays English, its URL is the English one.
    setMockI18n({ ...fakeInstance("en"), setLocale: async () => {} });
    const r = router.resolve("/de/artikel/hello");
    const result = (await middleware({
      name: r.name,
      path: r.path,
      fullPath: "/de/artikel/hello",
      params: r.params as Record<string, string>,
      query: {},
    })) as { path: string } | undefined;
    expect(result?.path).toBe("/blog/hello");
  });

  it("development: the route vue-router matched must be the page the map resolves", async () => {
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    setMockI18n(fakeInstance("de"));
    await expect(
      middleware({
        name: "blog-slug___de",
        path: "/de/artikel/neu",
        fullPath: "/de/artikel/neu",
        params: { slug: "neu" },
        query: {},
      }),
    ).rejects.toThrow(
      '[@comvi/nuxt] /de/artikel/neu matched the route "blog-slug___de" (/blog/[slug]), but comvi.pathnames resolves it to "/blog/new".',
    );
    // The real router's own answer passes.
    expect(await visit("/de/artikel/neu", "de")).toEqual({ page: "blog-new___de" });
  });
});

describe("composables with pathnames (C.5)", () => {
  const onRoute = (url: string, locale: string) => {
    const r = router.resolve(url);
    setMockRoute({
      name: r.name as string,
      path: r.path,
      fullPath: r.fullPath,
      params: r.params as Record<string, string>,
    });
    useState("i18n-locale", () => locale).value = locale;
  };

  it("localePath: a canonical path, any locale's literal, a named route", () => {
    const localePath = useLocalePath();
    expect(localePath("/blog/hello", "de")).toBe("/de/artikel/hello");
    expect(localePath("/de/ueber-uns", "en")).toBe("/about");
    expect(localePath("/artikel/neu?x=1#h", "en")).toBe("/blog/new?x=1#h");
    expect(localePath("/about", "uk")).toBe("/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81");
    expect(localePath("/help", "de")).toBe("/de/help");
    expect(localePath({ name: "blog-slug", params: { slug: "x" } }, "de")).toBe("/de/artikel/x");
    expect(localePath({ name: "blog-slug___de", params: { slug: "x" } }, "en")).toBe("/blog/x");
  });

  it("switchLocalePath: the page on screen by its route name and params", () => {
    onRoute("/de/artikel/hello", "de");
    const switchLocalePath = useSwitchLocalePath();
    expect(switchLocalePath("de")).toBe("/de/artikel/hello");
    // A named switch to another locale names it by its prefix (routing contract 2.4).
    expect(switchLocalePath("en")).toBe("/en/blog/hello");
    expect(switchLocalePath("uk")).toBe("/uk/blog/hello");
  });

  it("switchLocalePath: params are decoded values, encoded once per segment", () => {
    onRoute("/de/artikel/a%2Fb", "de");
    expect(useSwitchLocalePath()("uk")).toBe("/uk/blog/a%2Fb");
    onRoute("/de/artikel/%C3%BC", "de");
    expect(useSwitchLocalePath()("uk")).toBe("/uk/blog/%C3%BC");
    onRoute("/de/doku/a/b", "de");
    expect(useSwitchLocalePath()("en")).toBe("/en/docs/a/b");
    onRoute("/de/doku/%C3%BC/x", "de");
    expect(useSwitchLocalePath()("en")).toBe("/en/docs/%C3%BC/x");
    onRoute("/de/doku", "de");
    expect(useSwitchLocalePath()("en")).toBe("/en/docs");
  });

  it("useLocaleHead: canonical and hreflang of the page in every locale", () => {
    onRoute("/de/artikel/hello", "de");
    const head = useLocaleHead({ baseUrl: "https://x.test" }).value as {
      link: Array<Record<string, string>>;
    };
    expect(head.link).toEqual([
      { rel: "canonical", href: "https://x.test/de/artikel/hello" },
      { rel: "alternate", hreflang: "en", href: "https://x.test/blog/hello" },
      { rel: "alternate", hreflang: "de", href: "https://x.test/de/artikel/hello" },
      { rel: "alternate", hreflang: "uk", href: "https://x.test/uk/blog/hello" },
      { rel: "alternate", hreflang: "x-default", href: "https://x.test/blog/hello" },
    ]);
  });
});

describe("useLocaleHead under never: one URL serves every locale, no alternates (A.4)", () => {
  it("emits the canonical only", () => {
    setPathnames(undefined);
    mockRuntimeConfig.public.comvi.localePrefix = "never";
    setMockRoute({ path: "/about", fullPath: "/about", params: {} });
    const head = useLocaleHead({ baseUrl: "https://x.test" }).value as {
      link: Array<Record<string, string>>;
    };
    expect(head.link).toEqual([{ rel: "canonical", href: "https://x.test/about" }]);
  });
});

describe("counted work (item 8)", () => {
  const work = async () => {
    for (let i = 0; i < 20; i++) {
      await visit("/de/artikel/x", "de");
      useLocalePath()("/blog/x", "de");
      useSwitchLocalePath()("en");
    }
  };

  it("no map: zero compile calls", async () => {
    resetMocks();
    mockRuntimeConfig.public.comvi.locales = LOCALES;
    app(null);
    const before = routingWork.compile;
    await work();
    expect(routingWork.compile - before).toBe(0);
  });

  it("a map: one compile for the app on the server, none more in the browser", async () => {
    // A new map object: the core caches per object, as per app.
    app({ ...MAP });
    const before = routingWork.compile;
    await work();
    vi.stubGlobal("__COMVI_TEST_SERVER__", false);
    await work();
    expect(routingWork.compile - before).toBe(1);
  });
});
