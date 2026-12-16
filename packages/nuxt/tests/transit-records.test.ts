/**
 * Transit URLs have a route record. A named switch links to the locale's prefixed URL in every
 * mode (`/en/about` under `as-needed`, `/de/about` under `never`), which no page record carries:
 * the route middleware answers it with a redirect. Without a record vue-router warns "No match
 * found" for every such link and navigation, and Nuxt 3 shows its 404 page for a navigation
 * there that ends before its redirect (`to.matched` is empty, whatever the failure).
 *
 * Here: the module's real `setup()`, its real router options file evaluated, a real vue-router
 * (4 and 5) with the records Nuxt would hand it, and the real route middleware run the way
 * Nuxt's router plugin runs it.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { h } from "vue";
import * as router5 from "vue-router";
import * as router4 from "vue-router-4";
import type { RouteLocationNormalized, RouteRecordRaw } from "vue-router";
import { createI18n } from "@comvi/core";
import middleware from "../src/runtime/middleware/i18n.global";
import start from "../src/runtime/middleware/start.global";
import transitPage from "../src/runtime/transit";
import { transitHeads, transitPath } from "../src/routes";
import {
  mockRuntimeConfig,
  resetMocks,
  setMockCookie,
  setMockI18n,
  setMockRoute,
  setNavigateToRouter,
  setRouterOverride,
} from "./mocks/nuxt-app";
import { useCookie, useNuxtApp } from "#app";

const HERE = dirname(fileURLToPath(import.meta.url));

vi.mock("@nuxt/kit", () => ({
  defineNuxtModule: (definition: unknown) => definition,
  // The module's own files, where they are: the options file imports the transit page.
  createResolver: () => ({ resolve: (path: string) => join(HERE, "../src", path) }),
  findPath: vi.fn(async () => undefined),
  addPlugin: vi.fn(),
  addTemplate: () => ({ dst: "/build/x" }),
  addImports: vi.fn(),
  addComponent: vi.fn(),
  addServerImports: vi.fn(),
  addServerPlugin: vi.fn(),
  addRouteMiddleware: vi.fn(),
  extendPages: vi.fn(),
  updateTemplates: vi.fn(),
}));

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

type Routes = (routes: RouteRecordRaw[]) => RouteRecordRaw[];
/**
 * The `routes` option of the router options file the module registers for these options
 * (`pages:routerOptions`), or `undefined` when it registers none. `earlier`: the files before it.
 */
async function routesOption(
  options: Record<string, unknown>,
  earlier: string[] = [],
): Promise<Routes | undefined> {
  const buildDir = mkdtempSync(join(HERE, ".tmp-transit-"));
  dirs.push(buildDir);
  const hooks = new Map<string, (...args: unknown[]) => unknown>();
  const nuxt = {
    hook: (name: string, fn: (...args: unknown[]) => unknown) => void hooks.set(name, fn),
    options: {
      runtimeConfig: { public: {} },
      srcDir: "/absent-src",
      rootDir: "/absent-root",
      buildDir,
      build: { transpile: [] },
      vite: { optimizeDeps: { include: [] } },
    },
  };
  vi.resetModules();
  const definition = (await import("../src/module")).default as unknown as {
    setup(o: unknown, n: unknown): Promise<void>;
  };
  await definition.setup(
    { timeZone: "UTC", locales: ["en", "uk", "de"], defaultLocale: "en", ...options },
    nuxt,
  );
  const hook = hooks.get("pages:routerOptions");
  if (!hook) return undefined;
  const ctx = {
    files: earlier.map((path) => ({ path })) as { path: string; optional?: boolean }[],
  };
  hook(ctx);
  const own = ctx.files[ctx.files.length - 1]!;
  expect(own.optional).toBe(true);
  return (await import(/* @vite-ignore */ own.path)).default.routes;
}

const Page = { render: () => h("div") };
const PAGES = ["/", "/about", "/x"];
/** The page records the module leaves Nuxt with, without a map (its clones by the mode). */
function pageRecords(mode: string, locales = ["en", "uk", "de"]): RouteRecordRaw[] {
  const bare = PAGES.map((path) => ({ path, name: path, component: Page }));
  const clones = (codes: string[]) =>
    codes.flatMap((l) =>
      PAGES.map((p) => ({
        path: p === "/" ? `/${l}` : `/${l}${p}`,
        name: `${p}___${l}`,
        component: Page,
      })),
    );
  if (mode === "never") return bare;
  if (mode === "always") return clones(locales);
  if (mode === "prefix-and-default") return [...bare, ...clones(locales)];
  return [...bare, ...clones(locales.filter((l) => l !== "en"))];
}

const LIBS = [
  ["5", router5],
  ["4", router4 as unknown as typeof router5],
] as const;

describe("the transit prefixes of a mode", () => {
  const base = { locales: ["en", "uk", "de"], defaultLocale: "en" };
  const domains = [{ domain: "a.test", defaultLocale: "en", locales: ["en", "uk", "de"] }];
  it.each([
    ["never", undefined, undefined, ["en", "uk", "de"]],
    ["as-needed", undefined, undefined, ["en"]],
    ["always", undefined, undefined, []],
    ["prefix-and-default", undefined, undefined, []],
    // A custom prefix is the segment the middleware reads; under `never` prefixes are inert.
    ["as-needed", { en: "/english", uk: "/ua" }, undefined, ["english"]],
    ["never", { en: "/english", uk: "/ua" }, undefined, ["en", "uk", "de"]],
    // With domains the table has a prefixed clone of every locale in a prefix mode.
    ["as-needed", undefined, domains, []],
    ["always", undefined, domains, []],
    ["never", undefined, domains, ["en", "uk", "de"]],
  ] as const)("%s, prefixes %j, domains %j", (localePrefix, localePrefixes, d, heads) => {
    expect(transitHeads({ ...base, localePrefix, localePrefixes, domains: d as never })).toEqual(
      heads,
    );
  });

  it("one record path for a prefix", () => {
    expect(transitPath("en")).toBe("/en/:comvi(.*)*");
  });
});

describe("the module's router options", () => {
  it.each([
    ["always", {}],
    ["prefix-and-default", {}],
    [
      "as-needed",
      { domains: [{ domain: "a.test", defaultLocale: "en", locales: ["en", "uk", "de"] }] },
    ],
  ])("%s %j: no transit prefix, no options file", async (localePrefix, extra) => {
    expect(await routesOption({ localePrefix, ...extra })).toBeUndefined();
  });

  it.each([
    ["as-needed", ["/en/:comvi(.*)*"]],
    ["never", ["/en/:comvi(.*)*", "/uk/:comvi(.*)*", "/de/:comvi(.*)*"]],
  ])("%s: one record for each transit prefix, after every page's", async (localePrefix, paths) => {
    const routes = (await routesOption({ localePrefix }))!;
    const pages = pageRecords(localePrefix);
    const out = routes(pages);
    expect(out.slice(0, pages.length)).toEqual(pages);
    expect(out.slice(pages.length).map((r) => r.path)).toEqual(paths);
    // Not a page of the app: no name, no meta, no alias, no redirect; the module's own page.
    for (const r of out.slice(pages.length)) {
      expect(Object.keys(r).sort()).toEqual(["component", "path"]);
      expect(r.component).toMatchObject({ name: transitPage.name });
    }
    // The table Nuxt handed over is not changed (a hot update hands it over again).
    expect(pages).toHaveLength(PAGES.length * (localePrefix === "never" ? 1 : 3));
  });

  // The module's file replaces an earlier file's `routes` and must run it first, as Nuxt would
  // (`await routes(r) ?? r`): the app's records stay, the transit records follow them.
  it.each([
    ["sync", "(rs) => [...rs, { path: '/app' }]", ["/x", "/app"]],
    ["async", "async (rs) => [...rs, { path: '/app' }]", ["/x", "/app"]],
    ["returning nothing", "(rs) => { rs[0].meta = { app: 1 }; }", ["/x"]],
    ["async, returning nothing", "async () => {}", ["/x"]],
    ["absent", undefined, ["/x"]],
  ])(
    "after an app's own `routes` (%s): the app's result is kept, the transit records follow",
    async (_, source, kept) => {
      const dir = mkdtempSync(join(HERE, ".tmp-app-routes-"));
      dirs.push(dir);
      const file = join(dir, "router.options.mjs");
      writeFileSync(file, `export default { ${source ? `routes: ${source}` : ""} };\n`);
      const routes = (await routesOption({ localePrefix: "never" }, [file]))!;
      const out = await routes([{ path: "/x", component: Page }]);
      expect(out.map((r) => r.path)).toEqual([
        ...kept,
        "/en/:comvi(.*)*",
        "/uk/:comvi(.*)*",
        "/de/:comvi(.*)*",
      ]);
      if (source?.includes("meta")) expect(out[0]!.meta).toEqual({ app: 1 });
    },
  );

  it("with a map: the map's records are marked and the transit records follow", async () => {
    const routes = (await routesOption({
      localePrefix: "as-needed",
      pathnames: { "/about": { de: "/ueber" } },
    }))!;
    const out = routes([
      {
        path: "/about",
        component: Page,
        meta: { comvi: { src: "/about", locale: "en", key: "/about" } },
      },
      { path: "/x", component: Page },
    ]) as (RouteRecordRaw & { sensitive?: boolean })[];
    expect(out.map((r) => [r.path, !!r.sensitive])).toEqual([
      ["/about", true],
      ["/x", false],
      ["/en/:comvi(.*)*", false],
    ]);
  });

  it("with a map and no transit prefix (`always`): only the marks", async () => {
    const routes = (await routesOption({
      localePrefix: "always",
      pathnames: { "/about": { de: "/ueber" } },
    }))!;
    expect(routes([{ path: "/x", component: Page }]).map((r) => r.path)).toEqual(["/x"]);
  });

  it("the transit page is never a page: rendered, it is the middleware's 404", () => {
    let thrown: unknown;
    try {
      (transitPage as { setup(): void }).setup();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({ statusCode: 404, statusMessage: "Page not found", fatal: true });
  });
});

describe.each(LIBS)("the router with the module's records, vue-router %s", (_, lib) => {
  const warned: string[] = [];
  beforeEach(() => {
    warned.length = 0;
    vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
      warned.push(args.map(String).join(" "));
    });
  });
  const noMatch = () => warned.filter((m) => m.includes("No match found"));
  async function routerOf(localePrefix: string, extra: RouteRecordRaw[] = []) {
    const routes = await routesOption({ localePrefix });
    const pages = [...pageRecords(localePrefix), ...extra];
    return lib.createRouter({
      history: lib.createMemoryHistory(),
      routes: routes ? routes(pages) : pages,
    });
  }

  it.each([
    [
      "as-needed",
      [
        "/en",
        "/en/",
        "/en/about",
        "/en/about/",
        "/en/a/b/c",
        "/EN/about",
        "/en/about?x=1#h",
        "/en/nope",
      ],
    ],
    ["never", ["/en", "/uk", "/de/", "/de/about", "/uk/a/b", "/DE/x", "/uk/about?x=1", "/en/nope"]],
  ])(
    "%s: every URL under a transit prefix has a record, and nothing is logged",
    async (mode, urls) => {
      const router = await routerOf(mode);
      for (const url of urls) {
        const route = router.resolve(url);
        expect([url, route.matched.length, route.name]).toEqual([url, 1, undefined]);
        expect((route.matched[0]!.components as { default: unknown }).default).toMatchObject({
          name: transitPage.name,
        });
      }
      expect(noMatch()).toEqual([]);
    },
  );

  it.each([
    // A real prefix's unknown URL, an unknown URL, a segment that only begins with a code.
    ["as-needed", ["/uk/nope", "/nope", "/english", "/en-GB/about", "/enx"]],
    ["never", ["/nope", "/english", "/en-GB/about", "/a/de/about"]],
    ["always", ["/", "/about", "/nope", "/en/nope"]],
  ])("%s: an unknown URL has none (the framework's 404)", async (mode, urls) => {
    const router = await routerOf(mode);
    for (const url of urls) expect([url, router.resolve(url).matched.length]).toEqual([url, 0]);
  });

  it("a page's own record wins wherever it matches", async () => {
    const router = await routerOf("as-needed", [
      // the app's catch-all and a dynamic page
      { path: "/:slug(.*)*", name: "all", component: Page },
      { path: "/p/:id()", name: "p", component: Page },
    ]);
    expect(router.resolve("/about").name).toBe("/about");
    expect(router.resolve("/uk/about").name).toBe("/about___uk");
    expect(router.resolve("/uk").name).toBe("/___uk");
    expect(router.resolve("/p/1").name).toBe("p");
    expect(router.resolve("/foo/bar").name).toBe("all");
    // Under the transit prefix the middleware answers before any page: the transit record,
    // not the app's catch-all, whose `validate` and page middleware so never run for it.
    expect(router.resolve("/en/foo").name).toBeUndefined();
    expect(router.resolve("/en/foo").matched).toHaveLength(1);
  });

  it("`never`: a page whose path begins with a code keeps its own record", async () => {
    const router = await routerOf("never", [{ path: "/de/x", name: "de-x", component: Page }]);
    expect(router.resolve("/de/x").name).toBe("de-x");
    expect(router.resolve("/de/y").name).toBeUndefined();
    expect(router.resolve("/de/y").matched).toHaveLength(1);
  });

  it("a link to a transit URL is not the page on screen's (no active class)", async () => {
    const router = await routerOf("never");
    await router.push("/about");
    const here = router.currentRoute.value.matched[0]!;
    const link = router.resolve("/de/about").matched[0]!;
    expect(link).not.toBe(here);
    expect(link.aliasOf).toBeUndefined();
    expect(here.aliasOf).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------------------------
// The route middleware over those records, as Nuxt's router plugin runs it in the browser.
// ---------------------------------------------------------------------------------------------
type Mw = (to: RouteLocationNormalized, from: RouteLocationNormalized) => unknown;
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
const idle = async () => {
  for (let i = 0; i < 80; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  for (let i = 0; i < 80; i++) await Promise.resolve();
};
const app = () => useNuxtApp() as Record<string, unknown>;

async function stand(
  lib: typeof router5,
  mode: "never" | "as-needed",
  gates: Record<string, Gate>,
) {
  mockRuntimeConfig.public.comvi.locales = ["en", "uk", "de"];
  mockRuntimeConfig.public.comvi.localePrefix = mode;
  const routes = (await routesOption({ localePrefix: mode }))!;
  // (the module import above reset the modules: the mocks' state is this test's from here on)
  const router = lib.createRouter({
    history: lib.createMemoryHistory(),
    routes: routes(pageRecords(mode)),
  });
  await router.push("/about");
  const i18n = createI18n({
    locale: "en",
    messages: { en: { hi: "en" } },
    loader: async (locale) => {
      if (gates[locale]) await gates[locale].wait();
      return { hi: locale };
    },
    onError: () => {},
  });
  setMockI18n(i18n);
  setMockCookie("comvi_locale", "en");
  /** Nuxt 3's own rule (`pages/runtime/plugins/router.js`): a navigation that ENDS on a route without a record shows the 404 page, whatever its failure. */
  const notFound: string[] = [];
  const ends: string[] = [];
  router.beforeEach(async (to, from) => {
    app()._processingMiddleware = true;
    for (const mw of [start as unknown as Mw, middleware as unknown as Mw]) {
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
  });
  router.afterEach((to, _from, failure) => {
    delete app()._processingMiddleware;
    ends.push(`${to.fullPath}:${failure ? failure.type : "ok"}`);
    if (to.matched.length === 0) notFound.push(to.fullPath);
    if (!failure) setMockRoute({ path: to.path, fullPath: to.fullPath });
  });
  setRouterOverride(router);
  setNavigateToRouter(router);
  setMockRoute({ path: "/about", fullPath: "/about" });
  return { router, i18n, notFound, ends };
}

describe.each(LIBS)("a navigation to a transit URL, vue-router %s", (_, lib) => {
  const warned: string[] = [];
  beforeEach(() => {
    resetMocks();
    warned.length = 0;
    vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
      warned.push(args.map(String).join(" "));
    });
  });
  const noMatch = () => warned.filter((m) => m.includes("No match found"));
  const cookie = () => useCookie("comvi_locale").value;

  it.each(["never", "as-needed"] as const)(
    "%s: a switch link lands on the public path, and the router logs nothing",
    async (mode) => {
      const s = await stand(lib, mode, {});
      await s.router.push("/uk/about");
      await idle();
      await s.router.push("/en/x");
      await idle();
      expect([s.router.currentRoute.value.fullPath, s.i18n.locale, cookie()]).toEqual([
        "/x",
        "en",
        "en",
      ]);
      expect(s.notFound).toEqual([]);
      expect(noMatch()).toEqual([]);
    },
  );

  it("`never`: a superseded switch ends on a route WITH a record (Nuxt 3 shows no 404 page)", async () => {
    const uk = gate();
    const s = await stand(lib, "never", { uk });
    const first = s.router.push("/uk/about").catch((e) => e);
    await uk.reached;
    // a locale link to another page, its locale loads at once
    await s.router.push("/de/x");
    uk.open();
    await first;
    await idle();
    expect([s.router.currentRoute.value.fullPath, s.i18n.locale, cookie()]).toEqual([
      "/x",
      "de",
      "de",
    ]);
    // the superseded navigation did end as cancelled, on the transit URL
    expect(s.ends).toContain("/uk/about:8");
    expect(s.notFound).toEqual([]);
    expect(noMatch()).toEqual([]);
  });

  it.each(["never", "as-needed"] as const)(
    "%s: /uk/about loads, then /de/about whose catalog is in: the older end leaves the newer cookie",
    async (mode) => {
      const uk = gate();
      const s = await stand(lib, mode, { uk });
      // de is in the instance already
      await s.i18n.setLocale("de");
      await s.i18n.setLocale("en");
      const first = s.router.push("/uk/about").catch((e) => e);
      await uk.reached;
      const second = s.router.push("/de/about").catch((e) => e);
      uk.open();
      await Promise.all([first, second]);
      await idle();
      expect([s.router.currentRoute.value.fullPath, s.i18n.locale, cookie()]).toEqual([
        mode === "never" ? "/about" : "/de/about",
        "de",
        "de",
      ]);
      expect(s.notFound).toEqual([]);
    },
  );

  it("`never`: superseded by a link to the page on screen: no 404 page either", async () => {
    const uk = gate();
    const s = await stand(lib, "never", { uk });
    const first = s.router.push("/uk/about").catch((e) => e);
    await uk.reached;
    await s.router.push("/about");
    uk.open();
    await first;
    await idle();
    expect([s.router.currentRoute.value.fullPath, s.i18n.locale, cookie()]).toEqual([
      "/about",
      "en",
      "en",
    ]);
    expect(s.notFound).toEqual([]);
  });

  it("`as-needed`: a superseded switch to the default locale's transit URL: no 404 page", async () => {
    const s = await stand(lib, "as-needed", {});
    await s.router.push("/uk/about");
    await idle();
    // back to English by its switch link, and at once a link to another locale's page
    const first = s.router.push("/en/about").catch((e) => e);
    await s.router.push("/de/x");
    await first;
    await idle();
    expect(s.ends).toContain("/en/about:8");
    expect([s.router.currentRoute.value.fullPath, s.i18n.locale, cookie()]).toEqual([
      "/de/x",
      "de",
      "de",
    ]);
    expect(s.notFound).toEqual([]);
    expect(noMatch()).toEqual([]);
  });

  it("a URL that is no page still ends without a record (the framework's 404)", async () => {
    const s = await stand(lib, "never", {});
    await s.router.push("/nope");
    await idle();
    expect(s.notFound).toEqual(["/nope"]);
    // and a transit URL of a path that is no page goes to that path, the 404 there
    await s.router.push("/de/nope2");
    await idle();
    expect(s.router.currentRoute.value.fullPath).toBe("/nope2");
    expect(s.notFound).toEqual(["/nope", "/nope2"]);
  });
});
