/**
 * The mutation survivors of the final review (R2d part 6, R3 2.3): a test for each, each seen
 * red on its planted mutant (the report names the command).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import middleware from "../src/runtime/middleware/i18n.global";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { detectLocale } from "../src/runtime/utils/detect";
import { checkGenerate, checkPrefixHeads, generateRoutes, metaKeys } from "../src/routes";
import type { PathnamesMap } from "../src/runtime/_vendor/locale-routing";
import {
  endNavigation,
  fakeInstance,
  getMockCookieWrites,
  mockRuntimeConfig,
  resetMocks,
  setMockCookie,
  setMockI18n,
  setMockRoute,
  setRouterOverride,
} from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { useNuxtApp, useRouter, useState } from "#app";
import { watchNavigations } from "../src/runtime/utils/target";

const run = async (path: string, fullPath = path) => {
  const result = (await middleware({ params: {}, path, fullPath })) as
    { path?: string; aborted?: { statusCode?: number; fatal?: boolean } } | undefined;
  if (result === undefined) endNavigation();
  return result;
};

beforeEach(() => {
  resetMocks();
  Object.assign(useNuxtApp(), { isHydrating: false });
  vi.stubGlobal("__COMVI_TEST_SERVER__", false);
});

describe("the route middleware", () => {
  it("x01: hydration of a server-rendered page decides nothing (no redirect, cookie or switch)", async () => {
    const i18n = fakeInstance("en");
    const setLocale = vi.spyOn(i18n, "setLocale");
    setMockI18n(i18n);
    setMockCookie("comvi_locale", "de");
    const before = [...getMockCookieWrites("comvi_locale")];
    Object.assign(useNuxtApp(), { isHydrating: true, payload: { serverRendered: true } });
    expect(await run("/")).toBeUndefined();
    expect(setLocale).not.toHaveBeenCalled();
    expect(getMockCookieWrites("comvi_locale")).toEqual(before);
  });

  it.each(["/api", "/api/x", "/_nuxt/entry.js", "/__nuxt_island/x"])(
    "x02: %s is not a page: left alone",
    async (path) => {
      setMockI18n(fakeInstance("en"));
      mockRuntimeConfig.public.comvi.localePrefix = "always";
      expect(await run(path)).toBeUndefined();
    },
  );

  it.each(["/apiary", "/api.json", "/_nuxtfoo"])("x02: %s is a page: localized", async (path) => {
    setMockI18n(fakeInstance("en"));
    mockRuntimeConfig.public.comvi.localePrefix = "always";
    expect((await run(path))?.path).toBe(`/en${path}`);
  });

  it("x21: a client navigation inside the locale on screen writes no cookie, whatever is stored", async () => {
    setMockI18n(fakeInstance("de"));
    setMockCookie("comvi_locale", "en");
    const before = [...getMockCookieWrites("comvi_locale")];
    // the router's commit hook, as an earlier switch registered it
    watchNavigations(useNuxtApp(), useRouter() as never);
    expect(await run("/de/about")).toBeUndefined();
    expect(getMockCookieWrites("comvi_locale")).toEqual(before);
  });

  it("m14: a 404 is fatal (a client navigation shows the error page)", async () => {
    // a page of the map switched off in the locale: the routing's own 404
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      { name: "about", path: "/about" },
    ];
    const { map, tables } = generateRoutes(
      pages,
      {
        pathnames: { "/about": { de: false } },
        locales: ["en", "de", "uk"],
        defaultLocale: "en",
        localePrefix: "always",
      },
      {},
    );
    setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
    mockRuntimeConfig.public.comvi.localePrefix = "always";
    const router = createRouter({
      history: createMemoryHistory(),
      routes: pages.map((p) => ({ path: p.path, name: p.name, component: {} })) as RouteRecordRaw[],
    });
    setRouterOverride(router);
    setMockI18n(fakeInstance("de"));
    setMockCookie("comvi_locale", "de");
    const r = router.resolve("/de/about");
    const out = (await middleware({
      name: r.name,
      path: r.path,
      fullPath: "/de/about",
      params: {},
      matched: r.matched,
      query: {},
    })) as { aborted?: { statusCode?: number; fatal?: boolean } } | undefined;
    expect(out?.aborted).toMatchObject({ statusCode: 404, fatal: true });
    setRouterOverride(null);
  });
});

describe("the URL helpers", () => {
  function app(map: PathnamesMap) {
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      { name: "about", path: "/about" },
    ];
    const { map: effective, tables } = generateRoutes(
      pages,
      {
        pathnames: map,
        locales: ["en", "de", "uk"],
        defaultLocale: "en",
        localePrefix: "as-needed",
      },
      {},
    );
    setPathnames(structuredClone(effective), { unprefixed: [], names: tables.names });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: pages.map((p) => ({ path: p.path, name: p.name, component: {} })) as RouteRecordRaw[],
    });
    setRouterOverride(router);
    return router;
  }

  it('k03: the switch to a locale where the page is off is "", a query on screen or not', () => {
    const router = app({ "/about": { de: false } });
    const r = router.resolve("/about?x=1");
    setMockRoute({
      name: "about",
      path: r.path,
      fullPath: "/about?x=1",
      params: {},
      matched: r.matched as never,
    });
    useState("i18n-locale", () => "en").value = "en";
    expect(useSwitchLocalePath()("de")).toBe("");
    expect(useSwitchLocalePath()("uk")).toBe("/uk/about?x=1");
    setRouterOverride(null);
  });

  it("k05: an unknown locale is no URL, and a development warning names it", () => {
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(useLocalePath()("/about", "zz")).toBe("");
    expect(String(warn.mock.calls[0]?.[0])).toContain('"zz"');
    // The same row as Next's `switchLocalePath(unknown)` (tests/switch-unknown-locale.test.ts).
    expect(useSwitchLocalePath()("zz")).toBe("");
    warn.mockRestore();
    vi.unstubAllGlobals();
  });
});

describe("detection and the build checks", () => {
  it("k11: a repeated query parameter reads its first value", () => {
    const config = {
      ...mockRuntimeConfig.public.comvi,
      localeDetection: {
        order: ["query", "cookie", "accept-language"] as const,
        queryParam: "lang",
      },
    };
    expect(
      detectLocale(config as never, { pathname: "/", query: { lang: ["de", "uk"] } }).locale,
    ).toBe("de");
  });

  it("r17: domains in a static build (nitro.static alone) is domain_static", () => {
    const D = [{ domain: "a.test", defaultLocale: "en", locales: ["en"] }];
    expect(() => checkGenerate({ nitro: { static: true } }, D)).toThrow(
      expect.objectContaining({ code: "domain_static" }),
    );
  });

  it("r24: a commented key in definePageMeta is no key", () => {
    expect(
      metaKeys('definePageMeta({\n  // was, path: "/y"\n  /* old, name: "x" */ layout: "z" })'),
    ).toEqual(["layout"]);
  });

  it.each(["_nuxt", "_NUXT", "api", "__nuxt_island"])(
    "m30: a locale prefix %s is prefix_reserved",
    (head) => {
      expect(() => checkPrefixHeads([], ["en", head])).toThrow(
        expect.objectContaining({ code: "prefix_reserved" }),
      );
    },
  );

  it.each(["apiary", "_nuxtfoo"])(
    "m30: a locale prefix %s is allowed (a page path, as the middleware reads it)",
    (head) => {
      expect(() => checkPrefixHeads([], ["en", head])).not.toThrow();
    },
  );
});

describe("r13/r14: aliases beside the map", () => {
  const opts = (pathnames: PathnamesMap) => ({
    pathnames,
    locales: ["en", "de"],
    defaultLocale: "en",
    localePrefix: "as-needed" as const,
  });
  const code = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      return (e as { code?: string }).code;
    }
    return undefined;
  };

  it.each(["https://de.example.com/about", "//de/about", "mailto:de@example.com"])(
    "r13: an external alias (%s) is no URL of the app: not checked",
    (alias) => {
      const pages: NuxtPage[] = [
        { name: "index", path: "/" },
        { name: "about", path: "/about" },
        { name: "x", path: "/x", alias },
      ];
      expect(code(() => generateRoutes(pages, opts({ "/about": { de: "/ueber-uns" } }), {}))).toBe(
        undefined,
      );
    },
  );

  it("r14: a literal alias over a dynamic page that is off in one locale is not owned: alias_overlap", () => {
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      { name: "blog-slug", path: "/blog/:slug()" },
      { name: "x", path: "/x", alias: "/blog/x" },
    ];
    expect(code(() => generateRoutes(pages, opts({ "/blog/[slug]": { de: false } }), {}))).toBe(
      "alias_overlap",
    );
    // owned where every locale's URL of that page is the alias itself
    expect(
      code(() =>
        generateRoutes(
          structuredClone(pages),
          opts({ "/blog/[slug]": { de: "/blog/[slug]" } }),
          {},
        ),
      ),
    ).toBe(undefined);
  });
});
