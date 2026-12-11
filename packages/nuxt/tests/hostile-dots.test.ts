/**
 * D.5 with dot segments in `@comvi/nuxt` (the release review's blocker, asked of this adapter
 * too): every URL `localePath`, `localeRoute`, `switchLocalePath`, `<NuxtLinkLocale>`,
 * `useLocaleHead` and the route middleware's redirects emit
 * for the shared hostile table (`/..//evil.com`, `/%2e%2e//evil.com`, …) is PARSED against a
 * base: same origin, a pathname with one leading `/`, under the locale's prefix where it has
 * one. The record `redirect` rewriting of `routes.ts` gets the same table. A REAL vue-router
 * (5) resolves every target, as in the app.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import * as router5 from "vue-router";
import { mount } from "@vue/test-utils";
import { BASE, HOSTILE_HREFS, HOSTILE_OBJECTS, unsafe } from "@comvi/test-utils/hostileHrefs";
import middleware from "../src/runtime/middleware/i18n.global";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { useLocaleHead } from "../src/runtime/composables/useLocaleHead";
import { useLocaleRoute } from "../src/runtime/composables/useLocaleRoute";
import NuxtLinkLocale from "../src/runtime/components/NuxtLinkLocale";
import { generateRoutes } from "../src/routes";
import type { LocalePrefixMode, PathnamesMap } from "../src/runtime/_vendor/locale-routing";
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

const LOCALES = ["en", "de"];
const PAGES = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
  { name: "x", path: "/x" },
];
const MAP: PathnamesMap = { "/about": { de: "/ueber-uns" } };
const MODES: LocalePrefixMode[] = ["always", "as-needed", "never", "prefix-and-default"];
type Slash = boolean | undefined;
interface Case {
  mode: LocalePrefixMode;
  map?: PathnamesMap;
  slash: Slash;
  prefixes?: Record<string, string>;
}

function app(c: Case) {
  const pages = PAGES();
  Object.assign(mockRuntimeConfig.public.comvi, {
    locales: LOCALES,
    localeObjects: {},
    localePrefix: c.mode,
    trailingSlash: c.slash,
    localePrefixes: c.prefixes,
  });
  let routes: NuxtPage[] = pages;
  if (c.map) {
    const { map: effective, tables } = generateRoutes(
      pages,
      {
        pathnames: c.map,
        locales: LOCALES,
        defaultLocale: "en",
        localePrefix: c.mode,
        localePrefixes: c.prefixes,
      },
      {},
    );
    setPathnames(structuredClone(effective), {
      unprefixed: c.mode === "never" ? LOCALES : [],
      names: tables.names,
    });
  } else {
    setPathnames(undefined);
    if (c.mode !== "never")
      routes = [
        ...pages,
        ...LOCALES.flatMap((l) => {
          const p = c.prefixes?.[l] ?? "/" + l;
          return pages.map((r) => ({
            ...r,
            name: `${r.name}___${l}`,
            path: r.path === "/" ? p : `${p}${r.path}`,
          }));
        }),
      ];
  }
  routes = [...routes, { name: "all", path: "/:all(.*)*" }];
  const router = router5.createRouter({
    history: router5.createMemoryHistory(),
    routes: routes.map((p) => ({ path: p.path, name: p.name, component: {} })),
  });
  setRouterOverride(router as never);
  return router;
}

function on(c: Case, url: string, locale: string) {
  const r = app(c).resolve(url);
  setMockRoute({
    name: String(r.name),
    path: r.path,
    fullPath: url,
    params: r.params as never,
    matched: r.matched as never,
  });
  useState("i18n-locale", () => locale).value = locale;
}

/** The prefix a URL of `locale` carries (`switching`: a named switch). */
function prefixFor(c: Case, locale: string, switching: boolean): string | undefined {
  if (c.mode === "never") return undefined;
  if (!switching && c.mode !== "always" && locale === "en") return undefined;
  return c.prefixes?.[locale] ?? "/" + locale;
}

const CASES: Case[] = MODES.flatMap((mode) =>
  [undefined, MAP].flatMap((map) =>
    [undefined, true, false].flatMap((slash) =>
      [undefined, { de: "/deutsch" }].map((prefixes) => ({ mode, map, slash, prefixes })),
    ),
  ),
);
const name = (c: Case) => `${c.mode} map=${!!c.map} ts=${c.slash} prefixes=${!!c.prefixes}`;

beforeEach(() => {
  resetMocks();
  setMockRequestHeaders({ "sec-fetch-dest": "document" });
});
afterEach(() => setRouterOverride(null));

const HREFS: unknown[] = [
  ...HOSTILE_HREFS,
  ...HOSTILE_OBJECTS.map(({ pathname, search, hash, query }) => ({
    path: pathname + (search ?? ""),
    ...(hash ? { hash: "#" + hash } : {}),
    ...(query ? { query } : {}),
  })),
];

describe.each(CASES.map((c) => [name(c), c] as const))("hostile hrefs, %s", (_, c) => {
  it("localePath, localeRoute, <NuxtLinkLocale>, getPathname, switchLocalePath, useLocaleHead", () => {
    const failures: string[] = [];
    let headLinks = 0;
    const check = (api: string, url: string | undefined, prefix?: string) => {
      if (!url) return;
      const bad = unsafe(url, prefix);
      if (bad) failures.push(`${api}: ${bad}`);
    };
    for (const current of LOCALES) {
      on(c, "/", current);
      for (const href of HREFS)
        for (const locale of LOCALES) {
          const at = `${JSON.stringify(href)} ${current} -> ${locale}`;
          const own = prefixFor(c, locale, false);
          check(`localePath ${at}`, useLocalePath()(href as never, locale), own);
          check(`localeRoute ${at}`, useLocaleRoute()(href as never, locale)?.fullPath, own);
          const link = mount(NuxtLinkLocale, { props: { to: href as never, locale } });
          check(
            `<NuxtLinkLocale> ${at}`,
            link.find("a").attributes("href"),
            prefixFor(c, locale, locale !== current),
          );
          link.unmount();
        }
      for (const path of HOSTILE_HREFS) {
        on(c, path, current);
        for (const target of LOCALES)
          check(
            `switchLocalePath ${JSON.stringify(path)} ${current} -> ${target}`,
            useSwitchLocalePath()(target),
            prefixFor(c, target, target !== current),
          );
        const head = useLocaleHead({ origin: BASE }).value as {
          link?: Array<Record<string, string>>;
        };
        // Per page: the canonical, and outside `never` an hreflang per locale and x-default.
        const shown = (head.link ?? []).filter((l) => l.href);
        const want = c.mode === "never" ? ["canonical"] : ["canonical", ...LOCALES, "x-default"];
        const got = shown.map((l) => (l.rel === "canonical" ? "canonical" : l.hreflang));
        if (got.join() !== want.join())
          failures.push(`useLocaleHead ${JSON.stringify(path)}: links ${got.join()}`);
        for (const l of head.link ?? [])
          if (l.href) {
            headLinks++;
            check(
              `useLocaleHead ${l.rel} ${l.hreflang ?? ""} ${JSON.stringify(path)}`,
              l.href,
              l.hreflang && l.hreflang !== "x-default"
                ? prefixFor(c, l.hreflang, false)
                : undefined,
            );
          }
      }
    }
    // Every page's head links were looked at.
    expect(headLinks).toBeGreaterThanOrEqual(HOSTILE_HREFS.length * LOCALES.length);
    expect(failures.slice(0, 15)).toEqual([]);
  });

  it("the route middleware's redirect targets, on the router's path and on the raw request line", async () => {
    const failures: string[] = [];
    for (const url of HOSTILE_HREFS.filter((h) => !/[\t\n\r]/.test(h)))
      for (const raw of [false, true]) {
        resetMocks();
        setMockRequestHeaders({ "sec-fetch-dest": "document" });
        const router = app(c);
        vi.stubGlobal("__COMVI_TEST_SERVER__", true);
        setMockI18n(fakeInstance("en"));
        setMockCookie("comvi_locale", "de");
        if (raw)
          (useNuxtApp() as { ssrContext?: unknown }).ssrContext = {
            event: { node: { req: { url } }, context: {} },
          };
        const r = router.resolve(url);
        const result = (await middleware({
          name: r.name,
          path: r.path,
          fullPath: url,
          params: r.params as Record<string, string>,
          matched: r.matched,
          query: {},
        })) as { path?: string } | string | undefined;
        if (result === undefined) endNavigation();
        const target = typeof result === "string" ? result : result?.path;
        // A redirect's target is safe; an answer in place leaves the URL as requested, so that
        // URL itself must be safe. Under `always` an unprefixed URL is always redirected.
        const bad = target ? unsafe(target) : unsafe(url) && `answered in place: ${unsafe(url)}`;
        if (bad) failures.push(`middleware ${JSON.stringify(url)} raw=${raw}: ${bad}`);
        if (c.mode === "always" && !target)
          failures.push(`middleware ${JSON.stringify(url)} raw=${raw}: no redirect under always`);
      }
    expect(failures.slice(0, 15)).toEqual([]);
  });
});

describe("routes.ts: a record's redirect with dot segments", () => {
  it.each(MODES)("%s", (mode) => {
    const failures: string[] = [];
    const pages: NuxtPage[] = HOSTILE_HREFS.filter((h) => !/[\t\n\r]/.test(h)).map(
      (redirect, i) => ({
        name: `r${i}`,
        path: `/r${i}`,
        redirect,
      }),
    );
    // `generateRoutes` rewrites the list it is given (it returns the map and the tables).
    const out: NuxtPage[] = [...pages, { name: "about", path: "/about" }];
    generateRoutes(
      out,
      { pathnames: MAP, locales: LOCALES, defaultLocale: "en", localePrefix: mode },
      {},
    );
    for (const p of out)
      if (typeof p.redirect === "string") {
        const locale = /___(\w+)$/.exec(p.name ?? "")?.[1] ?? "en";
        const bad = unsafe(p.redirect, prefixFor({ mode, slash: undefined }, locale, false));
        if (bad) failures.push(`${p.name}: ${bad}`);
      }
    // Per source record, the records the mode makes of it, each with its redirect.
    const suffixes = {
      always: ["___de", "___en"],
      "as-needed": ["", "___de"],
      never: [""],
      "prefix-and-default": ["", "___de", "___en"],
    }[mode];
    for (const source of pages) {
      const made = out
        .filter((p) => p.name === source.name || p.name?.startsWith(`${source.name}___`))
        .map((p) => [p.name!.slice(source.name!.length), typeof p.redirect] as const)
        .sort();
      expect(made, source.name).toEqual(suffixes.map((x) => [x, "string"]));
    }
    expect(failures).toEqual([]);
  });
});
