/**
 * Routing contract 5.7 in `@comvi/nuxt` (lot D2): `comvi.trailingSlash` reaches every URL the
 * adapter produces (`localePath`, `switchLocalePath`, `localeRoute`, `<NuxtLinkLocale>`,
 * `useLocaleHead`, `useRouteConfig`, every middleware redirect: the pathname redirect, the root,
 * the reselection, the page outside i18n, the direct-entry spelling redirect), and the
 * middleware never redirects for a slash alone. The module's table in a REAL vue-router (5 and
 * 4): both spellings match one record (`strict` is off), so the identity rule ignores one slash.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import * as router5 from "vue-router";
import * as router4 from "vue-router-4";
import { mount } from "@vue/test-utils";
import middleware from "../src/runtime/middleware/i18n.global";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { useLocaleHead } from "../src/runtime/composables/useLocaleHead";
import { useLocaleRoute } from "../src/runtime/composables/useLocaleRoute";
import { useLocaleParams } from "../src/runtime/composables/useLocaleParams";
import { useRouteConfig } from "../src/runtime/composables/useRouteConfig";
import NuxtLinkLocale from "../src/runtime/components/NuxtLinkLocale";
import { generateRoutes } from "../src/routes";
import type { PathnamesMap } from "../src/runtime/_vendor/locale-routing";
import {
  endNavigation,
  fakeInstance,
  mockRuntimeConfig,
  resetMocks,
  setMockCookie,
  setMockI18n,
  setMockRequestHeaders,
  setMockRoute,
  setRouterOverride,
  useNuxtApp,
} from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { useState } from "#app";

const LOCALES = ["en", "de", "uk"];
const PAGES = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
  { name: "admin", path: "/admin" },
  { name: "news-id", path: "/news/:id()" },
  { name: "docs-path", path: "/docs/:path(.*)*" },
  { name: "file", path: "/v1.2" },
  { name: "post-slug", path: "/post/:slug()" },
];
const MAP: PathnamesMap = {
  "/about": { de: "/ueber-uns" },
  "/admin": false,
  "/news/[id]": { en: "/nachrichten/[id]", de: "/neu/[id]" },
  "/docs/[...path]": { de: "/doku/[...path]" },
  "/only": { de: false },
};
type Slash = boolean | undefined;

function app(map: PathnamesMap | undefined, slash: Slash, r: typeof router5 = router5) {
  const pages = [
    ...PAGES(),
    ...(map?.["/only"] ? [{ name: "only", path: "/only" }] : []),
    ...(map && "/news/sale" in map ? [{ name: "news-sale", path: "/news/sale" }] : []),
  ];
  mockRuntimeConfig.public.comvi.trailingSlash = slash;
  let routes: NuxtPage[];
  if (map) {
    const { map: effective, tables } = generateRoutes(
      pages,
      { pathnames: map, locales: LOCALES, defaultLocale: "en", localePrefix: "as-needed" },
      {},
    );
    setPathnames(structuredClone(effective), { unprefixed: [], names: tables.names });
    routes = pages;
  } else {
    setPathnames(undefined);
    // Without a map the module clones every page per prefixed locale (lot A).
    routes = [
      ...pages,
      ...["de", "uk"].flatMap((l) =>
        pages.map((p) => ({
          ...p,
          name: `${p.name}___${l}`,
          path: p.path === "/" ? `/${l}` : `/${l}${p.path}`,
        })),
      ),
    ];
  }
  const router = r.createRouter({
    history: r.createMemoryHistory(),
    routes: routes.map((p) => ({
      path: p.path,
      name: p.name,
      component: {},
      ...((p as { sensitive?: boolean }).sensitive ? { sensitive: true } : {}),
    })) as router5.RouteRecordRaw[],
  });
  setRouterOverride(router as never);
  return router;
}

/** The middleware for `url` as the router matched it. */
async function visit(
  url: string,
  o: { map?: PathnamesMap; slash?: Slash; server?: boolean; raw?: string; cookie?: string } = {},
) {
  const router = app("map" in o ? o.map : MAP, o.slash);
  vi.stubGlobal("__COMVI_TEST_SERVER__", o.server ?? true);
  setMockI18n(fakeInstance("en"));
  if (o.cookie) setMockCookie("comvi_locale", o.cookie);
  if (o.raw)
    (useNuxtApp() as { ssrContext?: unknown }).ssrContext = {
      event: { node: { req: { url: o.raw } }, context: {} },
    };
  const r = router.resolve(url);
  const result = (await middleware({
    name: r.name,
    path: r.path,
    fullPath: url,
    params: r.params as Record<string, string>,
    matched: r.matched,
    query: Object.fromEntries(new URL(url, "https://x.test").searchParams),
  })) as { path?: string; aborted?: { statusCode: number } } | undefined;
  if (result === undefined) endNavigation();
  return result?.aborted ? 404 : (result?.path ?? 200);
}

function on(url: string, locale: string, slash: Slash, map: PathnamesMap | undefined) {
  const router = app(map, slash);
  const r = router.resolve(url);
  setMockRoute({
    name: String(r.name),
    path: r.path,
    fullPath: url,
    params: r.params as never,
    matched: r.matched as never,
  });
  useState("i18n-locale", () => locale).value = locale;
}

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = LOCALES;
  mockRuntimeConfig.public.comvi.localeObjects = {};
  setMockRequestHeaders({ "sec-fetch-dest": "document" });
});
afterEach(() => setRouterOverride(null));

describe.each([
  ["with a map", MAP],
  ["without a map", undefined],
] as const)("links %s", (_, map) => {
  it.each([
    [true, "/de/", "/about/", "/de/news/7/", "/v1.2"],
    [false, "/de", "/about", "/de/news/7", "/v1.2"],
    [undefined, "/de", "/about", "/de/news/7", "/v1.2"],
  ] as const)("trailingSlash %s: localePath", (slash, root, about, news, file) => {
    on("/", "en", slash, map);
    const localePath = useLocalePath();
    expect(localePath("/", "de")).toBe(root);
    expect(localePath("/about", "en")).toBe(about);
    expect(localePath("/about?x=1#h", "en")).toBe(`${about}?x=1#h`);
    // The key with its translation: `/news/7` is `/neu/7` in German with a map.
    expect(localePath("/news/7", "de")).toBe(map ? news.replace("news", "neu") : news);
    // A literal dot in the last segment keeps no slash.
    expect(localePath("/v1.2", "en")).toBe(file);
  });

  it.each([true, false])("trailingSlash %s: the dot rule on a dotted parameter value", (slash) => {
    on("/", "en", slash, map);
    // A literal dot in the last segment's VALUE keeps no slash; `%2E` is no dot.
    expect(useLocalePath()("/news/node.js", "de")).toBe(
      map ? "/de/neu/node.js" : "/de/news/node.js",
    );
    expect(useLocalePath()("/news/node%2Ejs", "de")).toBe(
      (map ? "/de/neu/node%2Ejs" : "/de/news/node%2Ejs") + (slash ? "/" : ""),
    );
    // A dot in an earlier segment does not count.
    expect(useLocalePath()("/news/v1.2/x", "de")).toBe(
      (map ? "/de/news/v1.2/x" : "/de/news/v1.2/x") + (slash ? "/" : ""),
    );
  });

  it.each([true, false, undefined])('trailingSlash %s: "" is no URL; the root is "/"', (slash) => {
    on("/", "en", slash, map);
    expect(useLocalePath()("", "de")).toBe("");
    expect(useLocaleRoute()("", "de")).toBeUndefined();
    expect(useLocalePath()("/", "en")).toBe("/");
    // The D2 fix round S5: a route location whose `path` is "" is "no URL" too.
    expect(useLocalePath()({ path: "" }, "de")).toBe("");
    expect(useLocalePath()({ path: "", query: { a: "1" } }, "de")).toBe("");
    expect(useLocaleRoute()({ path: "" }, "de")).toBeUndefined();
    const link = mount(NuxtLinkLocale, { props: { to: { path: "" }, locale: "de" } });
    expect(link.find("a").attributes("href")).toBeUndefined();
    expect(link.find("a").attributes("aria-disabled")).toBe("true");
    // fix N6: useRouteConfig too.
    expect(useRouteConfig().getPathname({ locale: "de", href: "" })).toBe("");
    expect(useRouteConfig().getPathname({ locale: "en", href: "/" })).toBe("/");
  });

  it.each([
    [true, "/de/", "/en/"],
    [false, "/de", "/en"],
  ] as const)("trailingSlash %s: the switch from the root", (slash, de, en) => {
    on("/", "uk", slash, map);
    expect(useSwitchLocalePath()("de")).toBe(de);
    // A named switch to the default names its prefix (2.4).
    expect(useSwitchLocalePath()("en")).toBe(en);
  });

  it.each([
    [true, "/uk/about/"],
    [false, "/uk/about"],
  ] as const)("trailingSlash %s: <NuxtLinkLocale> and localeRoute", (slash, uk) => {
    on("/about", "en", slash, map);
    const link = mount(NuxtLinkLocale, { props: { to: "/about", locale: "uk" } });
    expect(link.find("a").attributes("href")).toBe(uk);
    expect(useLocaleRoute()("/about", "uk")?.fullPath).toBe(uk);
  });

  it.each([
    [true, "https://x.test/about/", "https://x.test/de/", "https://x.test/uk/about/"],
    [false, "https://x.test/about", "https://x.test/de", "https://x.test/uk/about"],
  ] as const)("trailingSlash %s: canonical and hreflang", (slash, canonical, deRoot, uk) => {
    on("/about", "en", slash, map);
    const head = useLocaleHead({ baseUrl: "https://x.test" }).value as {
      link: Array<Record<string, string>>;
    };
    expect(head.link[0]).toEqual({ rel: "canonical", href: canonical });
    expect(head.link).toContainEqual({ rel: "alternate", hreflang: "uk", href: uk });
    on("/", "en", slash, map);
    const root = useLocaleHead({ baseUrl: "https://x.test" }).value as {
      link: Array<Record<string, string>>;
    };
    expect(root.link).toContainEqual({ rel: "alternate", hreflang: "de", href: deRoot });
  });

  it.each([
    [true, "/de/about/"],
    [false, "/de/about"],
  ] as const)("trailingSlash %s: useRouteConfig().getPathname", (slash, de) => {
    on("/", "en", slash, map);
    // `useRouteConfig` is prefix-only (lot A): no map lookup.
    expect(useRouteConfig().getPathname({ locale: "de", href: "/about" })).toBe(de);
  });

  it.each([
    [true, "/de/post/hallo/"],
    [false, "/de/post/hallo"],
  ] as const)("trailingSlash %s: a switch with useLocaleParams off the map", (slash, de) => {
    on("/post/hello", "en", slash, map);
    useLocaleParams({ de: { slug: "hallo" } });
    expect(useSwitchLocalePath()("de")).toBe(de);
  });
});

describe("the middleware's redirects carry the policy; a slash alone never redirects", () => {
  it.each([
    [true, "/de/ueber-uns/"],
    [false, "/de/ueber-uns"],
    [undefined, "/de/ueber-uns"],
  ] as const)("trailingSlash %s: a pathname redirect", async (slash, to) => {
    expect(await visit("/de/about", { slash, cookie: "de" })).toBe(to);
  });

  it.each([true, false, undefined])(
    "trailingSlash %s: either spelling of the page's own URL is answered where it stands",
    async (slash) => {
      for (const url of ["/de/ueber-uns", "/de/ueber-uns/", "/about", "/about/", "/de", "/de/"])
        for (const map of [MAP, undefined]) {
          const own = map ? url : url.replace("ueber-uns", "about");
          expect(await visit(own, { slash, map, cookie: "de" }), `${own} map ${!!map}`).toBe(200);
        }
      for (const url of ["/docs/a/b", "/docs/a/b/", "/de/doku/a/b/", "/nachrichten/7/"])
        expect(await visit(url, { slash }), url).toBe(200);
    },
  );

  it.each([
    [true, "/de/"],
    [false, "/de"],
  ] as const)("trailingSlash %s: the root", async (slash, to) => {
    for (const map of [MAP, undefined])
      expect(await visit("/", { slash, map, cookie: "de" })).toBe(to);
  });

  it.each([
    [true, "/about/"],
    [false, "/about"],
  ] as const)("trailingSlash %s: the default's prefix dropped", async (slash, to) => {
    for (const map of [MAP, undefined]) expect(await visit("/en/about", { slash, map })).toBe(to);
  });

  it.each([
    [true, "/news/7/"],
    [false, "/news/7"],
  ] as const)("trailingSlash %s: the redirect to a page outside i18n", async (slash, to) => {
    const outside: PathnamesMap = { "/news/[id]": false };
    expect(await visit("/news/7/", { slash, map: outside })).toBe(200);
    // Under `true` `/news/7` is answered where it stands (one slash is never a redirect).
    expect(await visit("/news/7", { slash, map: outside })).toBe(200);
    const owner: PathnamesMap = { "/news/[id]": { en: "/nachrichten/[id]" }, "/news/sale": false };
    // A canonical owner outside i18n: one unprefixed redirect there.
    expect(
      await visit("/nachrichten/sale", {
        slash,
        map: owner,
      }),
    ).toBe(to.replace("7", "sale"));
  });

  it.each([
    [true, "/uk/only/"],
    [false, "/uk/only"],
  ] as const)("trailingSlash %s: the reselection (5.3)", async (slash, to) => {
    // `redirectOn: "all"`: the cookie's de is off for the page; Accept-Language picks uk.
    const detection = mockRuntimeConfig.public.comvi.localeDetection;
    if (detection) detection.redirectOn = "all";
    setMockRequestHeaders({ "sec-fetch-dest": "document", "accept-language": "uk" });
    expect(await visit("/only", { slash, map: { "/only": { de: false } }, cookie: "de" })).toBe(to);
  });

  it.each([
    [true, "/de/doku/x/"],
    [false, "/de/doku/x"],
  ] as const)("trailingSlash %s: the direct-entry spelling redirect", async (slash, to) => {
    // The request line spells the page's URL another way (`%64` for `d`): an HTTP redirect to
    // the page's URL, the slash by the policy.
    expect(await visit("/de/doku/x", { slash, raw: "/de/%64oku/x", cookie: "de" })).toBe(to);
  });
});

describe("vue-router: one record for both spellings (strict off), on 5 and 4", () => {
  it.each([
    ["5", router5],
    ["4", router4 as unknown as typeof router5],
  ] as const)("vue-router %s", (_, r) => {
    const router = app(MAP, true, r);
    for (const [url, name] of [
      ["/de/ueber-uns", "about___de"],
      ["/de/ueber-uns/", "about___de"],
      ["/de", "index___de"],
      ["/de/", "index___de"],
      ["/de/neu/7/", "news-id___de"],
      ["/docs/a/b/", "docs-path"],
    ] as const)
      expect(router.resolve(url).name, url).toBe(name);
  });
});
