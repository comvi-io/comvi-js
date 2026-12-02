/**
 * Lot D1-Nuxt item C, routing contract 5.4 (`comvi.domains`): the route table does not depend on
 * the host (design note C.1: prefixed clones for every locale, unprefixed records for the top
 * default and each domain default whose path differs; names C.2); the helpers write each URL for
 * its destination (this host when it serves the locale, else the locale's home, absolute); the
 * host is the same on the server and in the browser; the middleware's cross-domain redirect
 * (the contract matrix pins its answers: `routing-policy-contract.test.ts`); hostile hosts.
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
import { useLocaleRoute } from "../src/runtime/composables/useLocaleRoute";
import { useLocaleParams } from "../src/runtime/composables/useLocaleParams";
import NuxtLinkLocale from "../src/runtime/components/NuxtLinkLocale";
import { useTranslation } from "../src/runtime/server/utils/useTranslation";
import {
  domainsUnprefixed,
  type DomainConfig,
  type PathnamesMap,
} from "../src/runtime/_vendor/locale-routing";
import {
  endNavigation,
  fakeInstance,
  getMockCookieWrites,
  mockRuntimeConfig,
  resetMocks,
  setMockCookie,
  setMockI18n,
  setMockRequestHeaders,
  setMockRoute,
  setRouterOverride,
  useNuxtApp,
  useState,
} from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { setHosts } from "./mocks/comvi-hosts";
import { setNitroRuntimeConfig } from "./mocks/nitro-imports";
import { setComviOptions } from "./mocks/comvi-options";

vi.mock("h3", () => ({
  getCookie: () => undefined,
  getHeader: (event: { headers: Record<string, string> }, name: string) =>
    event.headers[name.toLowerCase()],
  getQuery: () => ({}),
}));

const LOCALES = ["en", "de", "fr"];
const DOMAINS: DomainConfig[] = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
  { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  { domain: "c.test:8080", defaultLocale: "fr", locales: ["fr"] },
];
const MAP: PathnamesMap = { "/about": { de: "/ueber", fr: "/a-propos" } };
const PAGES = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
];
const OPTIONS = {
  pathnames: MAP,
  locales: LOCALES,
  defaultLocale: "en",
  localePrefix: "as-needed" as const,
  domains: DOMAINS,
};
const U = domainsUnprefixed("as-needed", LOCALES, "en", DOMAINS)!;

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
  Object.assign(mockRuntimeConfig.public.comvi, { locales: LOCALES, localeObjects: {} });
});

describe("5.4 route table: host-independent (C.1), names C.2", () => {
  it("prefixed clones for every locale; unprefixed records for the defaults whose path differs", () => {
    const pages = PAGES();
    const { tables } = generateRoutes(pages, OPTIONS, {});
    expect(pages.map((p) => [p.name, p.path])).toEqual([
      ["index___en", "/en"],
      ["about___en", "/en/about"],
      ["index", "/"],
      ["about", "/about"],
      ["index___de", "/de"],
      ["about___de", "/de/ueber"],
      ["about___de___default", "/ueber"],
      ["index___fr", "/fr"],
      ["about___fr", "/fr/a-propos"],
      ["about___fr___default", "/a-propos"],
    ]);
    const names = new Map(tables.names);
    expect(names.get("about___de___default")).toEqual(["about", "/about", "de"]);
    expect(U).toEqual(["en", "de", "fr"]);
  });

  it.each([5, 4] as const)("vue-router %i matches each URL of the table", (major) => {
    const pages = PAGES();
    generateRoutes(pages, OPTIONS, {});
    const router =
      major === 5
        ? createRouter({ history: createMemoryHistory(), routes: records(pages) })
        : (createRouter4({
            history: createMemoryHistory4(),
            routes: records(pages) as never,
          }) as unknown as ReturnType<typeof createRouter>);
    for (const [url, name] of [
      ["/ueber", "about___de___default"],
      ["/a-propos", "about___fr___default"],
      ["/en/about", "about___en"],
      ["/fr/a-propos", "about___fr"],
    ])
      expect(router.resolve(url).name, url).toBe(name);
  });
});

/** The page on screen for helpers, on `host` (the server render's, handed to the browser). */
function onPage(host: string, locale: string, name: string, path: string, server = true) {
  // A page load of its own (the state of another page's host not kept).
  resetMocks();
  Object.assign(mockRuntimeConfig.public.comvi, { locales: LOCALES, localeObjects: {} });
  const pages = PAGES();
  const { map, tables } = generateRoutes(pages, OPTIONS, {});
  setPathnames(structuredClone(map), { unprefixed: U, names: tables.names });
  setRouterOverride(createRouter({ history: createMemoryHistory(), routes: records(pages) }));
  setHosts({ domains: DOMAINS }, server);
  vi.stubGlobal("__COMVI_TEST_SERVER__", server);
  setMockRequestHeaders({ host });
  useState("i18n-locale", () => locale).value = locale;
  setMockRoute({ name, path, fullPath: path, params: {} });
}

describe("5.4 helpers: the destination first, then the prefix by its default", () => {
  it("useLocalePath: this host when it serves the locale, else the home, absolute", () => {
    onPage("a.test", "en", "about", "/about");
    expect(useLocalePath()("/about", "de")).toBe("/de/ueber");
    expect(useLocalePath()("/about", "fr")).toBe("https://c.test:8080/a-propos");
    expect(useLocalePath()({ name: "about" }, "fr")).toBe("https://c.test:8080/a-propos");
    onPage("b.test", "de", "about___de___default", "/ueber");
    expect(useLocalePath()("/about", "de")).toBe("/ueber");
    expect(useLocalePath()("/about", "en")).toBe("https://a.test/about");
  });

  it("the named switch keeps the prefix across domains (op 1)", () => {
    onPage("a.test", "en", "about", "/about");
    expect(useSwitchLocalePath()("fr")).toBe("https://c.test:8080/fr/a-propos");
    expect(useSwitchLocalePath()("de")).toBe("/de/ueber");
    expect(useSwitchLocalePath()("en")).toBe("/about");
  });

  it("useLocaleRoute: another domain's URL is no route here", () => {
    onPage("a.test", "en", "about", "/about");
    expect(useLocaleRoute()("/about", "fr")).toBeUndefined();
    expect(useLocaleRoute()("/about", "de")?.path).toBe("/de/ueber");
  });

  it("<NuxtLinkLocale> to a locale on another domain: an external absolute link", () => {
    onPage("a.test", "en", "about", "/about");
    const away = mount(NuxtLinkLocale, { props: { to: "/about", locale: "fr" } });
    expect(away.findComponent({ name: "NuxtLink" }).props()).toMatchObject({
      to: "https://c.test:8080/fr/a-propos",
      external: true,
    });
    const here = mount(NuxtLinkLocale, { props: { to: "/about", locale: "de" } });
    expect(here.findComponent({ name: "NuxtLink" }).props()).toMatchObject({
      to: "/de/ueber",
      external: false,
    });
  });

  it("useLocaleHead: an origin is not read with domains, so not even a malformed one throws", () => {
    onPage("b.test", "de", "about___de___default", "/ueber");
    for (const origin of ["https://site.test/shop", "https://site.test:abc"])
      expect(() => useLocaleHead({ origin }).value).not.toThrow();
  });

  it("useLocaleHead: canonical and hreflang on each locale's home, absolute (x-default the top default's)", () => {
    onPage("b.test", "de", "about___de___default", "/ueber");
    const head = useLocaleHead({ origin: "https://ignored.test" }).value as {
      link: Array<Record<string, string>>;
    };
    expect(head.link).toEqual([
      { rel: "canonical", href: "https://b.test/ueber" },
      { rel: "alternate", hreflang: "en", href: "https://a.test/about" },
      { rel: "alternate", hreflang: "de", href: "https://b.test/ueber" },
      { rel: "alternate", hreflang: "fr", href: "https://c.test:8080/a-propos" },
      { rel: "alternate", hreflang: "x-default", href: "https://a.test/about" },
    ]);
  });
});

describe("5.4 the host is the same on the server and in the browser (hydration)", () => {
  it("the browser reads the host the server resolved, not its own location", () => {
    onPage("a.test", "en", "about", "/about", true);
    const server = useLocalePath()("/about", "fr");
    expect(useState("comvi:host").value).toBe("a.test");
    // The browser of the same page (the payload's state kept); its `location.host` differs.
    vi.stubGlobal("__COMVI_TEST_SERVER__", false);
    setHosts({ domains: DOMAINS }, false);
    expect(location.host).not.toBe("a.test");
    expect(useLocalePath()("/about", "fr")).toBe(server);
  });

  it("without a server render the browser's own host", () => {
    onPage("a.test", "en", "about", "/about", false);
    expect(useState("comvi:host").value).toBeUndefined();
    useLocalePath()("/about", "fr");
    expect(useState("comvi:host").value).toBe(location.host);
  });

  it("X-Forwarded-Host: ignored without trustForwardedHost, honoured with it", () => {
    onPage("evil.test", "en", "about", "/about");
    setMockRequestHeaders({ host: "b.test", "x-forwarded-host": "a.test" });
    expect(useLocalePath()("/about", "de")).toBe("/ueber");
    onPage("b.test", "en", "about", "/about");
    setHosts({ domains: DOMAINS, trustForwardedHost: true });
    setMockRequestHeaders({ host: "b.test", "x-forwarded-host": "a.test, b.test" });
    expect(useLocalePath()("/about", "de")).toBe("/de/ueber");
  });
});

/** The middleware on `host` for `url`, the module's table in a real router. */
async function visit(
  host: string,
  url: string,
  o: { server?: boolean; headers?: Record<string, string>; trust?: boolean } = {},
) {
  const pages = PAGES();
  const { map, tables } = generateRoutes(pages, OPTIONS, {});
  setPathnames(structuredClone(map), { unprefixed: U, names: tables.names });
  const server = o.server ?? true;
  vi.stubGlobal("__COMVI_TEST_SERVER__", server);
  setHosts({ domains: DOMAINS, trustForwardedHost: o.trust }, server);
  setMockRequestHeaders({ host, ...o.headers });
  if (!server) useState("comvi:host", () => host);
  setMockI18n(fakeInstance("en"));
  const router = createRouter({ history: createMemoryHistory(), routes: records(pages) });
  const r = router.resolve(url);
  const result = (await middleware({
    name: r.name,
    path: r.path,
    fullPath: url,
    params: r.params as Record<string, string>,
    matched: r.matched,
    query: {},
  })) as { path?: string; redirectCode?: number; external?: boolean } | undefined;
  if (result === undefined) endNavigation();
  const pending = (useNuxtApp() as { _comviCookie?: { value: string } })._comviCookie;
  return {
    location: result?.path ?? null,
    status: result?.path ? result.redirectCode : 200,
    external: !!result?.external,
    cookie: getMockCookieWrites("comvi_locale").at(-1) ?? pending?.value ?? null,
    locale: useNuxtApp().$i18n.locale as string,
  };
}

describe("5.4 middleware (beyond the matrix)", () => {
  it("a client navigation to a locale this host does not serve: external, no cookie, no switch", async () => {
    expect(await visit("a.test", "/fr/a-propos", { server: false })).toEqual({
      location: "https://c.test:8080/fr/a-propos",
      status: 307,
      external: true,
      cookie: null,
      locale: "en",
    });
  });

  it("a domain default's unprefixed record on another host is that host's default's path", async () => {
    // `/ueber` on a.test is de's record; a.test's default en: one redirect to en's URL.
    expect(await visit("a.test", "/ueber")).toMatchObject({ location: "/about", locale: "en" });
  });

  it("the domain default's prefix dropped on its home: the destination writes the cookie", async () => {
    expect(await visit("c.test:8080", "/fr/a-propos")).toMatchObject({
      location: "/a-propos",
      cookie: "fr",
      status: 307,
    });
  });
});

describe("5.4 hostile hosts never produce a URL outside the configured list", () => {
  const configured = new Set(DOMAINS.map((d) => "https://" + d.domain));
  const origins = (text: string | null) =>
    [...String(text).matchAll(/https?:\/\/[^/"\s>]+/g)].map((m) => new URL(m[0]).origin);

  it.each([
    ["evil.test", {}],
    ["a.test", { "x-forwarded-host": "evil.test, a.test" }],
    ["a.test@evil.test", {}],
    ["a.test/evil", {}],
    ["evil.test", { "x-forwarded-host": "a.test" }],
  ])("Host %s %j", async (host, headers) => {
    for (const url of ["/fr/a-propos", "/de/ueber", "/", "/about"]) {
      resetMocks();
      Object.assign(mockRuntimeConfig.public.comvi, { locales: LOCALES, localeObjects: {} });
      const answer = await visit(host, url, { headers });
      for (const origin of origins(answer.location))
        expect(configured, `${host} ${url}`).toContain(origin);
    }
    // With trustForwardedHost the forwarded host is still matched against the list.
    resetMocks();
    const trusted = await visit(host, "/fr/a-propos", { headers, trust: true });
    for (const origin of origins(trusted.location)) expect(configured).toContain(origin);
  });
});

describe("5.4 useTranslation(event): the host's locales (Nitro's #comvi/hosts)", () => {
  it("Accept-Language en on b.test (de only) is de", async () => {
    setComviOptions({}, () => ({ loader: async () => ({}) }));
    setHosts({ domains: DOMAINS });
    setNitroRuntimeConfig({ public: { comvi: { ...mockRuntimeConfig.public.comvi } } });
    const event = {
      path: "/api/x",
      headers: { host: "b.test", "accept-language": "en" },
      context: {},
    };
    expect((await useTranslation(event as never)).locale).toBe("de");
    const other = { ...event, headers: { host: "a.test", "accept-language": "en" }, context: {} };
    expect((await useTranslation(other as never)).locale).toBe("en");
  });

  it("without domains the host chooses nothing", async () => {
    setComviOptions({}, () => ({ loader: async () => ({}) }));
    setNitroRuntimeConfig({ public: { comvi: { ...mockRuntimeConfig.public.comvi } } });
    const event = {
      path: "/api/x",
      headers: { host: "b.test", "accept-language": "en" },
      context: {},
    };
    expect((await useTranslation(event as never)).locale).toBe("en");
  });
});

it("a cookie the browser holds for another domain's locale is not this host's choice", async () => {
  setMockCookie("comvi_locale", "fr");
  expect(await visit("b.test", "/")).toMatchObject({ location: null, locale: "de" });
});

describe("5.9 on the server Nuxt follows the middleware's redirect inside the same request", () => {
  it("the run for the redirect's target sets no Link header on that redirect's response", async () => {
    const pages = PAGES();
    const { map, tables } = generateRoutes(pages, OPTIONS, {});
    setPathnames(structuredClone(map), { unprefixed: U, names: tables.names });
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    setHosts({ domains: DOMAINS, alternateLinks: true }, true);
    setMockRequestHeaders({ host: "b.test" });
    setMockI18n(fakeInstance("en"));
    const headers: Record<string, string> = {};
    // ONE request: one event, both runs
    (useNuxtApp() as { ssrContext?: unknown }).ssrContext = {
      event: {
        node: { res: { setHeader: (n: string, v: string) => (headers[n] = v) } },
        context: {},
      },
    };
    const router = createRouter({ history: createMemoryHistory(), routes: records(pages) });
    const run = async (url: string) => {
      const r = router.resolve(url);
      return (await middleware({
        name: r.name,
        path: r.path,
        fullPath: url,
        params: r.params as Record<string, string>,
        matched: r.matched,
        query: {},
      })) as { path?: string } | undefined;
    };
    expect((await run("/about"))?.path).toBe("/ueber");
    // Nuxt's router follows the redirect on the server: the target's run answers nothing new
    expect(await run("/ueber")).toBeUndefined();
    expect(headers).toEqual({});
  });
});

describe("fix round B1/S6: the host on a render no domain asked for", () => {
  it("a prerender of a page under domains answers the refusal the module turns into a build error", () => {
    onPage("a.test", "en", "about", "/about");
    vi.stubGlobal("__COMVI_TEST_PRERENDER__", true);
    expect(() => useLocalePath()("/about", "fr")).toThrow(
      expect.objectContaining({ statusCode: 500, statusMessage: "comvi domain_static" }),
    );
  });

  it('no Host (Nitro\'s cache wrapper): the server hands over "", and the browser renders as the server did', () => {
    onPage("a.test", "en", "about", "/about");
    setMockRequestHeaders({});
    const server = useLocalePath()("/about", "de");
    expect(useState("comvi:host").value).toBe("");
    vi.stubGlobal("__COMVI_TEST_SERVER__", false);
    setHosts({ domains: DOMAINS }, false);
    expect(useLocalePath()("/about", "de")).toBe(server);
    expect(useState("comvi:host").value).toBe("");
  });

  it("no Host at all under domains: a warning in production too (a cache wrapper rendered the page)", () => {
    onPage("a.test", "en", "about", "/about");
    setMockRequestHeaders({});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    useLocalePath()("/about", "de");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain("no `Host` header");
  });

  it("development warns once a page renders for a host that is no domain", () => {
    onPage("evil.test", "en", "about", "/about");
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    useLocalePath()("/about", "de");
    useLocalePath()("/about", "fr");
    expect(warn).toHaveBeenCalledTimes(1);
    // the request's host is not printed
    expect(String(warn.mock.calls[0]![0])).toContain("a host that is no domain");
    expect(String(warn.mock.calls[0]![0])).not.toContain("evil.test");
  });
});

describe("fix round S1: useLocaleHead with domains, a page off the map with useLocaleParams", () => {
  /** b.test's German `/shop/[item]` (no map entry): its router routes, real. */
  const shop = (host: string) => {
    const pages: NuxtPage[] = [...PAGES(), { name: "shop-item", path: "/shop/:item()" }];
    const { map, tables } = generateRoutes(pages, OPTIONS, {});
    resetMocks();
    Object.assign(mockRuntimeConfig.public.comvi, { locales: LOCALES, localeObjects: {} });
    setPathnames(structuredClone(map), { unprefixed: U, names: tables.names });
    const router = createRouter({ history: createMemoryHistory(), routes: records(pages) });
    setRouterOverride(router);
    setHosts({ domains: DOMAINS }, true);
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    setMockRequestHeaders({ host });
    useState("i18n-locale", () => "de").value = "de";
    const r = router.resolve("/shop/x-de");
    setMockRoute({
      name: r.name as string,
      path: r.path,
      fullPath: r.path,
      params: r.params as never,
      matched: r.matched as never,
    });
    useLocaleParams({ de: { item: "x-de" }, en: { item: "x-en" }, fr: { item: "x-fr" } });
  };
  const links = (origin?: string) =>
    (useLocaleHead(origin ? { origin } : {}).value as { link: Array<Record<string, string>> }).link;

  it("canonical and every hreflang on each locale's home, prefixed by that home's default", () => {
    shop("b.test");
    expect(links("https://example.com")).toEqual([
      { rel: "canonical", href: "https://b.test/shop/x-de" },
      { rel: "alternate", hreflang: "en", href: "https://a.test/shop/x-en" },
      { rel: "alternate", hreflang: "de", href: "https://b.test/shop/x-de" },
      { rel: "alternate", hreflang: "fr", href: "https://c.test:8080/shop/x-fr" },
      { rel: "alternate", hreflang: "x-default", href: "https://a.test/shop/x-en" },
    ]);
  });

  it.each(["evil.test", "b.test@evil.test", "", "a.test"])(
    "no head URL takes its origin from the request (Host %j), with or without origin",
    (host) => {
      for (const given of [undefined, "https://example.com"]) {
        shop(host);
        const configured = new Set(DOMAINS.map((d) => "https://" + d.domain));
        const all = links(given).map((l) => new URL(l.href).origin);
        expect(all.length).toBeGreaterThan(0);
        for (const origin of all) expect(configured).toContain(origin);
      }
    },
  );
});

describe("fix round S4: mutants the matrix let live", () => {
  it("(b) with-map's hasUrl decides at the destination (a first segment the host's default would leave bare)", async () => {
    const withMap = await import("../src/runtime/routing/with-map");
    setPathnames({ "/[section]/x": {} }, { unprefixed: U, names: [] });
    const { domainDestOf } = await import("../src/runtime/_vendor/locale-routing");
    const config = {
      locales: LOCALES,
      defaultLocale: "en",
      localePrefix: "as-needed" as const,
      destOf: domainDestOf(DOMAINS, "en", "b.test", "https:"),
    };
    const ref = { key: "/[section]/x", captures: { section: "fr" } };
    // on b.test German has no prefix: `/fr/x` would read as French
    expect(withMap.hasUrl(ref, "de", config)).toBe(false);
    expect(withMap.hasUrl(ref, "de", { ...config, destOf: undefined })).toBe(true);
  });

  it("(c) never + domains without a map: hreflang per locale's home, one per URL", () => {
    resetMocks();
    Object.assign(mockRuntimeConfig.public.comvi, {
      locales: ["en", "de", "uk"],
      localePrefix: "never",
      localeObjects: {},
    });
    const D = [
      { domain: "a.test", defaultLocale: "en", locales: ["en", "uk"] },
      { domain: "b.test", defaultLocale: "de", locales: ["de"] },
    ];
    setHosts({ domains: D }, true);
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    setMockRequestHeaders({ host: "a.test" });
    useState("i18n-locale", () => "en").value = "en";
    setMockRoute({ name: "about", path: "/about", fullPath: "/about", params: {} });
    const head = useLocaleHead().value as { link: Array<Record<string, string>> };
    expect(head.link).toEqual([
      { rel: "canonical", href: "https://a.test/about" },
      { rel: "alternate", hreflang: "en", href: "https://a.test/about" },
      { rel: "alternate", hreflang: "de", href: "https://b.test/about" },
      { rel: "alternate", hreflang: "x-default", href: "https://a.test/about" },
    ]);
  });

  it("(d) useTranslation reads the request path's custom prefix", async () => {
    setComviOptions({}, () => ({ loader: async () => ({}) }));
    Object.assign(mockRuntimeConfig.public.comvi, {
      locales: LOCALES,
      localePrefixes: { fr: "/francais" },
    });
    const event = { path: "/francais/x", headers: { host: "x.test" }, context: {} };
    expect((await useTranslation(event as never)).locale).toBe("fr");
  });
});

describe("the payload carries the matched configured domain, never the request's raw host", () => {
  it.each([
    ["evil.test", ""],
    ["<script>evil.test", ""],
    ["a.test@evil.test", ""],
    ["A.TEST", "a.test"],
    ["b.test", "b.test"],
  ])("Host %j: comvi:host is %j", (host, stored) => {
    onPage(host, "en", "about", "/about");
    useLocalePath()("/about", "de");
    expect(useState("comvi:host").value).toBe(stored);
    expect(JSON.stringify(useState("comvi:host").value)).not.toContain("evil");
  });
});

describe("owner 02.12, case 8: the cookie rule with domains", () => {
  it("the cookie's locale served by another host: hasUrl asks at that locale's home; the page has a URL there, so this host's prefixed URL writes as before, on this host only", async () => {
    setMockCookie("comvi_locale", "fr");
    expect(
      await visit("a.test", "/de/ueber", { headers: { "sec-fetch-dest": "document" } }),
    ).toMatchObject({ location: null, cookie: "de", external: false });
  });

  it("the page with no URL in the cookie's locale on any host keeps it (a map where fr is off is refused for a domain default, so the rule meets it through `keepsCookie` alone)", async () => {
    const { keepsCookie } = await import("./mocks/comvi-pathnames");
    const pages = PAGES();
    const { map, tables } = generateRoutes(pages, OPTIONS, {});
    setPathnames(structuredClone(map), { unprefixed: U, names: tables.names });
    setHosts({ domains: DOMAINS }, true);
    const config = {
      locales: LOCALES,
      defaultLocale: "en",
      localePrefix: "as-needed" as const,
      destOf: (l: string) => (l === "fr" ? "https://c.test:8080" : undefined),
    };
    const page = { key: "/about", captures: {} } as never;
    expect(keepsCookie("de", "fr", page, config as never)).toBe(false);
  });
});
