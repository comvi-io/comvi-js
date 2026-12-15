/**
 * A `<NuxtLinkLocale locale>` switch under `localePrefix: "never"`, through a REAL
 * `vue-router`: the link names the locale by its prefix (`/uk/admin`, a transit URL no route
 * record has), the global middleware switches and redirects to the public path, and only the
 * router knows when that navigation ends (lands, is cancelled by a newer one, or a guard
 * throws) and whether a route record redirected it. The router stub of
 * `tests/mocks/nuxt-app.ts` runs no guards and reports no failures, so none of these cases can
 * be seen there. The middleware and the component are the real ones; `#app` is stubbed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, h, type Component } from "vue";
import * as router5 from "vue-router";
import * as router4 from "vue-router-4";
import type { NavigationGuardWithThis, RouteRecordRaw, Router, RouterHistory } from "vue-router";
import middleware from "../src/runtime/middleware/i18n.global";
import start from "../src/runtime/middleware/start.global";
import NuxtLinkLocale from "../src/runtime/components/NuxtLinkLocale";
import { popped } from "../src/runtime/utils/target";
import { anchorPops } from "./anchor-pop";
import {
  getMockCookieWrites,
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

const Stub = { render: () => h("div") };
const ROUTES: RouteRecordRaw[] = [
  { path: "/", component: Stub },
  { path: "/home", component: Stub },
  { path: "/admin", component: Stub },
  { path: "/old", redirect: "/admin" },
  { path: "/about", component: Stub },
  { path: "/uk/about", component: Stub },
  { path: "/login", component: Stub },
  ...["en", "uk", "de"].flatMap((l) =>
    ["home", "admin", "plurals"].map((page) => ({ path: `/${l}/${page}`, component: Stub })),
  ),
];
/**
 * A point a test controls, with no clock: `wait()` (the code under test) records that it was
 * reached and holds until the test calls `open()`; the test awaits `reached` to order events.
 */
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
/** Every pending promise reaction runs (vue-router and the middleware chain on promises only). */
const settle = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

/** An instance whose switch to a locale with a gate loads until the test opens it; the last `setLocale()` wins. */
function slowInstance(locale: string, gates: Record<string, Gate> = {}) {
  let token = 0;
  const instance = {
    locale,
    async setLocale(next: string): Promise<Error | undefined> {
      const mine = ++token;
      if (next !== instance.locale && gates[next]) await gates[next].wait();
      if (mine === token) instance.locale = next;
      return undefined;
    },
  };
  return instance;
}

/** A real router at `path`, the i18n middleware as its global guard (after `before`, if any). */
async function standOn(
  path: string,
  {
    before,
    after,
    gates,
    trail = [],
    lib = router5,
    history = lib.createMemoryHistory(),
  }: {
    before?: NavigationGuardWithThis<undefined>;
    after?: NavigationGuardWithThis<undefined>;
    gates?: Record<string, Gate>;
    /** Entries pushed before `path`, for Back and Forward. */
    trail?: string[];
    /** The vue-router major (5 by default). */
    lib?: typeof router5;
    history?: RouterHistory;
  } = {},
) {
  const router = lib.createRouter({ history, routes: ROUTES });
  for (const entry of [...trail, path]) await router.push(entry);
  const i18n = slowInstance("en", gates);
  setMockI18n(i18n);
  setMockCookie("comvi_locale", "en");
  // The module's first middleware, before the app's own.
  router.beforeEach((to) => start(to) as never);
  if (before) router.beforeEach(before);
  router.beforeEach((to, from) => middleware(to, from) as never);
  if (after) router.beforeEach(after);
  router.afterEach((to) => setMockRoute({ path: to.path, fullPath: to.fullPath }));
  setRouterOverride(router);
  setMockRoute({ path, fullPath: path });
  return { router, i18n };
}

/** The href `<NuxtLinkLocale :to :locale>` renders. */
function hrefOf(to: string, locale: string): string {
  const host = document.createElement("div");
  const app = createApp({ render: () => h(NuxtLinkLocale as Component, { to, locale }) });
  app.mount(host);
  const href = host.querySelector("a")!.getAttribute("href")!;
  app.unmount();
  return href;
}

/** A click on `<NuxtLinkLocale :to :locale>` (or a plain link): the navigation it starts. */
function click(router: { push(to: string): Promise<unknown> }, to: string, locale?: string) {
  return router.push(locale ? hrefOf(to, locale) : to).catch(() => {});
}

const cookie = () => useCookie("comvi_locale").value;

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = ["en", "uk", "de"];
  mockRuntimeConfig.public.comvi.localePrefix = "never";
});

describe("<NuxtLinkLocale locale> under `never`, against a real vue-router", () => {
  it("names the locale by its prefix; the middleware switches, records it and lands on the public path", async () => {
    const { router, i18n } = await standOn("/home");
    expect(hrefOf("/admin", "uk")).toBe("/uk/admin");
    await click(router, "/admin", "uk");

    expect([router.currentRoute.value.path, i18n.locale, cookie()]).toEqual(["/admin", "uk", "uk"]);
  });

  it("a link to the page on screen in another locale is no duplicate: it switches", async () => {
    const { router, i18n } = await standOn("/admin");
    await click(router, "/admin", "uk");

    expect([router.currentRoute.value.path, i18n.locale, cookie()]).toEqual(["/admin", "uk", "uk"]);
  });

  it.each([
    "the first load ends first",
    "the second load ends first",
    "the second click waits in an earlier guard",
  ])("two quick locale clicks to the same path: the last one wins (%s)", async (order) => {
    const uk = gate();
    const de = gate();
    const guard = gate();
    let n = 0;
    const { router, i18n } = await standOn("/home", {
      before: async () => {
        if (++n === 2 && order === "the second click waits in an earlier guard") await guard.wait();
      },
      gates: { uk, de },
    });
    const first = click(router, "/admin", "uk");
    await uk.reached;
    const second = click(router, "/admin", "de");
    if (order === "the second click waits in an earlier guard") {
      await guard.reached;
      uk.open();
      await settle();
      guard.open();
      await de.reached;
      de.open();
    } else {
      await de.reached;
      if (order === "the first load ends first") {
        uk.open();
        await settle();
        de.open();
      } else {
        de.open();
        await settle();
        uk.open();
      }
    }
    await Promise.all([first, second]);
    await settle();

    expect([i18n.locale, cookie()]).toEqual(["de", "de"]);
  });

  it("a guard that throws before the i18n middleware ends the click; a later ordinary link stays in the locale on screen", async () => {
    let boom = true;
    const { router, i18n } = await standOn("/home", {
      before: () => {
        if (boom) {
          boom = false;
          throw new Error("boom");
        }
      },
    });
    await click(router, "/admin", "uk");
    await click(router, "/admin");

    expect([router.currentRoute.value.path, i18n.locale, cookie()]).toEqual(["/admin", "en", "en"]);
  });

  it("an ordinary link to the page on screen while a locale link waits in an earlier guard: vue-router reports a duplicate and the switch lands", async () => {
    // vue-router does not cancel a pending navigation for a duplicate of the route on screen,
    // and the switch has not reached the i18n middleware yet: nothing of Comvi's runs, so
    // the router's own answer stands (as for any navigation of the app).
    const guard = gate();
    const { router, i18n } = await standOn("/home", { before: () => guard.wait() });
    const pending = click(router, "/admin", "uk");
    await guard.reached;
    // the duplicate runs no guard; the pending switch is still in the earlier one
    await click(router, "/home");
    guard.open();
    await pending;
    await settle();

    expect([router.currentRoute.value.path, i18n.locale, cookie()]).toEqual(["/admin", "uk", "uk"]);
  });

  it("a link to a route record that redirects still switches", async () => {
    const { router, i18n } = await standOn("/home");
    await click(router, "/old", "uk");

    expect([router.currentRoute.value.path, i18n.locale, cookie()]).toEqual(["/admin", "uk", "uk"]);
  });

  it("with a trailing slash (`trailingSlash: 'append'`) still switches", async () => {
    const { router, i18n } = await standOn("/home");
    await router.push(`${hrefOf("/admin", "uk")}/`).catch(() => {});

    expect([i18n.locale, cookie()]).toEqual(["uk", "uk"]);
  });

  it("with `localeCookie: false` nothing carries the locale past the transit URL: the public path shows the default locale", async () => {
    // Under `never` the cookie is the only record of a choice; without it a switch cannot
    // outlive its redirect (the same in `@comvi/next`; a named limit).
    setLocaleOptions({ localeCookie: false });
    const { router, i18n } = await standOn("/home");
    await click(router, "/admin", "uk");

    expect([router.currentRoute.value.path, i18n.locale]).toEqual(["/admin", "en"]);
    // The stand's own setup write only.
    expect(getMockCookieWrites("comvi_locale")).toEqual(["en"]);
  });

  it("as-needed: a switch whose catalogs fail redirects back (cookie stays)", async () => {
    mockRuntimeConfig.public.comvi.localePrefix = "as-needed";
    const { router, i18n } = await standOn("/");
    // The core's contract: a refused switch resolves with the Error, the locale stays.
    i18n.setLocale = async (next: string) => {
      if (next === "uk") return new Error("load_failed");
      i18n.locale = next;
    };
    await click(router, "/uk/about");

    expect([router.currentRoute.value.path, i18n.locale, cookie()]).toEqual(["/about", "en", "en"]);
    expect(getMockCookieWrites("comvi_locale")).toEqual(["en"]);
  });
});

describe("a link to the URL on screen while a switch loads (`always`), against a real vue-router", () => {
  beforeEach(() => {
    mockRuntimeConfig.public.comvi.localePrefix = "always";
  });

  it("an ordinary link to the page on screen supersedes the pending switch: URL, locale and cookie stay together", async () => {
    const uk = gate();
    const { router, i18n } = await standOn("/en/home", { gates: { uk } });
    const pending = click(router, "/uk/home");
    await uk.reached;
    await click(router, "/en/home");
    uk.open();
    await pending;
    await settle();

    expect([router.currentRoute.value.path, i18n.locale, cookie()]).toEqual([
      "/en/home",
      "en",
      "en",
    ]);
  });

  it("a link to the page on screen while a switch to another page loads: the user stays on the page on screen", async () => {
    const uk = gate();
    const { router, i18n } = await standOn("/en/plurals", { gates: { uk } });
    const pending = click(router, "/uk/admin");
    await uk.reached;
    await click(router, "/en/plurals");
    uk.open();
    await pending;
    await settle();

    expect([router.currentRoute.value.path, i18n.locale, cookie()]).toEqual([
      "/en/plurals",
      "en",
      "en",
    ]);
  });

  it("a <NuxtLinkLocale locale> to the page on screen still switches for its own navigation", async () => {
    const { router, i18n } = await standOn("/en/home");
    const host = document.createElement("div");
    const app = createApp({
      render: () => h(NuxtLinkLocale as Component, { to: "/home", locale: "uk" }),
    });
    app.mount(host);
    host.querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    app.unmount();
    await router.push("/uk/home").catch(() => {});
    await settle();

    expect([router.currentRoute.value.path, i18n.locale]).toEqual(["/uk/home", "uk"]);
  });
});

describe("Nuxt's processing-middleware flag around the wait, against a real vue-router", () => {
  // Nuxt's own client hooks: the flag is set before the middleware, deleted when a navigation
  // ends; `navigateTo()` follows Nuxt's rule (the location only while the flag is set).
  const app = () => useNuxtApp() as { _processingMiddleware?: boolean };
  async function standWithNuxt(
    path: string,
    after?: NavigationGuardWithThis<undefined>,
    gates: Record<string, Gate> = {},
  ) {
    mockRuntimeConfig.public.comvi.localePrefix = "as-needed";
    const stand = await standOn(path, {
      before: () => void (app()._processingMiddleware = true),
      after,
      gates,
    });
    stand.router.afterEach(() => delete app()._processingMiddleware);
    stand.router.onError(() => delete app()._processingMiddleware);
    setNavigateToRouter(stand.router);
    return stand;
  }

  it("a user's navigateTo() while a switch loads navigates and supersedes the switch", async () => {
    const uk = gate();
    const { router, i18n } = await standWithNuxt("/admin", undefined, { uk });
    const pending = router.push("/uk/admin").catch(() => {});
    await uk.reached;
    // A click handler, a `<select>`: user code outside the middleware.
    await navigateTo("/home");
    uk.open();
    await pending;
    await settle();

    expect([router.currentRoute.value.path, i18n.locale, navigations]).toEqual([
      "/home",
      "en",
      ["/home"],
    ]);
  });

  it("a superseded switch's load that ends after the newer navigation landed ends its navigation and leaves the user's navigateTo() working", async () => {
    // An async page middleware on the switch's target, after the i18n middleware.
    const uk = gate();
    const reachedPage: string[] = [];
    const { router } = await standWithNuxt(
      "/admin",
      (to) => {
        if (to.path === "/uk/admin") reachedPage.push(to.path);
      },
      { uk },
    );
    const superseded = router.push("/uk/admin").catch(() => {});
    await uk.reached;
    await router.push("/home");
    // The uk load ends; the superseded navigation ends at the i18n middleware.
    uk.open();
    await superseded;
    await settle();
    // Nothing the superseded run did keeps `navigateTo()` answering with a location.
    await navigateTo("/about");

    expect([router.currentRoute.value.path, navigations, reachedPage]).toEqual([
      "/about",
      ["/about"],
      [],
    ]);
  });

  it.each(["push", "replace"] as const)(
    "a superseded switch's page middleware cannot navigate: the newer navigation lands (%s)",
    async (method) => {
      // On `/admin` (en) the user clicks `/uk/admin`, whose auth middleware sends to `/login`;
      // while `uk` loads, the user clicks `/de/home`.
      const uk = gate();
      const de = gate();
      const reachedPage: string[] = [];
      const { router, i18n } = await standWithNuxt(
        "/admin",
        (to) => {
          if (to.path !== "/uk/admin") return;
          reachedPage.push(to.path);
          return navigateTo("/login") as never;
        },
        { uk, de },
      );
      const superseded = router[method]("/uk/admin").catch(() => {});
      await uk.reached;
      const newer = router.push("/de/home").catch(() => {});
      await de.reached;
      // The core ends the superseded load first; its navigation would go on to its page middleware.
      uk.open();
      await settle();
      de.open();
      await Promise.all([superseded, newer]);
      await settle();

      expect([router.currentRoute.value.path, i18n.locale, navigations, reachedPage]).toEqual([
        "/de/home",
        "de",
        [],
        [],
      ]);
    },
  );

  it("the middleware's own redirect after a failed load is still a location, not a navigation", async () => {
    const { router, i18n } = await standWithNuxt("/admin");
    // The core's contract: a refused switch resolves with the Error, the locale stays.
    i18n.setLocale = async (next: string) => {
      if (next === "uk") return new Error("load_failed");
      i18n.locale = next;
    };
    await router.push("/uk/admin").catch(() => {});

    expect([router.currentRoute.value.path, i18n.locale, navigations]).toEqual([
      "/admin",
      "en",
      [],
    ]);
  });
});

describe.each([
  ["5", router5],
  ["4", router4 as unknown as typeof router5],
])("Back and Forward while a switch loads, against a real vue-router %s", (_, lib) => {
  // vue-router undoes a traversal (Back, Forward, `router.go()`) that a guard aborted with
  // `history.go(-delta)`, and leaves one a newer navigation cancelled alone: a superseded
  // traversal must end as a cancelled one, or the history moves away from the route on screen.
  beforeEach(() => {
    mockRuntimeConfig.public.comvi.localePrefix = "always";
  });

  it.each([
    ["Back, in memory", "memory", "back"],
    ["`router.go(-1)`, in memory", "memory", "go"],
    ["Back, in the browser's history under a base path", "web", "back"],
    ["`router.go(-1)`, in a hash history", "hash", "go"],
  ] as const)(
    "%s, then again while the first target's catalogs load: the URL and the page agree",
    async (_, kind, step) => {
      const history =
        kind === "memory"
          ? lib.createMemoryHistory()
          : kind === "web"
            ? lib.createWebHistory("/app/")
            : lib.createWebHashHistory();
      try {
        const de = gate();
        const { router, i18n } = await standOn("/en/home", {
          trail: ["/uk/home", "/de/home"],
          gates: { de },
          lib,
          history,
        });
        const traverse = () => (step === "back" ? router.back() : router.go(-1));
        traverse();
        await de.reached;
        traverse();
        await settle();
        de.open();
        await settle();

        expect([
          router.currentRoute.value.fullPath,
          history.location,
          i18n.locale,
          cookie(),
        ]).toEqual(["/uk/home", "/uk/home", "uk", "uk"]);
      } finally {
        history.destroy();
      }
    },
  );

  it("a traversal that a guard redirects, superseded while the redirect's catalogs load: the URL and the page agree", async () => {
    // A traversal with no step (in the browser, an in-page `#anchor` link), which the app's own
    // guard redirects: vue-router undoes an aborted one with `history.go(-1)`.
    const de = gate();
    let armed = false;
    const history = lib.createMemoryHistory();
    const pop = anchorPops(history);
    const { router, i18n } = await standOn("/en/home", {
      before: (to) =>
        armed && to.fullPath === "/en/home" ? ((armed = false), "/de/home") : undefined,
      gates: { de },
      lib,
      history,
    });
    armed = true;
    pop();
    await de.reached;
    await click(router, "/uk/home");
    de.open();
    await settle();

    expect([
      router.currentRoute.value.fullPath,
      router.options.history.location,
      i18n.locale,
    ]).toEqual(["/uk/home", "/uk/home", "uk"]);
  });

  it("Back, then a link while the Back target's catalogs load, then Back and Forward: both land", async () => {
    // The browser's history (the DOM environment's): an undo that finds no forward entry moves
    // nothing, and the router would then ignore the next real Back or Forward.
    const history = lib.createWebHistory();
    try {
      const de = gate();
      const { router } = await standOn("/en/home", {
        trail: ["/de/home"],
        gates: { de },
        lib,
        history,
      });
      const seen: string[][] = [];
      const look = () => seen.push([router.currentRoute.value.fullPath, history.location]);
      router.back();
      await de.reached;
      await click(router, "/en/plurals");
      de.open();
      await settle();
      look();
      router.back();
      await settle();
      look();
      router.forward();
      await settle();
      look();

      expect(seen).toEqual([
        ["/en/plurals", "/en/plurals"],
        ["/de/home", "/de/home"],
        ["/en/plurals", "/en/plurals"],
      ]);
    } finally {
      history.destroy();
    }
  });
});

describe("the newer navigation's cookie after a superseded switch, against a real vue-router", () => {
  it("a switch superseded by a navigation whose locale a query parameter names: that navigation's redirect records its locale", async () => {
    // On `/about` in `en` the user clicks `/uk/about`; while `uk` loads, the app goes to
    // `/home?lang=de`, which the middleware redirects to `/de/home` once `de` is in.
    mockRuntimeConfig.public.comvi.localePrefix = "as-needed";
    setLocaleOptions({ localeDetection: { queryParam: "lang" } });
    const uk = gate();
    const de = gate();
    const { router, i18n } = await standOn("/about", { gates: { uk, de } });
    const superseded = click(router, "/uk/about");
    await uk.reached;
    const newer = click(router, "/home?lang=de");
    await de.reached;
    uk.open();
    await settle();
    de.open();
    await Promise.all([superseded, newer]);
    await settle();

    expect([router.currentRoute.value.path, i18n.locale, cookie()]).toEqual([
      "/de/home",
      "de",
      "de",
    ]);
  });

  it("a navigation a later guard aborts, with nothing newer, still ends: the next navigation reads the locale on screen", async () => {
    // The page's own guard aborts the first `/uk/admin` after the switch: the text is in `uk`
    // under `/en/home`. The next navigation to a `uk` page is no change of the locale on screen.
    mockRuntimeConfig.public.comvi.localePrefix = "always";
    let abort = true;
    const { router, i18n } = await standOn("/en/home", {
      after: (to) => (to.path === "/uk/admin" && abort ? ((abort = false), false) : undefined),
    });
    await click(router, "/uk/admin");
    await click(router, "/uk/admin");

    expect([router.currentRoute.value.path, i18n.locale, cookie()]).toEqual([
      "/uk/admin",
      "uk",
      "en",
    ]);
  });
});

describe("Back and Forward to the default locale's unprefixed URL (`as-needed`), in the browser's history", () => {
  // The named switch to the default locale records it on its prefixed URL and lands on the
  // unprefixed one. A traversal back to that entry lands on the unprefixed URL itself: it
  // records the locale the page is shown in, as a traversal to a prefixed URL does.
  beforeEach(() => {
    mockRuntimeConfig.public.comvi.localePrefix = "as-needed";
  });

  async function walk() {
    const history = router5.createWebHistory();
    const { router, i18n } = await standOn("/uk/home", { history });
    const seen: (string | null | undefined)[][] = [];
    const look = () => seen.push([router.currentRoute.value.fullPath, i18n.locale, cookie()]);
    try {
      await click(router, "/home", "de");
      look();
      await click(router, "/home", "en");
      look();
      router.back();
      await settle();
      look();
      router.forward();
      await settle();
      look();
      // A plain link to the unprefixed URL is no traversal: it records nothing.
      await click(router, "/de/admin");
      await click(router, "/admin");
      look();
    } finally {
      history.destroy();
    }
    return seen;
  }

  it("a switch to de, to en, Back, Forward: the cookie follows the page; a plain link still records nothing", async () => {
    expect(await walk()).toEqual([
      ["/de/home", "de", "de"],
      ["/home", "en", "en"],
      ["/de/home", "de", "de"],
      ["/home", "en", "en"],
      ["/admin", "en", "de"],
    ]);
  });

  it("however the entry was first reached: a plain link to /admin keeps de, Back to it from /de/home records en", async () => {
    const history = router5.createWebHistory();
    try {
      const { router } = await standOn("/home", { history });
      setMockCookie("comvi_locale", "de");
      await click(router, "/admin");
      const afterLink = cookie();
      await click(router, "/de/home");
      router.back();
      await settle();
      expect([afterLink, router.currentRoute.value.fullPath, cookie()]).toEqual([
        "de",
        "/admin",
        "en",
      ]);
    } finally {
      history.destroy();
    }
  });

  it('with `redirectOn: "all"` Forward to the unprefixed URL records en; a plain link still follows the cookie', async () => {
    setLocaleOptions({ localeDetection: { redirectOn: "all" } });
    expect(await walk()).toEqual([
      ["/de/home", "de", "de"],
      ["/home", "en", "en"],
      ["/de/home", "de", "de"],
      ["/home", "en", "en"],
      ["/de/admin", "de", "de"],
    ]);
  });

  /** A URL as read, its escapes decoded: the router and the address bar escape differently. */
  const plain = (url: string) => decodeURI(url);
  /**
   * Back or Forward in the browser's history, until the router's route is the address bar's
   * whole URL, query and hash included (the navigation it starts, a redirect of it included,
   * has ended): the `popstate` arrives in a later task, and a redirect lands in a later one
   * still.
   */
  async function traverse(router: Router, step: "back" | "forward") {
    const popped = new Promise((resolve) =>
      window.addEventListener("popstate", resolve, { once: true }),
    );
    router[step]();
    await popped;
    await vi.waitFor(() =>
      expect(plain(router.currentRoute.value.fullPath)).toBe(
        plain(location.pathname + location.search + location.hash),
      ),
    );
    await settle();
  }

  /**
   * Forward from the entry on screen: where it lands, or `"no Forward"` when the history has no
   * later entry (vue-router's own record of the entry says so; no `popstate` would come).
   */
  async function forwardFrom(router: Router) {
    if (!(window.history.state as { forward?: string | null } | null)?.forward) return "no Forward";
    await traverse(router, "forward");
    return plain(router.currentRoute.value.fullPath);
  }

  /**
   * From `/`: a link to `start` (shown in en), the links of `away`, then Back once. Returns the
   * URL Back lands on, its locale, the cookie, and where Forward then lands.
   */
  async function backTo(start: string, away: [to: string, locale?: string][]) {
    const history = router5.createWebHistory();
    try {
      const { router, i18n } = await standOn("/", { history });
      await click(router, start);
      for (const [to, locale] of away) await click(router, to, locale);
      await traverse(router, "back");
      const landed = [plain(router.currentRoute.value.fullPath), i18n.locale, cookie()];
      return [...landed, await forwardFrom(router)];
    } finally {
      history.destroy();
    }
  }

  /**
   * From `/`: a switch to de, a switch to en, then Back twice to `/`. Returns what `/` shows
   * and where Forward lands.
   */
  async function backToRoot() {
    const history = router5.createWebHistory();
    try {
      const { router, i18n } = await standOn("/", { history });
      await click(router, "/home", "de");
      await click(router, "/home", "en");
      await traverse(router, "back");
      await traverse(router, "back");
      const root = [router.currentRoute.value.fullPath, i18n.locale, cookie()];
      return { root, forward: await forwardFrom(router) };
    } finally {
      history.destroy();
    }
  }

  it("Back to `/` after a switch to de and to en → `/` in en, the cookie en, Forward still there", async () => {
    const walked = await backToRoot();

    expect(walked).toEqual({ root: ["/", "en", "en"], forward: "/de/home" });
  });

  it('Back to `/` with `redirectOn: "all"` → `/` in en, the cookie en, Forward still there', async () => {
    setLocaleOptions({ localeDetection: { redirectOn: "all" } });

    const walked = await backToRoot();

    expect(walked).toEqual({ root: ["/", "en", "en"], forward: "/de/home" });
  });

  it.each([
    ["a query", "/?q=café"],
    ["a hash", "/#café"],
  ])(
    "Back to `/` with %s of escaped characters → that URL in en, the cookie en, Forward still there",
    async (_name, start) => {
      const landed = await backTo(start, [["/home", "de"]]);

      expect(landed).toEqual([start, "en", "en", "/de/home"]);
    },
  );

  it('order ["cookie", "query"]: Back to `/?lang=de`, which a cookie en showed in en → it stays in en', async () => {
    setLocaleOptions({ localeDetection: { order: ["cookie", "query"], queryParam: "lang" } });

    const landed = await backTo("/?lang=de", [["/admin"]]);

    expect(landed).toEqual(["/?lang=de", "en", "en", "/admin"]);
  });

  it("Back from /de/home to `/?lang=en` → the cookie en", async () => {
    setLocaleOptions({ localeDetection: { queryParam: "lang" } });

    const landed = await backTo("/?lang=en", [["/home", "de"]]);

    expect(landed).toEqual(["/?lang=en", "en", "en", "/de/home"]);
  });

  it("Back to /admin from /about, both shown in en, no cookie stored → still no cookie", async () => {
    const history = router5.createWebHistory();
    try {
      const { router } = await standOn("/home", { history });
      setMockCookie("comvi_locale", undefined);
      await click(router, "/admin");
      await click(router, "/about");

      await traverse(router, "back");

      expect([router.currentRoute.value.fullPath, cookie()]).toEqual(["/admin", undefined]);
    } finally {
      history.destroy();
    }
  });

  it("Back to /admin from /about, both shown in en, the cookie de → the cookie en", async () => {
    const landed = await backTo("/home", [["/home", "de"], ["/admin"], ["/about"]]);

    expect(landed).toEqual(["/admin", "en", "en", "/about"]);
  });

  it("a Back an earlier guard aborts leaves no mark: a later link to `/?lang=de` → `/de` in de", async () => {
    setLocaleOptions({ localeDetection: { queryParam: "lang" } });
    let abort = true;
    const history = router5.createWebHistory();
    try {
      const { router, i18n } = await standOn("/home", {
        history,
        before: (to) => (to.path === "/home" && abort ? ((abort = false), false) : undefined),
      });
      await click(router, "/admin");
      const undone = new Promise((resolve) =>
        window.addEventListener("popstate", () => setTimeout(resolve), { once: true }),
      );
      router.back();
      await undone;
      await vi.waitFor(() => expect(location.pathname).toBe("/admin"));
      await settle();

      await click(router, "/?lang=de");

      expect([router.currentRoute.value.path, i18n.locale]).toEqual(["/de", "de"]);
    } finally {
      history.destroy();
    }
  });

  it("Back from /de/admin to /de/home, the cookie changed to en meanwhile → the cookie stays en", async () => {
    const history = router5.createWebHistory();
    try {
      const { router } = await standOn("/home", { history });
      await click(router, "/home", "de");
      await click(router, "/de/admin");
      setMockCookie("comvi_locale", "en");

      await traverse(router, "back");

      expect([router.currentRoute.value.fullPath, cookie()]).toEqual(["/de/home", "en"]);
    } finally {
      history.destroy();
    }
  });

  it("`router.replace()` of `/` on screen with the cookie de is no traversal → `/de`", async () => {
    const history = router5.createWebHistory();
    try {
      const { router } = await standOn("/home", { history });
      await click(router, "/");
      setMockCookie("comvi_locale", "de");

      await router.replace({ path: "/", force: true }).catch(() => {});

      expect(router.currentRoute.value.fullPath).toBe("/de");
    } finally {
      history.destroy();
    }
  });

  it("a plain link to `/` with the cookie de is no traversal → `/de`", async () => {
    const history = router5.createWebHistory();
    try {
      const { router } = await standOn("/home", { history });
      setMockCookie("comvi_locale", "de");

      await click(router, "/");

      expect(router.currentRoute.value.fullPath).toBe("/de");
    } finally {
      history.destroy();
    }
  });
});

describe("Back or Forward under Nuxt's router without pages (no history object)", () => {
  it("a popstate marks the next navigation only: it reads true twice, the one after it false", () => {
    const app = useNuxtApp();
    const router = { options: {}, afterEach: () => {}, onError: () => {} };
    const nav = { fullPath: "/x" };
    popped(app, router, { fullPath: "/" });

    window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
    const reads = [popped(app, router, nav), popped(app, router, nav)];

    expect([...reads, popped(app, router, { fullPath: "/x" })]).toEqual([true, true, false]);
  });
});
