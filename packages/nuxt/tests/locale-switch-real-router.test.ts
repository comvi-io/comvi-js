/**
 * A `<NuxtLinkLocale locale>` switch under `localePrefix: "never"`, through a REAL
 * `vue-router`: the link names the locale by its prefix (`/uk/admin`, a transit URL no route
 * record has), the global middleware switches and redirects to the public path, and only the
 * router knows when that navigation ends (lands, is cancelled by a newer one, or a guard
 * throws) and whether a route record redirected it. The router stub of
 * `tests/mocks/nuxt-app.ts` runs no guards and reports no failures, so none of these cases can
 * be seen there. The middleware and the component are the real ones; `#app` is stubbed.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { createApp, h, type Component } from "vue";
import {
  createMemoryHistory,
  createRouter,
  type NavigationGuardWithThis,
  type RouteRecordRaw,
} from "vue-router";
import middleware from "../src/runtime/middleware/i18n.global";
import NuxtLinkLocale from "../src/runtime/components/NuxtLinkLocale";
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
  }: {
    before?: NavigationGuardWithThis<undefined>;
    after?: NavigationGuardWithThis<undefined>;
    gates?: Record<string, Gate>;
  } = {},
) {
  const router = createRouter({ history: createMemoryHistory(), routes: ROUTES });
  await router.push(path);
  const i18n = slowInstance("en", gates);
  setMockI18n(i18n);
  setMockCookie("comvi_locale", "en");
  if (before) router.beforeEach(before);
  router.beforeEach((to) => middleware(to) as never);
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

  it("a superseded switch's page middleware cannot navigate: the newer navigation lands", async () => {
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
    const superseded = router.push("/uk/admin").catch(() => {});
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
  });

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
