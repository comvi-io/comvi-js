/**
 * A `setLocale()` of the app while the route middleware waits for a navigation's own switch.
 * With prefixes (`always`, `as-needed`) the app's `setLocale()` is a navigation to the page's URL
 * in that locale (the page of a navigation in progress, when its switch still loads), and the
 * route middleware switches. Under `never` it is the instance's own switch, and the last call
 * wins. Either way the page ends in the call's locale, at that locale's URL, with its cookie.
 *
 * REAL here: the route middleware and the module's first middleware, the router hook
 * (`utils/target.ts`), the plugin (it creates the instance, gives it the `setLocale()` that
 * navigates and records a change outside a navigation), `@comvi/vue` + `@comvi/core`, and
 * vue-router 4 and 5. A stand-in: `#app` (tests/mocks/nuxt-app.ts) and Nuxt's
 * `_processingMiddleware` flag. No clocks: gates only.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, h } from "vue";
import * as router5 from "vue-router";
import * as router4 from "vue-router-4";
import type { NavigationGuardWithThis, RouteRecordRaw } from "vue-router";
import type { Loader } from "@comvi/core";
import { useI18n, type VueI18n } from "@comvi/vue";
import middleware from "../src/runtime/middleware/i18n.global";
import start from "../src/runtime/middleware/start.global";
import * as nuxtAppMocks from "./mocks/nuxt-app";
import {
  getMockCookieWrites,
  mockRuntimeConfig,
  resetMocks,
  setLocaleOptions,
  setMockCookie,
  setMockI18n,
  setMockRoute,
  setNavigateToRouter,
  setRouterOverride,
} from "./mocks/nuxt-app";
import { setComviOptions } from "./mocks/comvi-options";
import { setHosts } from "./mocks/comvi-hosts";
import { setPathnames } from "./mocks/comvi-pathnames";
import { generateRoutes } from "../src/routes";
import type { PathnamesMap } from "../src/runtime/_vendor/locale-routing";
import type { NuxtPage } from "@nuxt/schema";
import { useCookie, useNuxtApp, useState } from "#app";

vi.unmock("../src/runtime/utils/locale");

type Mode = "always" | "as-needed" | "never";
const MODES: Mode[] = ["always", "as-needed", "never"];
const LIBS = [
  ["5", router5],
  ["4", router4 as unknown as typeof router5],
] as const;
const LOCALES = ["en", "fr", "de", "uk"];
const Stub = { render: () => h("div") };
const PAGES = ["home", "account"];
/** The page records per mode, and a record for every transit URL (as the module's options add). */
function routesOf(mode: Mode): RouteRecordRaw[] {
  const bare = PAGES.map((p) => ({ path: `/${p}`, component: Stub }));
  const prefixed = (locales: string[]) =>
    locales.flatMap((l) => PAGES.map((p) => ({ path: `/${l}/${p}`, component: Stub })));
  const transit = (locales: string[]) =>
    locales.map((l) => ({ path: `/${l}/:comvi(.*)*`, component: Stub }));
  if (mode === "never") return [...bare, ...transit(LOCALES)];
  if (mode === "always") return prefixed(LOCALES);
  return [...bare, ...prefixed(LOCALES.filter((l) => l !== "en")), ...transit(["en"])];
}
/** A locale link's URL to `page` (under `never` the transit URL). */
const urlOf = (mode: Mode, locale: string, page: string) =>
  mode === "as-needed" && locale === "en" ? `/${page}` : `/${locale}/${page}`;
/** The URL the page must END on in `locale`. */
const landOf = (mode: Mode, locale: string, page: string) =>
  mode === "always" || (mode === "as-needed" && locale !== "en")
    ? `/${locale}/${page}`
    : `/${page}`;

interface Gate {
  wait(): Promise<void>;
  open(): void;
  reached: Promise<void>;
}
function gate(): Gate {
  let open!: () => void;
  let reach!: () => void;
  const held = new Promise<void>((r) => (open = r));
  const reached = new Promise<void>((r) => (reach = r));
  return { wait: () => (reach(), held), open: () => open(), reached };
}
const settle = async () => {
  for (let i = 0; i < 200; i++) await Promise.resolve();
};
const cookie = () => useCookie("comvi_locale").value;
/** The real plugin and core on a real router at en's home page; `loaded` are switched to and back first. */
async function stand(
  lib: typeof router5,
  mode: Mode,
  o: {
    gates?: Record<string, Gate>;
    /** Locales whose catalog the loader refuses. */
    failing?: string[];
    loaded?: string[];
    /** A guard after the route middleware (a page middleware). */
    after?: NavigationGuardWithThis<undefined>;
    noCookie?: boolean;
    /** The app is still hydrating when the stand is handed over. */
    hydrating?: boolean;
    /** A guard before the module's middleware (an app's global middleware). */
    before?: NavigationGuardWithThis<undefined>;
    /** `useRoute()` keeps the old route after a navigation (Nuxt moves it once the page rendered). */
    lagRoute?: boolean;
    /** Page records instead of the mode's, and the map the module would write for them. */
    pages?: {
      routes: RouteRecordRaw[];
      map: PathnamesMap;
      names: [string, [string, string, string]][];
    };
    /** The page the stand starts on (default: en's home). */
    at?: string;
  } = {},
) {
  mockRuntimeConfig.public.comvi.locales = LOCALES;
  mockRuntimeConfig.public.comvi.localePrefix = mode;
  if (o.noCookie) setLocaleOptions({ localeCookie: false });
  else setMockCookie("comvi_locale", "en");
  const loader: Loader = async (locale) => {
    if (o.gates?.[locale]) await o.gates[locale].wait();
    if (o.failing?.includes(locale)) throw new Error(`no catalog for ${locale}`);
    return { hello: `hello-${locale}` };
  };
  setComviOptions({}, () => ({ loader, onError: () => {} }));
  const nuxtApp = Object.assign(useNuxtApp(), {
    vueApp: createApp({ render: () => null }),
    payload: {},
    hook: () => {},
    // Nuxt's hooks: the end of hydration never comes while the app awaits the call.
    hooks: { hookOnce: () => {} },
    runWithContext: <T>(fn: () => T) => fn(),
  }) as unknown as Record<string, unknown> & {
    vueApp: ReturnType<typeof createApp>;
    isHydrating?: boolean;
  };
  if (o.hydrating) nuxtApp.isHydrating = true;
  if (o.pages) setPathnames(o.pages.map, { unprefixed: [], names: o.pages.names });
  const router = lib.createRouter({
    history: lib.createMemoryHistory(),
    routes: o.pages ? o.pages.routes : routesOf(mode),
  });
  setRouterOverride(router);
  setNavigateToRouter(router);
  const path = o.at ?? landOf(mode, "en", "home");
  window.history.replaceState({}, "", path);
  const plugin = (await import("../src/runtime/plugin")).default;
  const { provide } = (await plugin.setup(nuxtApp as never)) as { provide: { i18n: VueI18n } };
  const i18n = provide.i18n;
  setMockI18n(i18n);
  for (const l of o.loaded ?? []) {
    await i18n.setLocale(l);
    await i18n.setLocale("en");
  }
  await settle();
  if (!o.noCookie) setMockCookie("comvi_locale", "en");

  await router.push(path);
  // Nuxt's own client hooks around route middleware, the module's first middleware first.
  router.beforeEach(() => {
    nuxtApp._processingMiddleware = true;
  });
  if (o.before) router.beforeEach(o.before);
  router.beforeEach((to, from) => (start as never as (a: unknown, b: unknown) => never)(to, from));
  router.beforeEach((to, from) => middleware(to, from as never) as never);
  if (o.after) router.beforeEach(o.after);
  const ends: string[] = [];
  router.afterEach((to, _from, failure) => {
    delete nuxtApp._processingMiddleware;
    ends.push(`${to.fullPath}:${failure ? failure.type : "ok"}`);
    if (!failure && !o.lagRoute) setMockRoute({ path: to.path, fullPath: to.fullPath });
  });
  router.onError(() => delete nuxtApp._processingMiddleware);
  const r = router.currentRoute.value;
  setMockRoute(
    o.pages
      ? {
          name: String(r.name),
          path: r.path,
          fullPath: r.fullPath,
          params: {},
          matched: r.matched as never,
        }
      : { path, fullPath: path },
  );
  const from = o.noCookie ? 0 : getMockCookieWrites("comvi_locale").length;
  return {
    router,
    i18n,
    nuxtApp,
    ends,
    look: () => ({
      url: router.currentRoute.value.fullPath,
      locale: i18n.locale,
      text: i18n.t("hello" as never) as string,
      cookie: o.noCookie ? undefined : cookie(),
    }),
    writes: () => (o.noCookie ? [] : getMockCookieWrites("comvi_locale").slice(from)),
  };
}
/** The page on screen while a call of the app loads during a navigation to the account page. */
const waiting = (mode: Mode) => (mode === "never" ? "account" : "home");
/** What the page shows; `cookieIs` `null`: the app has no locale cookie. */
const shown = (mode: Mode, locale: string, page: string, cookieIs: string | null = locale) => ({
  url: landOf(mode, locale, page),
  locale,
  text: `hello-${locale}`,
  cookie: cookieIs ?? undefined,
});

beforeEach(() => {
  resetMocks();
  window.history.replaceState({}, "", "/");
  vi.spyOn(nuxtAppMocks, "useHead").mockImplementation((input: unknown) => input as never);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe.each(LIBS)(
  "a setLocale() of the app during a navigation's switch, vue-router %s",
  (_, lib) => {
    describe.each(MODES)("%s", (mode) => {
      it("its catalogs still load: the navigation waits for it and lands in its locale", async () => {
        const fr = gate();
        const de = gate();
        const s = await stand(lib, mode, { gates: { fr, de } });
        const nav = s.router.push(urlOf(mode, "fr", "account"));
        await fr.reached;
        const direct = s.i18n.setLocale("de");
        await de.reached;
        await settle();
        // While the app's call loads: with prefixes it is a navigation that waits (the old page,
        // the old locale); under `never` the navigation has landed and the text follows the load.
        expect([s.look(), s.writes()]).toEqual([shown(mode, "en", waiting(mode)), []]);
        de.open();
        expect(await direct).toBeUndefined();
        await nav;
        await settle();
        expect(s.look()).toEqual(shown(mode, "de", "account"));
      });

      it("its catalogs are loaded (it switches inside the call): the navigation lands in its locale", async () => {
        const fr = gate();
        const s = await stand(lib, mode, { gates: { fr }, loaded: ["de"] });
        const nav = s.router.push(urlOf(mode, "fr", "account"));
        await fr.reached;
        await s.i18n.setLocale("de");
        await nav;
        await settle();
        expect(s.look()).toEqual(shown(mode, "de", "account"));
      });

      it("two calls, the second while the first loads: the last one's locale", async () => {
        const fr = gate();
        const de = gate();
        const uk = gate();
        const s = await stand(lib, mode, { gates: { fr, de, uk } });
        const nav = s.router.push(urlOf(mode, "fr", "account"));
        await fr.reached;
        void s.i18n.setLocale("de");
        await de.reached;
        await settle();
        void s.i18n.setLocale("uk");
        await uk.reached;
        await settle();
        expect(s.look()).toEqual(shown(mode, "en", waiting(mode)));
        uk.open();
        await nav;
        await settle();
        expect(s.look()).toEqual(shown(mode, "uk", "account"));
      });

      it("the call names the locale on screen (the app takes the switch back): the page, in that locale", async () => {
        const fr = gate();
        const s = await stand(lib, mode, { gates: { fr } });
        const nav = s.router.push(urlOf(mode, "fr", "account"));
        await fr.reached;
        await s.i18n.setLocale("en");
        await nav;
        await settle();
        expect([s.look(), s.writes()]).toEqual([shown(mode, "en", "account"), []]);
      });

      it("the call names the navigation's own locale: it lands there", async () => {
        const fr = gate();
        const s = await stand(lib, mode, { gates: { fr } });
        const nav = s.router.push(urlOf(mode, "fr", "account"));
        await fr.reached;
        const direct = s.i18n.setLocale("fr");
        await settle();
        fr.open();
        await direct;
        await nav;
        await settle();
        expect(s.look()).toEqual(shown(mode, "fr", "account"));
      });

      it("the call's catalogs fail: the locale on screen stays, and the page is its", async () => {
        const fr = gate();
        const de = gate();
        const s = await stand(lib, mode, { gates: { fr, de }, failing: ["de"] });
        const nav = s.router.push(urlOf(mode, "fr", "account"));
        await fr.reached;
        const direct = s.i18n.setLocale("de");
        await de.reached;
        de.open();
        expect(await direct).toBeInstanceOf(Error);
        await nav;
        await settle();
        expect([s.look(), s.writes()]).toEqual([shown(mode, "en", "account"), []]);
      });

      it("a newer navigation after the call wins over both", async () => {
        const fr = gate();
        const de = gate();
        const s = await stand(lib, mode, { gates: { fr, de }, loaded: ["uk"] });
        const nav = s.router.push(urlOf(mode, "fr", "account")).catch((e) => e);
        await fr.reached;
        void s.i18n.setLocale("de");
        await de.reached;
        await s.router.push(urlOf(mode, "uk", "home"));
        de.open();
        fr.open();
        await nav;
        await settle();
        expect(s.look()).toEqual(shown(mode, "uk", "home"));
        // (under `never` the first navigation had landed before the newer one began)
        if (mode !== "never") expect(s.ends).toContain(`${urlOf(mode, "fr", "account")}:8`);
      });

      it("an ordinary link in the locale on screen after the call: with prefixes the newer navigation wins; under `never` the call still lands", async () => {
        const fr = gate();
        const de = gate();
        const s = await stand(lib, mode, { gates: { fr, de } });
        const nav = s.router.push(urlOf(mode, "fr", "account")).catch((e) => e);
        await fr.reached;
        const direct = s.i18n.setLocale("de");
        await de.reached;
        await s.router.push(landOf(mode, "en", "account")).catch((e) => e);
        de.open();
        fr.open();
        expect(await direct).toBeUndefined();
        await nav;
        await settle();
        // With prefixes the call was a navigation, and the link is the newer one: its URL names
        // its locale. Under `never` no URL names a locale: the last `setLocale()` call is the app's.
        expect(s.look()).toEqual(shown(mode, mode === "never" ? "de" : "en", "account"));
      });

      it("a page middleware aborts the navigation after the call: as it does after a link's switch", async () => {
        const fr = gate();
        const s = await stand(lib, mode, {
          gates: { fr },
          loaded: ["de"],
          after: (to) => (to.path.endsWith("/account") ? false : undefined),
        });
        const nav = s.router.push(urlOf(mode, "fr", "account"));
        await fr.reached;
        await s.i18n.setLocale("de");
        await nav;
        await settle();
        // The page stays. With prefixes the call was a navigation, which commits its cookie
        // only when it lands; under `never` the call is recorded at once, as outside a navigation.
        expect(s.look()).toEqual({
          ...shown(mode, "de", "home", mode === "never" ? "de" : "en"),
          url: landOf(mode, "en", "home"),
        });
      });

      it("no navigation in progress: with prefixes the call navigates to the page's URL in the locale; under `never` the text and the cookie change", async () => {
        const s = await stand(lib, mode);
        expect(await s.i18n.setLocale("de")).toBeUndefined();
        await settle();
        expect([s.look(), s.writes()]).toEqual([shown(mode, "de", "home"), ["de"]]);
        // and back to the default locale, whose public path has no prefix under `as-needed`
        expect(await s.i18n.setLocale("en")).toBeUndefined();
        await settle();
        expect(s.look()).toEqual(shown(mode, "en", "home"));
      });

      it("its catalogs fail: resolves with the loader's Error once the navigation ended, the page and its URL stay", async () => {
        const s = await stand(lib, mode, { failing: ["de"] });
        const failure = await s.i18n.setLocale("de");
        await settle();
        expect(failure).toBeInstanceOf(Error);
        expect((failure as Error).message).toBe("no catalog for de");
        expect([s.look(), s.writes()]).toEqual([shown(mode, "en", "home"), []]);
        // With prefixes the call was a navigation: to de's URL, redirected back to the page on
        // screen, which the router ends as a duplicate (16).
        expect(s.ends).toEqual(mode === "never" ? [] : [`${landOf(mode, "en", "home")}:16`]);
      });

      it("two calls in a row: the last one's locale and URL, the first resolves with nothing", async () => {
        const de = gate();
        const s = await stand(lib, mode, { gates: { de } });
        const first = s.i18n.setLocale("de");
        await de.reached;
        const second = s.i18n.setLocale("uk");
        de.open();
        expect(await Promise.all([first, second])).toEqual([undefined, undefined]);
        await settle();
        expect(s.look()).toEqual(shown(mode, "uk", "home"));
      });

      it("the locale on screen, and a code that is no locale: no navigation", async () => {
        const s = await stand(lib, mode);
        expect(await s.i18n.setLocale("en")).toBeUndefined();
        expect(await s.i18n.setLocale("not a tag")).toBeInstanceOf(RangeError);
        await settle();
        expect([s.look(), s.writes(), s.ends]).toEqual([shown(mode, "en", "home"), [], []]);
      });

      it("a `v-model` on `locale` switches the same way", async () => {
        const s = await stand(lib, mode);
        const { locale } = s.nuxtApp.vueApp.runWithContext(() => useI18n());
        locale.value = "de";
        await settle();
        await new Promise((r) => setTimeout(r, 0));
        await settle();
        expect(s.look()).toEqual(shown(mode, "de", "home"));
      });

      // An app plugin, a page's `<script setup>` or a middleware of the first load awaits the
      // call before hydration ends: nothing may wait for that end.
      it.each(["de", "en"])(
        "a call during hydration (%s) settles at once: the text and the cookie, no navigation",
        async (code) => {
          const s = await stand(lib, mode, { hydrating: true });
          let settled = false;
          const call = s.i18n.setLocale(code).then((r) => ((settled = true), r));
          await settle();
          expect(settled).toBe(true);
          expect(await call).toBeUndefined();
          expect([s.look(), s.writes(), s.ends]).toEqual([
            { ...shown(mode, code, "home"), url: landOf(mode, "en", "home") },
            code === "en" ? [] : [code],
            [],
          ]);
        },
      );

      // An app's global middleware that applies a stored locale: a navigation from there would
      // run that middleware again, before the module's could switch.
      it("a call awaited in an app's middleware before the module's: the navigation runs once and ends", async () => {
        const calls: unknown[] = [];
        let runs = 0;
        const s = await stand(lib, mode, {
          before: async () => {
            // Counted on entry: bounds the run where each call starts a navigation.
            if (++runs > 5) return;
            calls.push(await s.i18n.setLocale("de"));
          },
        });
        const ended = await s.router.push(landOf(mode, "en", "account"));
        await settle();
        expect([runs, calls, ended, s.router.currentRoute.value.fullPath]).toEqual([
          1,
          [undefined],
          undefined,
          landOf(mode, "en", "account"),
        ]);
      });

      it("overtaken by a link whose catalogs fail: resolves with nothing, not that link's Error", async () => {
        const de = gate();
        const fr = gate();
        const s = await stand(lib, mode, { gates: { de, fr }, failing: ["fr"] });
        const call = s.i18n.setLocale("de");
        await de.reached;
        const link = s.router.push(urlOf(mode, "fr", "account"));
        await fr.reached;
        fr.open();
        await settle();
        de.open();
        expect(await call).toBeUndefined();
        await link;
        await settle();
        expect(s.look()).toEqual(shown(mode, "en", "account"));
      });

      it("after an awaited navigation whose page has not rendered yet: the call goes to that page", async () => {
        const s = await stand(lib, mode, { lagRoute: true });
        await s.router.push(landOf(mode, "en", "account"));
        expect(await s.i18n.setLocale("de")).toBeUndefined();
        await settle();
        expect(s.look()).toEqual(shown(mode, "de", "account"));
      });

      it("control: no call, the navigation's own switch lands", async () => {
        const fr = gate();
        const s = await stand(lib, mode, { gates: { fr } });
        const nav = s.router.push(urlOf(mode, "fr", "account"));
        await fr.reached;
        fr.open();
        await nav;
        await settle();
        expect(s.look()).toEqual(shown(mode, "fr", "account"));
      });
    });

    // A page with no URL in the new locale: switched off there by the map, or outside i18n.
    describe.each(["always", "as-needed"] as const)("no URL in the locale, %s", (mode) => {
      const MAP: PathnamesMap = { "/promo": { de: false }, "/internal": false };
      // The module's table for three pages, as the router gets it (records with their meta).
      const pages = () => {
        const list: NuxtPage[] = [
          { name: "home", path: "/home" },
          { name: "promo", path: "/promo" },
          { name: "internal", path: "/internal" },
        ];
        const { map, tables } = generateRoutes(
          list,
          { pathnames: MAP, locales: LOCALES, defaultLocale: "en", localePrefix: mode },
          {},
        );
        const routes = list.map(
          (r) => ({ path: r.path, name: r.name, meta: r.meta, component: Stub }) as RouteRecordRaw,
        );
        return { map: structuredClone(map), names: tables.names, routes };
      };
      it("a navigation in progress to a page with no URL in the call's locale: the call goes to the page on screen", async () => {
        const fr = gate();
        const s = await stand(lib, mode, { pages: pages(), gates: { fr } });
        const nav = s.router.push("/fr/promo").catch((e) => e);
        await fr.reached;
        const call = s.i18n.setLocale("de");
        await settle();
        fr.open();
        expect(await call).toBeUndefined();
        await nav;
        await settle();
        expect(s.look()).toEqual(shown(mode, "de", "home"));
      });

      it.each(["/promo", "/internal"])(
        "on %s (outside i18n, or switched off in de): the text and the cookie change, the URL stays, no throw",
        async (page) => {
          const p = pages();
          const s = await stand(lib, mode, {
            pages: p,
            at: page === "/internal" ? page : landOf(mode, "en", "promo"),
          });
          expect(await s.i18n.setLocale("de")).toBeUndefined();
          await settle();
          expect([s.look(), s.writes(), s.ends]).toEqual([
            {
              url: page === "/internal" ? page : landOf(mode, "en", "promo"),
              locale: "de",
              text: "hello-de",
              cookie: "de",
            },
            ["de"],
            [],
          ]);
        },
      );
    });

    // A page middleware of the app (after the module's) that applies a stored locale: the
    // instance's own switch, as in an app's middleware before the module's.
    it.each(["always", "as-needed"] as const)(
      "%s: a call awaited in a page's own middleware: the text and the cookie, no navigation, no hang",
      async (mode) => {
        const calls: unknown[] = [];
        let runs = 0;
        const s = await stand(lib, mode, {
          after: async (to) => {
            if (!to.path.endsWith("/account")) return;
            // Counted on entry: bounds the run where each call starts a navigation.
            if (++runs > 5) return;
            calls.push(await s.i18n.setLocale("de"));
          },
        });
        const ended = await s.router.push(landOf(mode, "en", "account"));
        await settle();
        expect([runs, calls, ended, s.ends, s.look(), s.writes()]).toEqual([
          1,
          [undefined],
          undefined,
          [`${landOf(mode, "en", "account")}:ok`],
          { ...shown(mode, "de", "account"), url: landOf(mode, "en", "account") },
          ["de"],
        ]);
      },
    );

    // With `comvi.domains` a locale another host serves has its URL on that host.
    it.each(["always", "as-needed"] as const)(
      "%s: a call to a locale another domain serves is a document load of that host's URL",
      async (mode) => {
        setHosts(
          {
            domains: [
              { domain: "a.test", defaultLocale: "en", locales: ["en", "fr", "uk"] },
              { domain: "b.test", defaultLocale: "de", locales: ["de"] },
            ],
          },
          false,
        );
        useState("comvi:host", () => "a.test");
        const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
        const s = await stand(lib, mode);
        const push = vi.spyOn(s.router, "push");
        expect(await s.i18n.setLocale("de")).toBeUndefined();
        await settle();
        expect([assign.mock.calls, push.mock.calls.length, s.ends, s.look().locale]).toEqual([
          [["https://b.test/de/home"]],
          0,
          [],
          "en",
        ]);
      },
    );

    it("`localeCookie: false`: the URL follows the call's locale all the same, and no cookie is touched", async () => {
      const fr = gate();
      const de = gate();
      const s = await stand(lib, "always", { gates: { fr, de }, noCookie: true });
      const nav = s.router.push("/fr/account");
      await fr.reached;
      void s.i18n.setLocale("de");
      await de.reached;
      de.open();
      await nav;
      await settle();
      expect(s.look()).toEqual(shown("always", "de", "account", null));
    });
  },
);
