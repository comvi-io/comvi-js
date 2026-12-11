/**
 * `localePrefix: "never"` with `comvi.pathnames` (routing contract 5.10, design note C.1/C.2;
 * the core's `never-shared.test.ts` is the checklist): ONE unprefixed route table, the default
 * locale's records first, then every locale whose path differs (`N___L___default`); the slug's
 * locale is a detection candidate just before Accept-Language (also with detection off); a
 * prefix selects the locale the rest is read in and is removed (lot A's transit URL); no
 * hreflang. The module's table in a real vue-router.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import { createApp } from "vue";
import middleware from "../src/runtime/middleware/i18n.global";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import { useLocaleHead } from "../src/runtime/composables/useLocaleHead";
import { generateRoutes } from "../src/routes";
import type { PathnamesMap } from "../src/runtime/_vendor/locale-routing";
import * as nuxtAppMocks from "./mocks/nuxt-app";
import {
  endNavigation,
  fakeInstance,
  getMockCookieWrites,
  mockRuntimeConfig,
  resetMocks,
  setLocaleOptions,
  setMockCookie,
  setMockI18n,
  setMockRequestHeaders,
  setMockRoute,
  setRouterOverride,
} from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { setComviOptions } from "./mocks/comvi-options";
import { useState } from "#app";

const LOCALES = ["en", "de", "fr"];
const MAP: PathnamesMap = {
  "/about": { de: "/info", fr: "/a-propos" },
  "/blog/[slug]": { de: "/artikel/[slug]", fr: "/artikel/[slug]" },
  "/team": { fr: "/equipe" },
  "/admin": false,
};
const PAGES = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
  { name: "blog-slug", path: "/blog/:slug()" },
  { name: "team", path: "/team" },
  { name: "admin", path: "/admin" },
  { name: "contact", path: "/contact" },
];

function app() {
  const pages = PAGES();
  const { map, tables } = generateRoutes(
    pages,
    { pathnames: MAP, locales: LOCALES, defaultLocale: "en", localePrefix: "never" },
    {},
  );
  setPathnames(structuredClone(map), { unprefixed: LOCALES, names: tables.names });
  mockRuntimeConfig.public.comvi.localePrefix = "never";
  const router = createRouter({
    history: createMemoryHistory(),
    routes: pages.map((p) => ({
      path: p.path,
      name: p.name,
      component: {},
      ...((p.meta?.comvi as { key?: string } | undefined)?.key ? { sensitive: true } : {}),
    })) as RouteRecordRaw[],
  });
  setRouterOverride(router);
  return { router, pages, tables };
}

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = LOCALES;
  mockRuntimeConfig.public.comvi.localeObjects = {};
  setMockRequestHeaders({ "sec-fetch-dest": "document" });
});
afterEach(() => setRouterOverride(null));

describe("the route table under never (C.1, C.2)", () => {
  it("unprefixed only: the default's records, then each locale whose path differs, once", () => {
    const { pages, tables } = app();
    expect(pages.map((p) => [p.name, p.path])).toEqual([
      ["admin", "/admin"],
      ["index", "/"],
      ["about", "/about"],
      ["blog-slug", "/blog/:slug()"],
      ["team", "/team"],
      ["contact", "/contact"],
      ["about___de___default", "/info"],
      ["blog-slug___de___default", "/artikel/:slug()"],
      ["about___fr___default", "/a-propos"],
      ["team___fr___default", "/equipe"],
    ]);
    expect(new Map(tables.names).get("blog-slug___de___default")).toEqual([
      "blog-slug",
      "/blog/[slug]",
      "de",
    ]);
    expect(pages.filter((p) => (p.meta?.comvi as { key?: string } | undefined)?.key).length).toBe(
      8,
    );
  });

  it("vue-router: each record answers its own path; a prefixed path matches nothing", () => {
    const { router } = app();
    const name = (url: string) => router.resolve(url).name;
    expect(name("/artikel/x")).toBe("blog-slug___de___default");
    expect(name("/blog/x")).toBe("blog-slug");
    expect(name("/equipe")).toBe("team___fr___default");
    expect(name("/de/artikel/x")).toBeUndefined();
    expect(name("/de/about")).toBeUndefined();
  });
});

/** The middleware on the server for `url`, as the router matched it. */
async function visit(url: string, cookie?: string) {
  const { router } = app();
  vi.stubGlobal("__COMVI_TEST_SERVER__", true);
  const instance = fakeInstance("en");
  setMockI18n(instance);
  if (cookie) setMockCookie("comvi_locale", cookie);
  const before = getMockCookieWrites("comvi_locale").length;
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
  return {
    status: result?.aborted ? result.aborted.statusCode : result?.path ? 307 : 200,
    location: result?.path ?? null,
    locale: instance.locale,
    cookie: getMockCookieWrites("comvi_locale").slice(before).at(-1) ?? null,
  };
}

describe("the middleware under never (the core's checklist)", () => {
  it("a first visit: the slug's locale, before Accept-Language", async () => {
    setMockRequestHeaders({ "sec-fetch-dest": "document", "accept-language": "fr" });
    expect(await visit("/info")).toEqual({
      status: 200,
      location: null,
      locale: "de",
      cookie: "de",
    });
  });

  it("the slug's locale also with detection off", async () => {
    setLocaleOptions({ localeDetection: false });
    expect(await visit("/info")).toMatchObject({ status: 200, locale: "de" });
  });

  it("a cookie wins over the slug: ONE redirect to its URL", async () => {
    expect(await visit("/info", "en")).toMatchObject({
      status: 307,
      location: "/about",
      locale: "en",
    });
    expect(await visit("/artikel/x", "en")).toMatchObject({ status: 307, location: "/blog/x" });
    expect(await visit("/a-propos", "de")).toMatchObject({ status: 307, location: "/info" });
  });

  it("a template two locales share is no slug: Accept-Language decides", async () => {
    setMockRequestHeaders({ "sec-fetch-dest": "document", "accept-language": "fr" });
    expect(await visit("/artikel/x")).toMatchObject({ status: 200, locale: "fr" });
  });

  it("a recognized prefix selects the locale the rest is read in, and is removed (the transit URL)", async () => {
    expect(await visit("/de/about", "en")).toEqual({
      status: 307,
      location: "/info",
      locale: "de",
      cookie: "de",
    });
    expect(await visit("/en/artikel/x", "de")).toMatchObject({ status: 307, location: "/blog/x" });
  });

  it("named limit: k leading locale codes are k redirects, one removed per request", async () => {
    const hops: string[] = [];
    for (let url: string | null = "/de/en/artikel/x"; url;) {
      const answer = await visit(url, "en");
      url = answer.location;
      if (url) hops.push(url);
    }
    expect(hops).toEqual(["/en/artikel/x", "/blog/x"]);
  });

  it("a page outside i18n: bypassed without a prefix, 404 with one", async () => {
    expect(await visit("/admin", "de")).toEqual({
      status: 200,
      location: null,
      locale: "en",
      cookie: null,
    });
    expect((await visit("/de/admin")).status).toBe(404);
  });
});

describe("links under never", () => {
  const on = (url: string, locale: string) => {
    const { router } = app();
    const r = router.resolve(url);
    setMockRoute({
      name: String(r.name),
      path: r.path,
      fullPath: url,
      params: r.params as never,
      matched: r.matched as never,
    });
    useState("i18n-locale", () => locale).value = locale;
  };

  it("a switch carries the prefix (the transit URL) to the page's path in that locale", () => {
    on("/artikel/x", "de");
    expect(useSwitchLocalePath()("en")).toBe("/en/blog/x");
    expect(useSwitchLocalePath()("fr")).toBe("/fr/artikel/x");
    expect(useSwitchLocalePath()("de")).toBe("/artikel/x");
    expect(useLocalePath()("/about", "fr")).toBe("/a-propos");
    expect(useLocalePath()({ name: "about" }, "de")).toBe("/info");
  });

  it("no hreflang: the canonical only", () => {
    on("/info", "de");
    const head = useLocaleHead({ origin: "https://x.test" }).value as { link: unknown[] };
    expect(head.link).toEqual([{ rel: "canonical", href: "https://x.test/info" }]);
  });
});

describe("the plugin starts the instance in the slug's locale", () => {
  it("/info on a first visit: de", async () => {
    app();
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    vi.spyOn(nuxtAppMocks, "useHead").mockImplementation((input: unknown) => input as never);
    setComviOptions({}, () => ({ loader: async () => ({}) }));
    const nuxtApp = Object.assign(nuxtAppMocks.useNuxtApp(), {
      vueApp: createApp({ render: () => null }),
      payload: {},
      ssrContext: { event: { context: {} }, url: "/info" },
      hook: () => {},
    });
    const plugin = (await import("../src/runtime/plugin")).default;
    const { provide } = (await plugin.setup(nuxtApp as never)) as {
      provide: { i18n: { locale: string } };
    };
    expect(provide.i18n.locale).toBe("de");
  });
});

describe("fix N6: no dead records under never; a shared record serves every locale that has it", () => {
  it("a child of a cloned root keeps no copy of the default locale's path", () => {
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      {
        name: "team",
        path: "/team",
        children: [{ name: "team-member", path: ":member()" }],
      },
    ];
    generateRoutes(
      pages,
      {
        pathnames: { "/team": { de: "/mannschaft" } },
        locales: LOCALES,
        defaultLocale: "en",
        localePrefix: "never",
      },
      {},
    );
    const paths: string[] = [];
    const walk = (list: NuxtPage[]) =>
      list.forEach((p) => {
        paths.push(p.path);
        walk(p.children ?? []);
      });
    walk(pages);
    expect(paths.length).toBe(new Set(paths).size);
    expect(paths).toContain("/mannschaft");
  });

  it("a record two locales share is one record, named by the first (named limit: localeRoute in fr answers it)", () => {
    const { tables } = app();
    expect(
      tables.names.filter(([, [s]]) => s === "blog-slug").map(([n, [, , l]]) => [n, l]),
    ).toEqual([
      ["blog-slug", "en"],
      ["blog-slug___de___default", "de"],
    ]);
  });
});
