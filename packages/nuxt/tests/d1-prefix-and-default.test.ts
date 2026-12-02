/**
 * Lot D1-Nuxt item A, routing contract 5.11 (`localePrefix: "prefix-and-default"`): the default
 * locale answers with and without its prefix; links, canonical, hreflang and `x-default` are
 * unprefixed. The route table (design note C.1: every locale cloned AND the default's unprefixed
 * records kept, names per C.2) in the REAL vue-router 5 and 4, with and without a map; the route
 * middleware on what that router matched (the identity and direct-entry rules with two records of
 * one page); the helpers.
 */
import { PREFIX_AND_DEFAULT } from "./modes";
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

const LOCALES = ["en", "de"];
const MAP: PathnamesMap = { "/about": { de: "/ueber-uns" } };
const PAGES = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
  { name: "help", path: "/help" },
];
const OPTIONS = {
  pathnames: MAP,
  locales: LOCALES,
  defaultLocale: "en",
  localePrefix: PREFIX_AND_DEFAULT,
};

const records = (pages: NuxtPage[]): RouteRecordRaw[] =>
  pages.map(
    (p) =>
      ({
        path: p.path,
        name: p.name,
        component: {},
        ...((p.meta?.comvi as { key?: string } | undefined)?.key ? { sensitive: true } : {}),
      }) as RouteRecordRaw,
  );

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = LOCALES;
  mockRuntimeConfig.public.comvi.localePrefix = PREFIX_AND_DEFAULT;
});

describe("5.11 route table with a map (C.1: every locale cloned, the default's records kept)", () => {
  it("records and names (C.2)", () => {
    const pages = PAGES();
    const { tables } = generateRoutes(pages, OPTIONS, {});
    expect(pages.map((p) => [p.name, p.path])).toEqual([
      ["index___en", "/en"],
      ["about___en", "/en/about"],
      ["help___en", "/en/help"],
      ["index", "/"],
      ["about", "/about"],
      ["help", "/help"],
      ["index___de", "/de"],
      ["about___de", "/de/ueber-uns"],
      ["help___de", "/de/help"],
    ]);
    // Both records of the default's page are the same page in `en`.
    const names = new Map(tables.names);
    expect(names.get("about___en")).toEqual(["about", "/about", "en"]);
    expect(names.get("about")).toEqual(["about", "/about", "en"]);
  });

  it.each([5, 4] as const)(
    "vue-router %i matches both URLs of the default to the page",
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
      expect(router.resolve("/en/about").name).toBe("about___en");
      expect(router.resolve("/about").name).toBe("about");
      expect(router.resolve("/en").name).toBe("index___en");
      expect(router.resolve("/de/ueber-uns").name).toBe("about___de");
    },
  );
});

/** The middleware for `url` as the module's table in a real router matched it. */
async function visit(url: string, o: { server?: boolean; start?: string } = {}) {
  const pages = PAGES();
  const { map, tables } = generateRoutes(pages, OPTIONS, {});
  setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
  // The real router matches; the app's router hooks (the cookie written when a client navigation
  // lands) are the stub's.
  const router = createRouter({ history: createMemoryHistory(), routes: records(pages) });
  vi.stubGlobal("__COMVI_TEST_SERVER__", o.server ?? true);
  setMockI18n(fakeInstance(o.start ?? "en"));
  const r = router.resolve(url);
  const result = (await middleware({
    name: r.name,
    path: r.path,
    fullPath: url,
    params: r.params as Record<string, string>,
    matched: r.matched,
    query: {},
  })) as { path?: string; redirectCode?: number } | undefined;
  if (result === undefined) endNavigation();
  return {
    location: result?.path ?? null,
    status: result?.path ? result.redirectCode : 200,
    cookie: getMockCookieWrites("comvi_locale").at(-1) ?? null,
  };
}

describe("5.11 middleware on the real table (identity and direct entry with two records)", () => {
  it("/en/about is 200 and records the cookie", async () => {
    expect(await visit("/en/about")).toEqual({ location: null, status: 200, cookie: "en" });
  });

  it("/about is the public URL: 200, no cookie (step 4)", async () => {
    expect(await visit("/about")).toEqual({ location: null, status: 200, cookie: null });
  });

  it("another spelling of the default's prefixed page keeps the prefix (/en/ueber-uns)", async () => {
    expect(await visit("/en/ueber-uns")).toMatchObject({ location: "/en/about" });
  });

  it("another spelling of the public page drops nothing it did not have (/ueber-uns)", async () => {
    expect(await visit("/ueber-uns")).toMatchObject({ location: "/about" });
  });

  it("a client switch to /en/about lands without a redirect and records en", async () => {
    expect(await visit("/en/about", { server: false, start: "de" })).toEqual({
      location: null,
      status: 200,
      cookie: "en",
    });
  });
});

describe("5.11 helpers: links, canonical, hreflang and x-default unprefixed; the switch prefixed", () => {
  const onPage = (locale: string, name: string, path: string) => {
    const pages = PAGES();
    const { map, tables } = generateRoutes(pages, OPTIONS, {});
    setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
    setRouterOverride(createRouter({ history: createMemoryHistory(), routes: records(pages) }));
    useState("i18n-locale", () => locale).value = locale;
    setMockRoute({ name, path, fullPath: path, params: {} });
  };

  it("useLocalePath: the default's link is unprefixed", () => {
    onPage("de", "about___de", "/de/ueber-uns");
    expect(useLocalePath()("/about", "en")).toBe("/about");
    expect(useLocalePath()({ name: "about" }, "en")).toBe("/about");
    expect(useLocalePath()("/about", "de")).toBe("/de/ueber-uns");
  });

  it("useSwitchLocalePath: the switch to the default names its prefix", () => {
    onPage("de", "about___de", "/de/ueber-uns");
    expect(useSwitchLocalePath()("en")).toBe("/en/about");
    onPage("en", "about___en", "/en/about");
    expect(useSwitchLocalePath()("en")).toBe("/about");
    expect(useSwitchLocalePath()("de")).toBe("/de/ueber-uns");
  });

  it("<NuxtLinkLocale locale> to the default is the prefixed switch", () => {
    onPage("de", "about___de", "/de/ueber-uns");
    const link = mount(NuxtLinkLocale, { props: { to: "/about", locale: "en" } });
    expect(link.findComponent({ name: "NuxtLink" }).props("to")).toBe("/en/about");
  });

  it("useLocaleHead on /en/about: canonical and x-default are /about", () => {
    onPage("en", "about___en", "/en/about");
    const head = useLocaleHead({ origin: "https://a.test" }).value as {
      link: Array<Record<string, string>>;
    };
    expect(head.link).toEqual([
      { rel: "canonical", href: "https://a.test/about" },
      { rel: "alternate", hreflang: "en", href: "https://a.test/about" },
      { rel: "alternate", hreflang: "de", href: "https://a.test/de/ueber-uns" },
      { rel: "alternate", hreflang: "x-default", href: "https://a.test/about" },
    ]);
  });
});
