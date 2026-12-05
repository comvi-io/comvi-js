/**
 * A `setLocale()` of the app while the route middleware waits for a navigation's own switch.
 * The last call wins in the core: the navigation waits for it as for its own switch, lands on its
 * page in the locale that call leaves on screen (at that locale's URL), and the cookie is that
 * locale's, in every mode and whether the call's catalogs were loaded or not.
 *
 * REAL here: the route middleware and the module's first middleware, the router hook
 * (`utils/target.ts`), the plugin (it creates the instance, records a change outside a
 * navigation and hands the middleware the core's latest call), `@comvi/vue` + `@comvi/core`, and
 * vue-router 4 and 5. A stand-in: `#app` (tests/mocks/nuxt-app.ts) and Nuxt's
 * `_processingMiddleware` flag. No clocks: gates only.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, h } from "vue";
import * as router5 from "vue-router";
import * as router4 from "vue-router-4";
import type { NavigationGuardWithThis, RouteRecordRaw } from "vue-router";
import type { Loader } from "@comvi/core";
import type { VueI18n } from "@comvi/vue";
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
import { useCookie, useNuxtApp } from "#app";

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
  }) as unknown as Record<string, unknown>;
  const path = landOf(mode, "en", "home");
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

  const router = lib.createRouter({ history: lib.createMemoryHistory(), routes: routesOf(mode) });
  await router.push(path);
  // Nuxt's own client hooks around route middleware, the module's first middleware first.
  router.beforeEach(() => {
    nuxtApp._processingMiddleware = true;
  });
  router.beforeEach((to, from) => (start as never as (a: unknown, b: unknown) => never)(to, from));
  router.beforeEach((to, from) => middleware(to, from as never) as never);
  if (o.after) router.beforeEach(o.after);
  const ends: string[] = [];
  router.afterEach((to, _from, failure) => {
    delete nuxtApp._processingMiddleware;
    ends.push(`${to.fullPath}:${failure ? failure.type : "ok"}`);
    if (!failure) setMockRoute({ path: to.path, fullPath: to.fullPath });
  });
  router.onError(() => delete nuxtApp._processingMiddleware);
  setRouterOverride(router);
  setNavigateToRouter(router);
  setMockRoute({ path, fullPath: path });
  const from = o.noCookie ? 0 : getMockCookieWrites("comvi_locale").length;
  return {
    router,
    i18n,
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
        // Nothing has moved while the app's call loads: the old page, the old locale, no cookie.
        expect([s.look(), s.writes()]).toEqual([shown(mode, "en", "home"), []]);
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
        expect(s.look()).toEqual(shown(mode, "en", "home"));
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
        expect(s.ends).toContain(`${urlOf(mode, "fr", "account")}:8`);
      });

      it("the navigation is aborted after the call landed: the call's locale and cookie stay", async () => {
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
        // As a `setLocale()` outside a navigation: the text and the cookie, not the URL.
        expect(s.look()).toEqual({ ...shown(mode, "de", "home"), url: landOf(mode, "en", "home") });
      });

      it("control: the call with no navigation in progress changes the text and the cookie, not the URL", async () => {
        const s = await stand(lib, mode);
        await s.i18n.setLocale("de");
        await settle();
        expect([s.look(), s.writes()]).toEqual([
          { ...shown(mode, "de", "home"), url: landOf(mode, "en", "home") },
          ["de"],
        ]);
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
