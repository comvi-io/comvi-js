/**
 * Lot D1-Nuxt item B, routing contract 5.6 (`comvi.localePrefixes`): a clone's path carries the
 * locale's PREFIX, its route name keeps the code; every public URL writes the prefix; the cookie,
 * hreflang and names keep the code; the first-segment rule of an unprefixed record excludes the
 * prefixes (a dot escaped); `/en-GB/…` when `en-GB` has the prefix `/uk` goes as written. The
 * module's table in the REAL vue-router 5 and 4; the route middleware on what it matched.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import {
  createMemoryHistory as createMemoryHistory4,
  createRouter as createRouter4,
} from "vue-router-4";
import { mount } from "@vue/test-utils";
import middleware from "../src/runtime/middleware/i18n.global";
import { generateRoutes } from "../src/routes";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { useLocaleHead } from "../src/runtime/composables/useLocaleHead";
import { useRouteConfig } from "../src/runtime/composables/useRouteConfig";
import NuxtLinkLocale from "../src/runtime/components/NuxtLinkLocale";
import type { PathnamesMap } from "../src/runtime/_vendor/locale-routing";
import {
  endNavigation,
  fakeInstance,
  getMockCookieWrites,
  mockRuntimeConfig,
  resetMocks,
  setMockI18n,
  setMockRoute,
  setRouterOverride,
  useState,
} from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";

const LOCALES = ["en", "de", "en-GB"];
const PREFIXES = { "en-GB": "/uk", de: "/v1.2" };
const MAP: PathnamesMap = { "/about": { de: "/ueber-uns" } };
const PAGES = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
  { name: "slug", path: "/:slug()" },
];
const OPTIONS = {
  pathnames: MAP,
  locales: LOCALES,
  defaultLocale: "en",
  localePrefix: "as-needed" as const,
  localePrefixes: PREFIXES,
};

const records = (pages: NuxtPage[]): RouteRecordRaw[] =>
  pages.map(
    (p) =>
      ({
        path: p.path,
        name: p.name,
        component: {},
        ...((p as { sensitive?: boolean }).sensitive ? { sensitive: true } : {}),
      }) as RouteRecordRaw,
  );

beforeEach(() => {
  resetMocks();
  Object.assign(mockRuntimeConfig.public.comvi, {
    locales: LOCALES,
    localePrefixes: PREFIXES,
    localeObjects: {},
  });
});

describe("5.6 route table: the clone's path is the prefix, its name the code", () => {
  it("with a map", () => {
    const pages = PAGES();
    const { tables } = generateRoutes(pages, OPTIONS, {});
    expect(
      pages
        .filter((p) => p.name !== "slug" && !p.name!.startsWith("slug_"))
        .map((p) => [p.name, p.path]),
    ).toEqual([
      ["index", "/"],
      ["about", "/about"],
      ["index___de", "/v1.2"],
      ["about___de", "/v1.2/ueber-uns"],
      ["index___en-GB", "/uk"],
      ["about___en-GB", "/uk/about"],
    ]);
    expect(new Map(tables.names).get("about___en-GB")).toEqual(["about", "/about", "en-GB"]);
  });

  it.each([5, 4] as const)(
    "vue-router %i: the unprefixed root parameter takes no prefix, but a code that is no prefix",
    (major) => {
      const pages = PAGES();
      generateRoutes(pages, OPTIONS, {});
      const router =
        major === 5
          ? createRouter({ history: createMemoryHistory(), routes: records(pages) })
          : (createRouter4({
              history: createMemoryHistory4(),
              routes: records(pages) as never,
            }) as unknown as ReturnType<typeof createRouter>);
      expect(router.resolve("/uk").name).toBe("index___en-GB");
      expect(router.resolve("/v1.2").name).toBe("index___de");
      // the dot is escaped: `v1x2` is a slug, not the prefix
      expect(router.resolve("/v1x2").name).toBe("slug");
      // `en-GB` is no prefix any more: as written, a slug
      expect(router.resolve("/en-GB").name).toBe("slug");
      expect(router.resolve("/de").name).toBe("slug");
      expect(router.resolve("/UK").name).not.toBe("slug");
    },
  );
});

async function visit(url: string, o: { cookie?: string; server?: boolean; start?: string } = {}) {
  const pages = PAGES();
  const { map, tables } = generateRoutes(pages, OPTIONS, {});
  setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
  const router = createRouter({ history: createMemoryHistory(), routes: records(pages) });
  vi.stubGlobal("__COMVI_TEST_SERVER__", o.server ?? true);
  setMockI18n(fakeInstance(o.start ?? "en"));
  const before = o.cookie;
  if (before) {
    const { setMockCookie } = await import("./mocks/nuxt-app");
    setMockCookie("comvi_locale", before);
  }
  const writes = getMockCookieWrites("comvi_locale").length;
  const r = router.resolve(url);
  const result = (await middleware({
    name: r.name,
    path: r.path,
    fullPath: url,
    params: r.params as Record<string, string>,
    matched: r.matched,
    query: {},
  })) as { path?: string } | undefined;
  if (result === undefined) endNavigation();
  return {
    location: result?.path ?? null,
    locale: (await import("./mocks/nuxt-app")).useNuxtApp().$i18n.locale as string,
    cookie: getMockCookieWrites("comvi_locale").slice(writes).at(-1) ?? null,
  };
}

describe("5.6 middleware: the prefix names the code; the cookie keeps the code", () => {
  it("/uk/about is en-GB and records en-GB", async () => {
    expect(await visit("/uk/about")).toEqual({ location: null, locale: "en-GB", cookie: "en-GB" });
  });

  it("/v1.2/about (dotted prefix) goes to the German path under the prefix", async () => {
    expect(await visit("/v1.2/about")).toMatchObject({ location: "/v1.2/ueber-uns", locale: "de" });
  });

  it("/en-GB/about names no locale: as written (the default's path, no redirect, no cookie)", async () => {
    expect(await visit("/en-GB/about")).toEqual({ location: null, locale: "en", cookie: null });
  });

  it("/ with an en-GB cookie redirects to the prefix", async () => {
    expect(await visit("/", { cookie: "en-GB" })).toMatchObject({ location: "/uk" });
  });

  it("a client switch to /uk/about records the code", async () => {
    expect(await visit("/uk/about", { server: false })).toEqual({
      location: null,
      locale: "en-GB",
      cookie: "en-GB",
    });
  });
});

describe("5.6 helpers: every public URL writes the prefix; hreflang and names keep the code", () => {
  const onPage = (locale: string, name: string, path: string) => {
    const pages = PAGES();
    const { map, tables } = generateRoutes(pages, OPTIONS, {});
    setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
    setRouterOverride(createRouter({ history: createMemoryHistory(), routes: records(pages) }));
    useState("i18n-locale", () => locale).value = locale;
    setMockRoute({ name, path, fullPath: path, params: {} });
  };

  it("useLocalePath, by path and by name", () => {
    onPage("en", "about", "/about");
    expect(useLocalePath()("/about", "en-GB")).toBe("/uk/about");
    expect(useLocalePath()({ name: "about" }, "de")).toBe("/v1.2/ueber-uns");
    expect(useLocalePath()("/uk/about", "de")).toBe("/v1.2/ueber-uns");
  });

  it("useSwitchLocalePath and <NuxtLinkLocale locale>", () => {
    onPage("en-GB", "about___en-GB", "/uk/about");
    expect(useSwitchLocalePath()("de")).toBe("/v1.2/ueber-uns");
    expect(useSwitchLocalePath()("en")).toBe("/en/about");
    const link = mount(NuxtLinkLocale, { props: { to: "/about", locale: "de" } });
    expect(link.findComponent({ name: "NuxtLink" }).props("to")).toBe("/v1.2/ueber-uns");
  });

  it("useLocaleHead: hreflang keeps the code, the URL carries the prefix", () => {
    onPage("en-GB", "about___en-GB", "/uk/about");
    const head = useLocaleHead({ baseUrl: "https://a.test" }).value as {
      link: Array<Record<string, string>>;
    };
    expect(head.link).toEqual([
      { rel: "canonical", href: "https://a.test/uk/about" },
      { rel: "alternate", hreflang: "en", href: "https://a.test/about" },
      { rel: "alternate", hreflang: "de", href: "https://a.test/v1.2/ueber-uns" },
      { rel: "alternate", hreflang: "en-GB", href: "https://a.test/uk/about" },
      { rel: "alternate", hreflang: "x-default", href: "https://a.test/about" },
    ]);
  });

  it("useRouteConfig().getPathname", () => {
    expect(useRouteConfig().getPathname({ locale: "en-GB", href: "/x?q=1" })).toBe("/uk/x?q=1");
  });
});
