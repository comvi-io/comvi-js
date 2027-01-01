/**
 * Navigations that overlap, as Nuxt runs them: a real vue-router (4 and 5) with ONE `beforeEach`
 * that runs the route middleware the way Nuxt's router plugin does in a production client
 * (`nuxt/dist/pages/runtime/plugins/router.js`, 3.21 and 4.6): the processing flag set at the
 * guard's start, every middleware in one loop (`true` → the next one, `false` → aborted, any
 * other answer → the guard's own, a throw → an Error), the flag deleted in `afterEach` and
 * `onError`; and `navigateTo()` by Nuxt's rule (the location while the flag is set, a real
 * navigation otherwise). The module's first middleware runs first, then the app's own global
 * middleware, the i18n middleware, the page's middleware. The instance is the real core with a
 * loader the test gates, and the harness's stand-in (an overtaken load ends at its gate).
 *
 * The router cancels a superseded navigation only when its guard ends, and follows a redirect a
 * cancelled navigation's guard answers with: what a superseded run still does is done over the
 * newer navigation.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { h } from "vue";
import * as router5 from "vue-router";
import * as router4 from "vue-router-4";
import type { RouteLocationNormalized, RouteRecordRaw, RouterHistory } from "vue-router";
import { createI18n } from "@comvi/core";
import middleware from "../src/runtime/middleware/i18n.global";
import start from "../src/runtime/middleware/start.global";
import { rulesFirst } from "../src/runtime/route-rules";
import { anchorPops } from "./anchor-pop";
import {
  mockRuntimeConfig,
  resetMocks,
  setLocaleOptions,
  setMockCookie,
  setMockI18n,
  setMockRoute,
  navigations,
  navigateTo,
  setNavigateToRouter,
  setRouterOverride,
} from "./mocks/nuxt-app";
import { useCookie, useNuxtApp } from "#app";
import { setHosts } from "./mocks/comvi-hosts";
import { setPathnames } from "./mocks/comvi-pathnames";

type Mw = (to: RouteLocationNormalized, from: RouteLocationNormalized) => unknown;
const Stub = { render: () => h("div") };
const LOCALES = ["en", "uk", "de", "fr"];
const PAGES = ["home", "admin", "plurals", "about", "x"];
const ROUTES: RouteRecordRaw[] = [
  { path: "/", component: Stub },
  { path: "/login", component: Stub },
  ...PAGES.map((p) => ({ path: `/${p}`, component: Stub })),
  ...LOCALES.flatMap((l) => [
    { path: `/${l}`, component: Stub },
    { path: `/${l}/login`, component: Stub },
    ...PAGES.map((page) => ({ path: `/${l}/${page}`, component: Stub })),
  ]),
];
interface Gate {
  wait(): Promise<void>;
  open(): void;
  reached: Promise<void>;
  hit: boolean;
}
function gate(): Gate {
  let open!: () => void;
  let reach!: () => void;
  const held = new Promise<void>((r) => (open = r));
  const g: Gate = {
    hit: false,
    wait: () => ((g.hit = true), reach(), held),
    open: () => open(),
    reached: new Promise<void>((r) => (reach = r)),
  };
  return g;
}
const settle = async () => {
  for (let i = 0; i < 80; i++) await Promise.resolve();
};
const idle = async () => {
  await settle();
  await new Promise((r) => setTimeout(r, 0));
  await settle();
};

/** The real core: a loader the test gates per locale (an ungated locale loads at once). */
function realInstance(gates: Record<string, Gate>) {
  return createI18n({
    locale: "en",
    messages: { en: { hi: "en" } },
    loader: async (locale) => {
      if (gates[locale]) await gates[locale].wait();
      return { hi: locale };
    },
    onError: () => {},
  });
}
/** The harness's instance of `locale-switch-real-router.test.ts` (an overtaken load ends at its gate). */
function mockInstance(gates: Record<string, Gate>) {
  let token = 0;
  const instance = {
    locale: "en",
    async setLocale(next: string): Promise<Error | undefined> {
      const mine = ++token;
      if (next !== instance.locale && gates[next]) await gates[next].wait();
      if (mine === token) instance.locale = next;
      return undefined;
    },
  };
  return instance;
}

const app = () => useNuxtApp() as Record<string, unknown>;
interface Stand {
  router: router5.Router;
  i18n: { locale: string; setLocale(l: string): Promise<Error | undefined> };
  history: RouterHistory;
  ends: string[];
  errors: unknown[];
  ran: string[];
}
async function stand(
  path: string,
  o: {
    /** The app's own global middleware, before Comvi's. */
    before?: Mw[];
    /** The page middleware of a route, after Comvi's. */
    page?: (to: RouteLocationNormalized) => Mw[];
    gates?: Record<string, Gate>;
    trail?: string[];
    lib?: typeof router5;
    kind?: "memory" | "web" | "hash";
    /** Called with the history before the router is created (`anchorPops`). */
    onHistory?: (history: RouterHistory) => void;
    mock?: boolean;
    prefix?: "always" | "as-needed" | "never" | "prefix-and-default";
    /** `false`: the module's first middleware is not in the chain (it was never registered). */
    first?: boolean;
  } = {},
): Promise<Stand> {
  const lib = o.lib ?? router5;
  const history =
    o.kind === "web"
      ? lib.createWebHistory("/app/")
      : o.kind === "hash"
        ? lib.createWebHashHistory()
        : lib.createMemoryHistory();
  o.onHistory?.(history);
  mockRuntimeConfig.public.comvi.localePrefix = o.prefix ?? "always";
  const router = lib.createRouter({ history, routes: ROUTES });
  for (const entry of [...(o.trail ?? []), path]) await router.push(entry);
  const i18n = o.mock ? mockInstance(o.gates ?? {}) : realInstance(o.gates ?? {});
  setMockI18n(i18n);
  setMockCookie("comvi_locale", "en");
  const ends: string[] = [];
  const errors: unknown[] = [];
  const ran: string[] = [];
  const comvi: Mw = (to, from) => (middleware as unknown as Mw)(to, from);
  router.beforeEach(async (to, from) => {
    app()._processingMiddleware = true;
    const list = [
      ...(o.first === false ? [] : [start as unknown as Mw]),
      ...(o.before ?? []),
      comvi,
      ...(o.page?.(to) ?? []),
    ];
    for (const mw of list) {
      let result: unknown;
      try {
        result = await mw(to, from);
      } catch (err) {
        return err as Error;
      }
      if (result === true) continue;
      if (result === false) return false;
      if (result) return result as never;
    }
    ran.push(`all:${to.fullPath}`);
  });
  router.afterEach((to, _from, failure) => {
    delete app()._processingMiddleware;
    ends.push(`${to.fullPath}:${failure ? failure.type : "ok"}`);
    if (!failure) setMockRoute({ path: to.path, fullPath: to.fullPath });
  });
  router.onError((e) => {
    delete app()._processingMiddleware;
    errors.push(e);
  });
  setRouterOverride(router);
  setNavigateToRouter(router);
  setMockRoute({ path, fullPath: path });
  return { router: router as never, i18n, history, ends, errors, ran };
}
const cookie = () => useCookie("comvi_locale").value;
const at = (s: Stand) => [s.router.currentRoute.value.fullPath, s.history.location, s.i18n.locale];
const LIBS = [
  ["5", router5],
  ["4", router4 as unknown as typeof router5],
] as const;
const KINDS = ["memory", "web", "hash"] as const;

beforeEach(() => {
  resetMocks();
  setHosts();
  mockRuntimeConfig.public.comvi.locales = LOCALES;
  window.history.replaceState({}, "", "/app/");
});

describe.each(LIBS)("overlapping navigations, vue-router %s", (_, lib) => {
  describe.each([
    ["the real core", false],
    ["the stand-in instance", true],
  ] as const)("%s", (_name, mock) => {
    it.each(["push", "replace"] as const)(
      "a superseded switch's page middleware never runs: the newer navigation lands (%s)",
      async (method) => {
        const uk = gate();
        const de = gate();
        const reached: string[] = [];
        const s = await stand("/en/admin", {
          lib,
          mock,
          gates: { uk, de },
          page: (to) =>
            to.path === "/uk/admin" ? [() => (reached.push(to.path), navigateTo("/en/login"))] : [],
        });
        const a = s.router[method]("/uk/admin").catch((e) => e);
        await uk.reached;
        const b = s.router.push("/de/home").catch((e) => e);
        await de.reached;
        uk.open();
        await settle();
        de.open();
        const [fa] = await Promise.all([a, b]);
        await idle();
        expect([...at(s), cookie(), navigations, reached, s.errors.length]).toEqual([
          "/de/home",
          "/de/home",
          "de",
          "de",
          [],
          [],
          0,
        ]);
        // the superseded push resolves, with a failure a caller can test
        expect(lib.isNavigationFailure(fa)).toBe(true);
      },
    );

    it.each(KINDS)("the same when the superseded navigation is a Back (%s)", async (kind) => {
      const uk = gate();
      const de = gate();
      const reached: string[] = [];
      const s = await stand("/en/admin", {
        lib,
        mock,
        kind,
        trail: ["/uk/admin"],
        gates: { uk, de },
        page: (to) =>
          to.path === "/uk/admin" ? [() => (reached.push(to.path), navigateTo("/en/login"))] : [],
      });
      try {
        s.router.back();
        await uk.reached;
        const b = s.router.push("/de/home").catch((e) => e);
        await de.reached;
        uk.open();
        await settle();
        de.open();
        await b;
        await idle();
        expect([...at(s), navigations, reached, s.errors.length]).toEqual([
          "/de/home",
          "/de/home",
          "de",
          [],
          [],
          0,
        ]);
      } finally {
        s.history.destroy();
      }
    });

    it("a forced push to the URL on screen while a switch loads: the switch's page middleware never runs, the page stays", async () => {
      const uk = gate();
      const reached: string[] = [];
      const s = await stand("/en/admin", {
        lib,
        mock,
        gates: { uk },
        page: (to) =>
          to.path === "/uk/admin" ? [() => (reached.push(to.path), navigateTo("/en/login"))] : [],
      });
      const a = s.router.push("/uk/admin").catch((e) => e);
      await uk.reached;
      const b = s.router.push({ path: "/en/admin", force: true }).catch((e) => e);
      // the newer navigation has reached the middleware when the older load ends
      await idle();
      uk.open();
      const [fa, fb] = await Promise.all([a, b]);
      await idle();
      expect([...at(s), cookie(), navigations, reached, s.errors.length, fb]).toEqual([
        "/en/admin",
        "/en/admin",
        "en",
        "en",
        [],
        [],
        0,
        undefined,
      ]);
      expect(lib.isNavigationFailure(fa, lib.NavigationFailureType.cancelled)).toBe(true);
    });

    it("a forced push to the URL on screen, held in the app's middleware and superseded: its page middleware never runs", async () => {
      const held = gate();
      const reached: string[] = [];
      let forced = true;
      const s = await stand("/en/admin", {
        lib,
        mock,
        before: [async (to) => void (to.path === "/en/admin" && forced && (await held.wait()))],
        page: (to) =>
          to.path === "/en/admin" && forced
            ? [() => (reached.push(to.path), navigateTo("/en/login"))]
            : [],
      });
      const a = s.router.push({ path: "/en/admin", force: true }).catch((e) => e);
      await held.reached;
      const b = s.router.push("/de/home").catch((e) => e);
      await idle();
      held.open();
      const [fa] = await Promise.all([a, b]);
      forced = false;
      await idle();
      expect([...at(s), cookie(), navigations, reached, s.errors.length]).toEqual([
        "/de/home",
        "/de/home",
        "de",
        "de",
        [],
        [],
        0,
      ]);
      expect(lib.isNavigationFailure(fa, lib.NavigationFailureType.cancelled)).toBe(true);
    });

    it.each(
      KINDS.flatMap(
        (k) =>
          [
            [k, false],
            [k, true],
          ] as const,
      ),
    )(
      "Back, Back while the first target loads: the URL and the page agree (%s, the first Back waits in the app's middleware: %s)",
      async (kind, earlier) => {
        const de = gate();
        const first = gate();
        let n = 0;
        const s = await stand("/en/home", {
          lib,
          mock,
          kind,
          trail: ["/uk/home", "/de/home"],
          gates: { de },
          before: earlier ? [async () => void (++n === 1 && (await first.wait()))] : [],
        });
        try {
          s.router.back();
          await (earlier ? first.reached : de.reached);
          s.router.back();
          await idle();
          if (earlier) {
            first.open();
            await idle();
          }
          de.open();
          await idle();
          expect([...at(s), cookie(), s.errors.length]).toEqual([
            "/uk/home",
            "/uk/home",
            "uk",
            "uk",
            0,
          ]);
        } finally {
          s.history.destroy();
        }
      },
    );

    it.each(["web", "hash"] as const)(
      "Back, a link while it loads, then Back and Forward: each lands (%s)",
      async (kind) => {
        const de = gate();
        const s = await stand("/en/home", { lib, mock, kind, trail: ["/de/home"], gates: { de } });
        try {
          const seen: string[][] = [];
          const look = () => seen.push([s.router.currentRoute.value.fullPath, s.history.location]);
          s.router.back();
          await de.reached;
          await s.router.push("/en/plurals").catch(() => {});
          de.open();
          await idle();
          look();
          s.router.back();
          await idle();
          look();
          s.router.forward();
          await idle();
          look();
          expect(seen).toEqual([
            ["/en/plurals", "/en/plurals"],
            ["/de/home", "/de/home"],
            ["/en/plurals", "/en/plurals"],
          ]);
        } finally {
          s.history.destroy();
        }
      },
    );

    it.each(KINDS)(
      "`router.go(-3)`, then `router.go(1)` while the first target loads (%s)",
      async (kind) => {
        const fr = gate();
        const s = await stand("/en/home", {
          lib,
          mock,
          kind,
          trail: ["/fr/home", "/uk/home", "/de/home"],
          gates: { fr },
        });
        try {
          s.router.go(-3);
          await fr.reached;
          s.router.go(1);
          await idle();
          fr.open();
          await idle();
          expect([...at(s), s.errors.length]).toEqual(["/uk/home", "/uk/home", "uk", 0]);
        } finally {
          s.history.destroy();
        }
      },
    );

    it("a traversal the app's middleware redirects, superseded while the redirect's catalogs load", async () => {
      const de = gate();
      let armed = false;
      let pop!: () => void;
      const s = await stand("/en/home", {
        lib,
        mock,
        gates: { de },
        onHistory: (history) => (pop = anchorPops(history)),
        before: [
          (to) => (armed && to.fullPath === "/en/home" ? ((armed = false), "/de/home") : undefined),
        ],
      });
      armed = true;
      pop();
      await de.reached;
      await s.router.push("/uk/home").catch(() => {});
      de.open();
      await idle();
      expect([...at(s), s.errors.length]).toEqual(["/uk/home", "/uk/home", "uk", 0]);
    });

    it("the user's navigateTo() during the wait navigates, and a later one too", async () => {
      const uk = gate();
      const s = await stand("/en/admin", { lib, mock, gates: { uk } });
      const pending = s.router.push("/uk/admin").catch(() => {});
      await uk.reached;
      await navigateTo("/en/home");
      uk.open();
      await pending;
      await idle();
      expect([...at(s), navigations]).toEqual(["/en/home", "/en/home", "en", ["/en/home"]]);
      await navigateTo("/en/about");
      await idle();
      expect([...at(s), navigations]).toEqual([
        "/en/about",
        "/en/about",
        "en",
        ["/en/home", "/en/about"],
      ]);
    });

    it("the newer navigation's locale is named by a query parameter: its redirect records it", async () => {
      setLocaleOptions({ localeDetection: { queryParam: "lang" } });
      const uk = gate();
      const de = gate();
      const s = await stand("/about", { lib, mock, prefix: "as-needed", gates: { uk, de } });
      const a = s.router.push("/uk/about").catch(() => {});
      await uk.reached;
      const b = s.router.push("/home?lang=de").catch(() => {});
      await de.reached;
      uk.open();
      await settle();
      de.open();
      await Promise.all([a, b]);
      await idle();
      expect([s.router.currentRoute.value.path, s.i18n.locale, cookie()]).toEqual([
        "/de/home",
        "de",
        "de",
      ]);
    });

    it("the older navigation's end leaves the cookie the newer one decided: /uk/home loads, then /de/home whose catalog is in", async () => {
      const uk = gate();
      const s = await stand("/en/home", { lib, mock, gates: { uk } });
      // de is in the instance already
      await s.i18n.setLocale("de");
      await s.i18n.setLocale("en");
      const a = s.router.push("/uk/home").catch(() => {});
      await uk.reached;
      const b = s.router.push("/de/home").catch(() => {});
      uk.open();
      await Promise.all([a, b]);
      await idle();
      expect([...at(s), cookie()]).toEqual(["/de/home", "/de/home", "de", "de"]);
    });

    it("a navigation whose redirect decided the cookie and whose page middleware then aborts: no later navigation writes it", async () => {
      setLocaleOptions({ localeDetection: { queryParam: "lang" } });
      const s = await stand("/about", {
        lib,
        mock,
        prefix: "as-needed",
        page: (to) => (to.path === "/de/home" ? [() => false] : []),
      });
      // `/home?lang=de` is redirected to `/de/home`, whose run decides the cookie; then aborted.
      await s.router.push("/home?lang=de").catch(() => {});
      await idle();
      expect([s.router.currentRoute.value.path, cookie()]).toEqual(["/about", "en"]);
      await s.router.push("/x");
      await idle();
      expect([s.router.currentRoute.value.path, s.i18n.locale, cookie()]).toEqual([
        "/x",
        "en",
        "en",
      ]);
    });

    it("three navigations, two superseded in one burst, the third's locale named by the query", async () => {
      setLocaleOptions({ localeDetection: { queryParam: "lang" } });
      const uk = gate();
      const de = gate();
      const fr = gate();
      const s = await stand("/about", { lib, mock, prefix: "as-needed", gates: { uk, de, fr } });
      const a = s.router.push("/uk/about").catch(() => {});
      await uk.reached;
      const b = s.router.push("/de/about").catch(() => {});
      if (mock) await de.reached;
      else await settle();
      const c = s.router.push("/home?lang=fr").catch(() => {});
      await fr.reached;
      uk.open();
      de.open();
      await settle();
      fr.open();
      await Promise.all([a, b, c]);
      await idle();
      expect([s.router.currentRoute.value.path, s.i18n.locale, cookie()]).toEqual([
        "/fr/home",
        "fr",
        "fr",
      ]);
    });

    it("the OLDER navigation reaches the i18n middleware LAST (the app's middleware held it): the newer one lands", async () => {
      const slow = gate();
      const uk = gate();
      const de = gate();
      const reached: string[] = [];
      const s = await stand("/en/home", {
        lib,
        mock,
        gates: { uk, de },
        before: [async (to) => void (to.path === "/uk/admin" && (await slow.wait()))],
        page: (to) =>
          to.path === "/uk/admin" ? [() => (reached.push(to.path), navigateTo("/en/login"))] : [],
      });
      const a = s.router.push("/uk/admin").catch((e) => e);
      await slow.reached;
      const b = s.router.push("/de/home").catch((e) => e);
      await de.reached;
      slow.open(); // the older navigation's Comvi run starts now
      await settle();
      uk.open();
      await settle();
      de.open();
      await Promise.all([a, b]);
      await idle();
      expect([...at(s), cookie(), navigations, reached, s.errors.length]).toEqual([
        "/de/home",
        "/de/home",
        "de",
        "de",
        [],
        [],
        0,
      ]);
    });

    it.each(KINDS)(
      "the same with an older Back and a newer Back: the newer one lands, the URL and the page agree (%s)",
      async (kind) => {
        const slow = gate();
        const de = gate();
        const uk = gate();
        const s = await stand("/en/home", {
          lib,
          mock,
          kind,
          trail: ["/uk/home", "/de/home"],
          gates: { de, uk },
          before: [async (to) => void (to.path === "/de/home" && (await slow.wait()))],
        });
        try {
          s.router.back(); // to /de/home, slow in the app's middleware
          await slow.reached;
          s.router.back(); // to /uk/home, straight to Comvi's
          await uk.reached;
          slow.open();
          await idle();
          de.open();
          await idle();
          uk.open();
          await idle();
          expect([...at(s), cookie(), s.errors.length]).toEqual([
            "/uk/home",
            "/uk/home",
            "uk",
            "uk",
            0,
          ]);
        } finally {
          s.history.destroy();
        }
      },
    );

    it("an older navigation reaches the i18n middleware after the newer one landed: it switches nothing", async () => {
      const slow = gate();
      const reached: string[] = [];
      const s = await stand("/en/home", {
        lib,
        mock,
        before: [async (to) => void (to.path === "/uk/admin" && (await slow.wait()))],
        page: (to) =>
          to.path === "/uk/admin" ? [() => (reached.push(to.path), navigateTo("/en/login"))] : [],
      });
      const a = s.router.push("/uk/admin").catch((e) => e);
      await slow.reached;
      await s.router.push("/en/about");
      slow.open();
      await a;
      await idle();
      expect([...at(s), cookie(), navigations, reached, s.errors.length]).toEqual([
        "/en/about",
        "/en/about",
        "en",
        "en",
        [],
        [],
        0,
      ]);
    });

    it("three in a row, a link, Back, a link, each while the one before loads", async () => {
      const uk = gate();
      const de = gate();
      const fr = gate();
      const s = await stand("/en/home", {
        lib,
        mock,
        kind: "web",
        trail: ["/de/home"],
        gates: { uk, de, fr },
      });
      try {
        const a = s.router.push("/uk/home").catch(() => {});
        await uk.reached;
        s.router.back();
        await de.reached;
        const c = s.router.push("/fr/home").catch(() => {});
        await fr.reached;
        uk.open();
        de.open();
        await idle();
        fr.open();
        await Promise.all([a, c]);
        await idle();
        expect([...at(s), cookie(), s.errors.length]).toEqual([
          "/fr/home",
          "/fr/home",
          "fr",
          "fr",
          0,
        ]);
        // and the history is whole: Back goes to the entry the push left
        s.router.back();
        await idle();
        expect(at(s).slice(0, 2)).toEqual(["/de/home", "/de/home"]);
      } finally {
        s.history.destroy();
      }
    });

    it("the newer navigation's page middleware awaits and then redirects with navigateTo(): it lands there", async () => {
      const uk = gate();
      const de = gate();
      const auth = gate();
      const s = await stand("/en/home", {
        lib,
        mock,
        gates: { uk, de },
        page: (to) =>
          to.path === "/de/admin" ? [async () => (await auth.wait(), navigateTo("/de/login"))] : [],
      });
      const a = s.router.push("/uk/home").catch(() => {});
      await uk.reached;
      const b = s.router.push("/de/admin").catch(() => {});
      await de.reached;
      uk.open();
      await settle();
      de.open();
      await auth.reached;
      await idle();
      auth.open();
      await Promise.all([a, b]);
      await idle();
      expect([...at(s), cookie(), s.errors.length]).toEqual([
        "/de/login",
        "/de/login",
        "de",
        "de",
        0,
      ]);
    });

    it("the newer navigation fails in its own page middleware: the older one is still over, and the next navigation works", async () => {
      const uk = gate();
      const de = gate();
      const reached: string[] = [];
      const s = await stand("/en/home", {
        lib,
        mock,
        gates: { uk, de },
        page: (to) =>
          to.path === "/de/admin"
            ? [
                () => {
                  throw new Error("boom");
                },
              ]
            : to.path === "/uk/admin"
              ? [() => (reached.push(to.path), navigateTo("/en/login"))]
              : [],
      });
      const a = s.router.push("/uk/admin").catch(() => {});
      await uk.reached;
      const b = s.router.push("/de/admin").catch(() => {});
      await de.reached;
      uk.open();
      await settle();
      de.open();
      await Promise.all([a, b]);
      await idle();
      expect([s.router.currentRoute.value.fullPath, navigations, reached, s.errors.length]).toEqual(
        ["/en/home", [], [], 1],
      );
      await s.router.push("/fr/home");
      await idle();
      expect([...at(s), cookie()]).toEqual(["/fr/home", "/fr/home", "fr", "fr"]);
    });

    it("the same without a page redirect: the newer navigation lands, in its locale", async () => {
      const slow = gate();
      const uk = gate();
      const de = gate();
      const s = await stand("/en/home", {
        lib,
        mock,
        gates: { uk, de },
        before: [async (to) => void (to.path === "/uk/admin" && (await slow.wait()))],
      });
      const a = s.router.push("/uk/admin").catch((e) => e);
      await slow.reached;
      const b = s.router.push("/de/home").catch((e) => e);
      await de.reached;
      slow.open();
      await settle();
      uk.open();
      await settle();
      de.open();
      await Promise.all([a, b]);
      await idle();
      expect([...at(s), cookie(), s.errors.length]).toEqual([
        "/de/home",
        "/de/home",
        "de",
        "de",
        0,
      ]);
    });

    it.each(KINDS)(
      "Back, Back, both waiting in the app's middleware, the first one released first (%s)",
      async (kind) => {
        const de = gate();
        const waits = [gate(), gate()];
        let n = 0;
        const s = await stand("/en/home", {
          lib,
          mock,
          kind,
          trail: ["/uk/home", "/de/home"],
          gates: { de },
          before: [async () => void (await waits[n++]!.wait())],
        });
        try {
          s.router.back();
          await waits[0]!.reached;
          s.router.back();
          await waits[1]!.reached;
          waits[0]!.open(); // the first one's Comvi run (de would load)
          await idle();
          waits[1]!.open(); // the second one's Comvi run
          await idle();
          de.open();
          await idle();
          expect([...at(s), cookie(), s.errors.length]).toEqual([
            "/uk/home",
            "/uk/home",
            "uk",
            "uk",
            0,
          ]);
        } finally {
          s.history.destroy();
        }
      },
    );

    it("a link, a link, then Back, each while the one before loads: the Back lands", async () => {
      const uk = gate();
      const de = gate();
      const fr = gate();
      const s = await stand("/en/home", {
        lib,
        mock,
        kind: "web",
        trail: ["/fr/home"],
        gates: { uk, de, fr },
      });
      try {
        const a = s.router.push("/uk/home").catch(() => {});
        await uk.reached;
        const b = s.router.push("/de/home").catch(() => {});
        await de.reached;
        s.router.back();
        await fr.reached;
        uk.open();
        de.open();
        await idle();
        fr.open();
        await Promise.all([a, b]);
        await idle();
        expect([...at(s), cookie(), s.errors.length]).toEqual([
          "/fr/home",
          "/fr/home",
          "fr",
          "fr",
          0,
        ]);
        s.router.forward();
        await idle();
        expect(at(s)).toEqual(["/en/home", "/en/home", "en"]);
      } finally {
        s.history.destroy();
      }
    });

    it("the app's middleware redirects the newer navigation to another locale: it lands there", async () => {
      const uk = gate();
      const de = gate();
      const s = await stand("/en/home", {
        lib,
        mock,
        gates: { uk, de },
        before: [(to) => (to.path === "/en/x" ? navigateTo("/de/home") : undefined)],
      });
      const a = s.router.push("/uk/home").catch(() => {});
      await uk.reached;
      const b = s.router.push("/en/x").catch(() => {});
      await de.reached;
      uk.open();
      await settle();
      de.open();
      await Promise.all([a, b]);
      await idle();
      expect([...at(s), cookie(), s.errors.length]).toEqual([
        "/de/home",
        "/de/home",
        "de",
        "de",
        0,
      ]);
    });
  });
});

describe.each(LIBS)("a navigation's own marks, vue-router %s", (_, lib) => {
  const MODES = ["always", "as-needed", "never"] as const;
  /** The URL of `page` in `locale` under `mode` (en is the default locale). */
  const url = (mode: (typeof MODES)[number], locale: string, page: string) =>
    mode === "never" || (mode === "as-needed" && locale === "en") ? page : `/${locale}${page}`;

  it.each(MODES)(
    "%s: a switch that staged its cookie and is then superseded in its page middleware: the newer navigation lands without that cookie",
    async (mode) => {
      const held = gate();
      const s = await stand(url(mode, "en", "/home"), {
        lib,
        prefix: mode,
        page: (to) =>
          (to.redirectedFrom ?? to).path === "/uk/admin"
            ? [async () => void (await held.wait())]
            : [],
      });
      const a = s.router.push("/uk/admin").catch((e) => e);
      await held.reached;
      await s.router.push("/en/x").catch((e) => e);
      held.open();
      await a;
      await idle();
      expect([s.router.currentRoute.value.fullPath, s.i18n.locale, cookie()]).toEqual([
        url(mode, "en", "/x"),
        "en",
        "en",
      ]);
    },
  );

  it.each(["as-needed", "never"] as const)(
    "%s: a forced push to the URL on screen while a Back waits in the app's middleware is not a traversal",
    async (mode) => {
      const held = gate();
      const s = await stand("/", {
        lib,
        prefix: mode,
        kind: "web",
        trail: ["/uk/home"],
        before: [async (to) => void (to.path === "/uk/home" && (await held.wait()))],
      });
      try {
        // the middleware has run once (as at hydration in an app)
        await s.router.replace({ path: "/", force: true });
        setMockCookie("comvi_locale", "de");
        s.router.back();
        await held.reached;
        const forced = s.router.push({ path: "/", force: true }).catch((e) => e);
        await idle();
        held.open();
        await forced;
        await idle();
        // what the same forced push gives with no Back pending
        const alone = await stand("/", { lib, prefix: mode });
        setMockCookie("comvi_locale", "de");
        await alone.router.push({ path: "/", force: true });
        await idle();
        const want = [alone.router.currentRoute.value.fullPath, alone.i18n.locale, cookie()];
        expect([s.router.currentRoute.value.fullPath, s.i18n.locale]).toEqual(want.slice(0, 2));
        expect(want[0]).toBe(mode === "never" ? "/" : "/de");
      } finally {
        s.history.destroy();
      }
    },
  );

  it.each(["as-needed", "never"] as const)(
    "%s: a Back held in the app's middleware while an older switch ends: still a traversal",
    async (mode) => {
      const uk = gate();
      const held = gate();
      const s = await stand(url(mode, "de", "/home"), {
        lib,
        prefix: mode,
        kind: "web",
        trail: ["/"],
        gates: { uk },
        before: [async (to) => void (to.path === "/" && (await held.wait()))],
      });
      try {
        await s.i18n.setLocale("de");
        setMockCookie("comvi_locale", "de");
        const a = s.router.push("/uk/admin").catch((e) => e);
        await uk.reached;
        s.router.back();
        await held.reached;
        uk.open();
        await a;
        await idle();
        held.open();
        await idle();
      } finally {
        s.history.destroy();
      }
      const got = [s.router.currentRoute.value.fullPath, s.i18n.locale];
      // The same Back with nothing pending before it, on a stand of its own: the first stand
      // shares the window's history and would take this Back too.
      delete app()._comviPops;
      const alone = await stand(url(mode, "de", "/home"), {
        lib,
        prefix: mode,
        kind: "web",
        trail: ["/"],
      });
      try {
        await alone.i18n.setLocale("de");
        setMockCookie("comvi_locale", "de");
        // the middleware has run once (as at hydration in an app)
        await alone.router.replace({ path: url(mode, "de", "/home"), force: true });
        alone.router.back();
        await idle();
        expect(got).toEqual([alone.router.currentRoute.value.fullPath, alone.i18n.locale]);
      } finally {
        alone.history.destroy();
      }
    },
  );
});

describe.each(LIBS)("round 3: marks that belong to a navigation, vue-router %s", (_, lib) => {
  it.each(["push", "replace"] as const)(
    "as-needed: a Back to / held in the app's middleware, then %s('/') with the cookie de: the newer navigation is no traversal",
    async (method) => {
      const held = gate();
      let n = 0;
      const s = await stand("/de/home", {
        lib,
        prefix: "as-needed",
        kind: "web",
        trail: ["/"],
        before: [async (to) => void (to.path === "/" && ++n === 1 && (await held.wait()))],
      });
      try {
        await s.i18n.setLocale("de");
        setMockCookie("comvi_locale", "de");
        // the middleware has run once (as at hydration in an app)
        await s.router.replace({ path: "/de/home", force: true });
        s.router.back();
        await held.reached;
        const newer = s.router[method]("/").catch((e) => e);
        await idle();
        held.open();
        await newer;
        await idle();
        expect([s.router.currentRoute.value.fullPath, s.i18n.locale, cookie()]).toEqual([
          "/de",
          "de",
          "de",
        ]);
      } finally {
        s.history.destroy();
      }
    },
  );

  it.each([
    ["never", "/home", "/admin"],
    ["always", "/en/home", "/uk/admin"],
    ["as-needed", "/home", "/uk/admin"],
  ] as const)(
    "%s: a switch superseded by a link to the page on screen while its page middleware runs, then the same switch again: it lands",
    async (mode, home, landing) => {
      const held = gate();
      let n = 0;
      const s = await stand(home, {
        lib,
        prefix: mode,
        page: (to) =>
          (to.redirectedFrom ?? to).path === "/uk/admin"
            ? [async () => void (++n === 1 && (await held.wait()))]
            : [],
      });
      const a = s.router.push("/uk/admin").catch((e) => e);
      await held.reached;
      await s.router.push(home).catch((e) => e);
      held.open();
      await a;
      await idle();
      await s.router.push("/uk/admin").catch((e) => e);
      await idle();
      expect([s.router.currentRoute.value.fullPath, s.i18n.locale, cookie()]).toEqual([
        landing,
        "uk",
        "uk",
      ]);
    },
  );

  it("as-needed: a Back the router ignores (`router.listening = false`) marks no later navigation", async () => {
    const s = await stand("/de/home", { lib, prefix: "as-needed", kind: "web", trail: ["/"] });
    try {
      await s.i18n.setLocale("de");
      setMockCookie("comvi_locale", "de");
      await s.router.replace({ path: "/de/home", force: true });
      s.router.listening = false;
      s.router.back();
      await idle();
      s.router.listening = true;
      await s.router.push("/").catch((e) => e);
      await idle();
      expect([s.router.currentRoute.value.fullPath, s.i18n.locale, cookie()]).toEqual([
        "/de",
        "de",
        "de",
      ]);
    } finally {
      s.history.destroy();
    }
  });
});

describe("Nuxt's router without pages (`pages: false`)", () => {
  /** `nuxt/dist/app/plugins/router.js`: `options: {}`, a counter, one middleware loop per navigation. */
  function universalRouter(path: string, list: (to: RouteLocationNormalized) => Mw[]) {
    const route = { fullPath: path, path } as RouteLocationNormalized;
    const after: Array<(to: unknown, from: unknown) => void> = [];
    let counter = 0;
    const navigate = async (url: string): Promise<void> => {
      const id = ++counter;
      try {
        const to = {
          path: url,
          fullPath: url,
          query: {},
          hash: "",
          params: {},
          matched: [],
          redirectedFrom: undefined,
          meta: {},
        } as unknown as RouteLocationNormalized;
        app()._processingMiddleware = true;
        let result: unknown;
        for (const mw of list(to)) {
          result = await mw(to, route);
          if (result !== true && (result || result === false)) break;
          result = undefined;
        }
        if (id !== counter) return;
        if (result === false || result instanceof Error) return;
        if (result) return await navigate((result as { path: string }).path);
        Object.assign(route, to);
        for (const hook of after) hook(to, route);
      } finally {
        if (id === counter) delete app()._processingMiddleware;
      }
    };
    return {
      options: {},
      route,
      push: navigate,
      afterEach: (hook: (to: unknown, from: unknown) => void) => void after.push(hook),
      // Nuxt's router without pages has one too.
      onError: () => {},
    };
  }

  it("a superseded run that ends after the newer navigation landed leaves the flag off: the user's navigateTo() navigates", async () => {
    mockRuntimeConfig.public.comvi.localePrefix = "always";
    const uk = gate();
    // The stand-in instance: an overtaken load ends only at its gate.
    const i18n = mockInstance({ uk });
    setMockI18n(i18n);
    setMockCookie("comvi_locale", "en");
    const router = universalRouter("/en/admin", () => [
      start as unknown as Mw,
      (t, f) => (middleware as unknown as Mw)(t, f),
    ]);
    setRouterOverride(router);
    setNavigateToRouter(router as never);
    const a = router.push("/uk/admin");
    await uk.reached;
    await router.push("/en/home");
    uk.open();
    await a;
    await idle();
    expect(app()._processingMiddleware).toBeUndefined();
    await navigateTo("/en/x");

    expect([router.route.fullPath, i18n.locale, navigations]).toEqual(["/en/x", "en", ["/en/x"]]);
  });

  it("as-needed: two Backs aborted, one before the i18n middleware and one after: the next link is no traversal", async () => {
    mockRuntimeConfig.public.comvi.localePrefix = "as-needed";
    const i18n = realInstance({});
    await i18n.setLocale("de");
    setMockI18n(i18n);
    setMockCookie("comvi_locale", "de");
    const router = universalRouter("/de/home", (to) => [
      start as unknown as Mw,
      () => (to.path === "/de/about" ? false : undefined),
      (t, f) => (middleware as unknown as Mw)(t, f),
      () => (to.path === "/de/plurals" ? false : undefined),
    ]);
    setRouterOverride(router);
    setNavigateToRouter(router as never);
    // the middleware has run once (as at hydration in an app)
    await router.push("/de/x");
    window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
    await router.push("/de/about");
    window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
    await router.push("/de/plurals");
    await router.push("/");
    await idle();

    expect([router.route.fullPath, i18n.locale, cookie()]).toEqual(["/de", "de", "de"]);
  });

  it("a superseded switch ends there too: the later middleware never runs, the newer navigation lands", async () => {
    mockRuntimeConfig.public.comvi.localePrefix = "always";
    const uk = gate();
    const de = gate();
    const reached: string[] = [];
    const i18n = realInstance({ uk, de });
    setMockI18n(i18n);
    setMockCookie("comvi_locale", "en");
    const router = universalRouter("/en/admin", (to) => [
      start as unknown as Mw,
      (t, f) => (middleware as unknown as Mw)(t, f),
      // An auth middleware a plugin added (after the module's).
      () =>
        to.path === "/uk/admin" ? (reached.push(to.path), navigateTo("/en/login")) : undefined,
    ]);
    setRouterOverride(router);
    setNavigateToRouter(router as never);
    const a = router.push("/uk/admin");
    await uk.reached;
    const b = router.push("/de/home");
    await de.reached;
    uk.open();
    await settle();
    de.open();
    await Promise.all([a, b]);
    await idle();

    expect([router.route.fullPath, i18n.locale, cookie(), navigations, reached]).toEqual([
      "/de/home",
      "de",
      "de",
      [],
      [],
    ]);
  });
});

describe.each(LIBS)(
  "the module's first middleware is not in the chain, vue-router %s",
  (_, lib) => {
    // Not a state the module produces: a module installed from another module's `modules:done`
    // hook, or an `app:resolve` hook that filters the list. Nothing then keeps the note of the
    // latest navigation, so nothing may write it either: the i18n middleware never ends a
    // navigation, and a superseded switch behaves as before the note existed.
    it("a link to the page on screen during a switch: later navigations still land", async () => {
      const uk = gate();
      const s = await stand("/en/home", { lib, gates: { uk }, first: false });
      const a = s.router.push("/uk/home").catch((e) => e);
      await uk.reached;
      await s.router.push("/en/home");
      uk.open();
      await a;
      await idle();
      const first = await s.router.push("/en/x");
      await idle();
      const second = await s.router.push("/de/x");
      await idle();

      expect([first, second, ...at(s), cookie(), s.errors.length]).toEqual([
        undefined,
        undefined,
        "/de/x",
        "/de/x",
        "de",
        "de",
        0,
      ]);
    });

    it("a locale switch lands", async () => {
      const s = await stand("/en/home", { lib, first: false });
      await s.router.push("/uk/home");
      await idle();

      expect([...at(s), cookie()]).toEqual(["/uk/home", "/uk/home", "uk", "uk"]);
    });
  },
);

describe.each(LIBS)("a held switch, a navigation between, a retry: vue-router %s", (_, lib) => {
  const MODES = ["never", "always", "as-needed"] as const;
  const BETWEEN = ["none", "aborted early", "aborted late", "landed", "same URL"] as const;
  const RETRY = ["same switch", "other locale", "none"] as const;
  /** The URL of `page` in `locale` under `mode` (en is the default locale). */
  const url = (mode: (typeof MODES)[number], locale: string, page: string) =>
    mode === "never" || (mode === "as-needed" && locale === "en") ? page : `/${locale}${page}`;
  const first = (to: RouteLocationNormalized) => (to.redirectedFrom ?? to).path;
  /** What develop (0.8.0) gives for each row: `[URL, the instance's locale, the cookie]`. */
  const DEVELOP: Record<string, string[]> = {
    "always|aborted early|none": ["/de/home", "uk", "de"],
    "always|aborted early|other locale": ["/fr/admin", "fr", "fr"],
    "always|aborted early|same switch": ["/uk/admin", "uk", "uk"],
    "always|aborted late|none": ["/de/home", "uk", "de"],
    "always|aborted late|other locale": ["/fr/admin", "fr", "fr"],
    "always|aborted late|same switch": ["/uk/admin", "uk", "de"],
    "always|landed|none": ["/de/x", "de", "uk"],
    "always|landed|other locale": ["/fr/admin", "fr", "fr"],
    "always|landed|same switch": ["/uk/admin", "uk", "uk"],
    "always|none|none": ["/uk/admin", "uk", "uk"],
    "always|none|other locale": ["/fr/admin", "fr", "fr"],
    "always|none|same switch": ["/uk/admin", "uk", "uk"],
    "always|same URL|none": ["/de/home", "uk", "uk"],
    "always|same URL|other locale": ["/fr/admin", "fr", "fr"],
    "always|same URL|same switch": ["/uk/admin", "uk", "uk"],
    "as-needed|aborted early|none": ["/de/home", "uk", "de"],
    "as-needed|aborted early|other locale": ["/fr/admin", "fr", "fr"],
    "as-needed|aborted early|same switch": ["/uk/admin", "uk", "uk"],
    "as-needed|aborted late|none": ["/de/home", "en", "de"],
    "as-needed|aborted late|other locale": ["/fr/admin", "fr", "fr"],
    "as-needed|aborted late|same switch": ["/uk/admin", "uk", "uk"],
    "as-needed|landed|none": ["/de/x", "de", "uk"],
    "as-needed|landed|other locale": ["/fr/admin", "fr", "fr"],
    "as-needed|landed|same switch": ["/uk/admin", "uk", "uk"],
    "as-needed|none|none": ["/uk/admin", "uk", "uk"],
    "as-needed|none|other locale": ["/fr/admin", "fr", "fr"],
    "as-needed|none|same switch": ["/uk/admin", "uk", "uk"],
    "as-needed|same URL|none": ["/de/home", "uk", "uk"],
    "as-needed|same URL|other locale": ["/fr/admin", "fr", "fr"],
    "as-needed|same URL|same switch": ["/uk/admin", "uk", "uk"],
    "never|aborted early|none": ["/home", "uk", "de"],
    "never|aborted early|other locale": ["/admin", "fr", "fr"],
    "never|aborted early|same switch": ["/admin", "uk", "uk"],
    "never|aborted late|none": ["/home", "uk", "de"],
    "never|aborted late|other locale": ["/admin", "fr", "fr"],
    "never|aborted late|same switch": ["/admin", "uk", "uk"],
    "never|landed|none": ["/x", "uk", "uk"],
    "never|landed|other locale": ["/admin", "fr", "fr"],
    "never|landed|same switch": ["/admin", "uk", "uk"],
    "never|none|none": ["/admin", "uk", "uk"],
    "never|none|other locale": ["/admin", "fr", "fr"],
    "never|none|same switch": ["/admin", "uk", "uk"],
    "never|same URL|none": ["/home", "uk", "uk"],
    "never|same URL|other locale": ["/admin", "fr", "fr"],
    "never|same URL|same switch": ["/admin", "uk", "uk"],
  };
  /**
   * Where this fix changes develop's result: a link that lands while a superseded switch to uk
   * waits no longer writes uk into the cookie (the page and the instance are in de).
   */
  const FIXED: Record<string, string[]> = {
    "always|landed|none": ["/de/x", "de", "de"],
    "as-needed|landed|none": ["/de/x", "de", "de"],
  };
  const ROWS = MODES.flatMap((mode) =>
    BETWEEN.flatMap((between) => RETRY.map((retry) => [mode, between, retry] as const)),
  );

  it.each(ROWS)("%s, between: %s, retry: %s", async (mode, between, retry) => {
    const held = gate();
    let n = 0;
    const home = url(mode, "de", "/home");
    const s = await stand(home, {
      lib,
      prefix: mode,
      before: [(to) => (first(to) === "/login" ? false : undefined)],
      page: (to) =>
        first(to) === "/uk/admin"
          ? [async () => void (++n === 1 && (await held.wait()))]
          : first(to) === "/about"
            ? [() => false]
            : [],
    });
    await s.i18n.setLocale("de");
    setMockCookie("comvi_locale", "de");
    // The switch to uk, held in its page middleware after it staged its cookie.
    const runs = [s.router.push("/uk/admin").catch((e) => e)];
    await held.reached;
    const to = {
      "aborted early": "/login",
      "aborted late": "/about",
      landed: url(mode, "de", "/x"),
      "same URL": home,
    } as const;
    if (between !== "none") await s.router.push(to[between]).catch((e) => e);
    if (retry !== "none")
      runs.push(s.router.push(retry === "same switch" ? "/uk/admin" : "/fr/admin").catch((e) => e));
    await idle();
    held.open();
    await Promise.all(runs);
    await idle();
    const got = [s.router.currentRoute.value.fullPath, s.i18n.locale, cookie()];
    const key = `${mode}|${between}|${retry}`;
    expect(got).toEqual(FIXED[key] ?? DEVELOP[key]);
  });
});

describe.each(LIBS)("a retry after an aborted navigation, vue-router %s", (_, lib) => {
  it.each([
    ["never", "/home", "en", "/uk/admin", ["/admin", "uk", "uk"]],
    ["as-needed", "/de/home", "de", "/en", ["/", "en", "en"]],
  ] as const)(
    "%s: from %s (%s), the switch to %s held in its page middleware, a link aborted before the i18n middleware, the same switch again: it lands",
    async (mode, home, locale, target, want) => {
      const held = gate();
      let n = 0;
      const first = (to: RouteLocationNormalized) => (to.redirectedFrom ?? to).path;
      const s = await stand(home, {
        lib,
        prefix: mode,
        before: [(to) => (first(to) === "/login" ? false : undefined)],
        page: (to) =>
          first(to) === target ? [async () => void (++n === 1 && (await held.wait()))] : [],
      });
      await s.i18n.setLocale(locale);
      setMockCookie("comvi_locale", locale);
      const a = s.router.push(target).catch((e) => e);
      await held.reached;
      await s.router.push("/login").catch((e) => e);
      const b = s.router.push(target).catch((e) => e);
      await idle();
      held.open();
      await Promise.all([a, b]);
      await idle();

      expect([s.router.currentRoute.value.fullPath, s.i18n.locale, cookie()]).toEqual(want);
    },
  );
});

describe.each(LIBS)("a `routeRules` redirect in the browser, vue-router %s", (_, lib) => {
  /** Nuxt's middleware for the rules: the target, or `false` for another site. */
  const rules = (table: Record<string, string | false>) =>
    ((to: RouteLocationNormalized) => table[to.path]) as never;

  it("on a path the module would redirect elsewhere → the rule's own target", async () => {
    const s = await stand("/en/home", {
      lib,
      before: [rulesFirst(rules({ "/about": "/uk/plurals" })) as unknown as Mw],
    });

    await s.router.push("/about");
    await idle();

    expect(at(s)).toEqual(["/uk/plurals", "/uk/plurals", "uk"]);
  });

  const here = (defaultLocale: string) => ({
    domains: [{ domain: window.location.host, defaultLocale, locales: LOCALES }],
  });
  it.each([
    ["as-needed", "/en/home", "/home", "en", {}],
    ["as-needed", "/EN/home", "/home", "en", {}],
    ["prefix-and-default", "/en/home", "/en/home", "en", {}],
    ["never", "/en/home", "/home", "en", {}],
    ["as-needed", "/en/home", "/home", "en", here("en")],
    ["as-needed", "/uk/home", "/home", "uk", here("uk")],
  ] as const)(
    "%s, on the switch link %s of a locale without a prefix → the module's page %s, the locale and the cookie",
    async (prefix, link, final, locale, keys) => {
      setHosts(keys as never, false);
      const s = await stand("/login", {
        lib,
        prefix,
        before: [rulesFirst(rules({ [link]: "/" })) as unknown as Mw],
      });
      const other = locale === "en" ? "uk" : "en";
      await s.i18n.setLocale(other);
      setMockCookie("comvi_locale", other);

      await s.router.push(link);
      await idle();

      expect([...at(s), cookie()]).toEqual([final, final, locale, locale]);
    },
  );

  it("on a switch link in an app without pages, whose router has no records → left to the module", async () => {
    await stand("/home", { lib, prefix: "as-needed" });
    setRouterOverride({ getRoutes: () => [], resolve: () => ({ matched: [] }) });
    const first = rulesFirst(rules({ "/en/home": "/about" })) as unknown as Mw;

    expect(await first({ path: "/en/home" } as never, {} as never)).toBeUndefined();
  });

  it("on an old address under such a prefix, no page without it → the rule's own target", async () => {
    const s = await stand("/home", {
      lib,
      prefix: "as-needed",
      before: [rulesFirst(rules({ "/en/old": "/about" })) as unknown as Mw],
    });

    await s.router.push("/en/old");
    await idle();

    expect(at(s)).toEqual(["/about", "/about", "en"]);
  });

  it("on such an address where another rule answers the path without the prefix → its own target", async () => {
    const s = await stand("/home", {
      lib,
      prefix: "as-needed",
      before: [rulesFirst(rules({ "/en/old": "/about", "/old": "/uk/home" })) as unknown as Mw],
    });
    // as Nuxt adds it for the rule, with the module's mark
    s.router.addRoute({ path: "/old", component: {}, meta: { comviStub: true } } as never);

    await s.router.push("/en/old");
    await idle();

    expect(at(s)).toEqual(["/about", "/about", "en"]);
  });

  it.each(["/en/uk/home", "/en/en/old"])(
    "on %s, which is no switch link: the path without the prefix names a locale too → the rule's own target",
    async (old) => {
      const s = await stand("/home", {
        lib,
        prefix: "as-needed",
        before: [rulesFirst(rules({ [old]: "/about" })) as unknown as Mw],
      });
      // as the module adds it for the default locale's switch links
      s.router.addRoute({ path: "/en/:comvi(.*)*", component: Stub });

      await s.router.push(old);
      await idle();

      expect(at(s)).toEqual(["/about", "/about", "en"]);
    },
  );

  it.each([
    ["outside i18n", false],
    ["the locale does not have", { en: false }],
  ] as const)("on the path of a page %s → the rule's own target", async (_name, admin) => {
    setPathnames({ "/admin": admin });
    const s = await stand("/home", {
      lib,
      prefix: "as-needed",
      before: [rulesFirst(rules({ "/en/admin": "/about" })) as unknown as Mw],
    });

    await s.router.push("/en/admin");
    await idle();

    expect(at(s)).toEqual(["/about", "/about", "en"]);
  });

  it.each([
    ["/de/pro-nas", "another locale's path of a page", "/plurals", "en"],
    ["/uk/about", "the key's path of a page that has its own", "/plurals", "en"],
    ["/uk/pro-nas", "the page's own path, a switch link", "/pro-nas", "uk"],
  ])("never, on %s, %s → %s", async (link, _name, final, locale) => {
    setPathnames(
      { "/about": { uk: "/pro-nas" } },
      { unprefixed: LOCALES, names: [["about___uk", ["about", "/about", "uk"]]] },
    );
    const s = await stand("/home", {
      lib,
      prefix: "never",
      before: [rulesFirst(rules({ [link]: "/plurals" })) as unknown as Mw],
    });
    s.router.addRoute({ path: "/pro-nas", name: "about___uk", component: Stub });

    await s.router.push(link);
    await idle();

    expect([...at(s), cookie()]).toEqual([final, final, locale, locale]);
  });

  it("on a path of the default locale of another domain → the rule's own target", async () => {
    const domain = (name: string, locale: string) => ({
      domain: name,
      defaultLocale: locale,
      locales: [locale],
    });
    const domains = [domain(window.location.host, "en"), domain("de.test", "de")];
    setHosts({ domains } as never, false);
    const s = await stand("/home", {
      lib,
      prefix: "as-needed",
      before: [rulesFirst(rules({ "/de/about": "/plurals" })) as unknown as Mw],
    });

    await s.router.push("/de/about");
    await idle();

    expect(at(s)).toEqual(["/plurals", "/plurals", "en"]);
  });

  it("prefix-and-default, a page with a rule → the module records the switch, then Nuxt's own middleware follows the rule", async () => {
    const nuxt = rules({ "/en/home": "/en/about" });
    const s = await stand("/uk/home", {
      lib,
      prefix: "prefix-and-default",
      before: [rulesFirst(nuxt) as unknown as Mw],
      page: () => [nuxt as unknown as Mw],
    });
    await s.i18n.setLocale("uk");
    setMockCookie("comvi_locale", "uk");

    await s.router.push("/en/home");
    await idle();

    expect([...at(s), cookie()]).toEqual(["/en/about", "/en/about", "en", "en"]);
  });

  it.each([
    ["whose path names a locale again", "/en/de/help", "/en/:section/help", []],
    [
      "where a rule answers the path without the prefix",
      "/en/blog/old",
      "/en/blog/:slug",
      ["/blog/old"],
    ],
  ] as const)(
    "prefix-and-default, a page %s → the switch is recorded",
    async (_name, link, page, stubs) => {
      const nuxt = ((to: RouteLocationNormalized) =>
        to.path.startsWith("/en/") ? "/" : undefined) as never;
      const s = await stand("/uk/home", {
        lib,
        prefix: "prefix-and-default",
        before: [rulesFirst(nuxt) as unknown as Mw],
        page: () => [nuxt],
      });
      s.router.addRoute({ path: page, component: Stub });
      for (const path of stubs)
        s.router.addRoute({ path, component: Stub, meta: { comviStub: true } } as never);
      await s.i18n.setLocale("uk");
      setMockCookie("comvi_locale", "uk");

      await s.router.push(link);
      await idle();

      expect([...at(s), cookie()]).toEqual(["/", "/", "en", "en"]);
    },
  );

  it("then a newer navigation while the app's middleware holds the redirected one → the newer one stays", async () => {
    const slow = gate();
    const s = await stand("/en/home", {
      lib,
      before: [
        rulesFirst(rules({ "/en/x": "/en/admin" })) as unknown as Mw,
        async (to) => void (to.path === "/en/admin" && (await slow.wait())),
      ],
    });
    const older = s.router.push("/en/x").catch((e) => e);
    await slow.reached;

    await s.router.push("/en/about");
    slow.open();
    await older;
    await idle();

    expect([...at(s), s.errors.length]).toEqual(["/en/about", "/en/about", "en", 0]);
  });

  it("whose rules arrive after a newer navigation landed → the newer one stays", async () => {
    const fetched = gate();
    const late = async (to: RouteLocationNormalized) => {
      if (to.path !== "/en/x") return;
      await fetched.wait();
      return "/en/admin";
    };
    const s = await stand("/en/home", {
      lib,
      before: [rulesFirst(late as never) as unknown as Mw],
    });
    const older = s.router.push("/en/x").catch((e) => e);
    await fetched.reached;

    await s.router.push("/en/about");
    fetched.open();
    await older;
    await idle();

    expect([...at(s), s.errors.length]).toEqual(["/en/about", "/en/about", "en", 0]);
  });

  it("to another site while a switch loads → the locale on screen stays", async () => {
    const uk = gate();
    const s = await stand("/en/home", {
      lib,
      gates: { uk },
      before: [rulesFirst(rules({ "/en/x": false })) as unknown as Mw],
    });
    const older = s.router.push("/uk/home").catch((e) => e);
    await uk.reached;

    await s.router.push("/en/x").catch((e) => e);
    uk.open();
    await older;
    await idle();

    expect([...at(s), cookie()]).toEqual(["/en/home", "/en/home", "en", "en"]);
  });
});
