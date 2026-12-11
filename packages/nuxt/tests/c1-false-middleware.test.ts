/**
 * Routing contract 5.3 in the route middleware (lot C1; the core's `t: 1` / `t: 2`, design note
 * B.4): every decision is made before `setLocale`, the cookie and the prefix. The module's table
 * in a REAL vue-router; the middleware runs on what that router matched, on the server and in
 * the browser.
 */
import { PREFIX_AND_DEFAULT } from "./modes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import { shallowRef } from "vue";
import middleware from "../src/runtime/middleware/i18n.global";
import start from "../src/runtime/middleware/start.global";
import { generateRoutes } from "../src/routes";
import type { LocalePrefixMode, PathnamesMap } from "../src/runtime/_vendor/locale-routing";
import {
  deferredInstance,
  endNavigation,
  fakeInstance,
  getMockCookieWrites,
  mockRuntimeConfig,
  resetMocks,
  setLocaleOptions,
  setMockCookie,
  setMockI18n,
  setMockRequestHeaders,
  setRouterOverride,
  useNuxtApp,
} from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";

const LOCALES = ["en", "de", "uk"];

const PAGES = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
  { name: "admin", path: "/admin" },
  { name: "admin-users", path: "/admin/users" },
  { name: "x-id", path: "/x/:id()" },
  { name: "x-admin", path: "/x/admin" },
  { name: "blog-slug", path: "/blog/:slug()" },
];
const MAP: PathnamesMap = {
  "/admin": false,
  "/x/admin": false,
  "/x/[id]": { en: "/y/[id]" },
  "/about": { de: false, uk: "/pro-nas" },
  "/blog/[slug]": { de: false },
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

let MODE: LocalePrefixMode = "as-needed";
function app(map: PathnamesMap = MAP) {
  const pages = PAGES();
  const { map: effective, tables } = generateRoutes(
    pages,
    { pathnames: map, locales: LOCALES, defaultLocale: "en", localePrefix: MODE },
    {},
  );
  mockRuntimeConfig.public.comvi.localePrefix = MODE;
  setPathnames(structuredClone(effective), {
    unprefixed: MODE === "never" ? LOCALES : [],
    names: tables.names,
  });
  const router = createRouter({ history: createMemoryHistory(), routes: records(pages) });
  setRouterOverride(router);
  return router;
}

/** The middleware for `url` as the router matched it: its answer, the locale calls, the cookie. */
async function visit(
  url: string,
  o: {
    server?: boolean;
    raw?: string;
    start?: string;
    cookie?: string;
    fail?: boolean;
    /** A client navigation's `from`: the URL on screen. */
    from?: string;
  } = {},
) {
  const router = app();
  vi.stubGlobal("__COMVI_TEST_SERVER__", o.server ?? true);
  const instance = fakeInstance(o.start ?? "en");
  const calls: string[] = [];
  const setLocale = instance.setLocale;
  // A locale change outside a navigation is recorded in the cookie by the plugin: every
  // setLocale of the middleware runs inside its navigation count.
  instance.setLocale = (l: string) => (
    calls.push((useNuxtApp() as { _comviNavigating?: number })._comviNavigating ? l : `${l}!`),
    o.fail ? Promise.resolve(new Error("load_failed")) : setLocale(l)
  );
  setMockI18n(instance);
  if (o.cookie) setMockCookie("comvi_locale", o.cookie);
  const before = getMockCookieWrites("comvi_locale").length;
  if (o.raw)
    (useNuxtApp() as { ssrContext?: unknown }).ssrContext = {
      event: { node: { req: { url: o.raw } }, context: {} },
    };
  const r = router.resolve(url);
  const f = o.from === undefined ? undefined : router.resolve(o.from);
  const result = (await middleware(
    {
      name: r.name,
      path: r.path,
      fullPath: url,
      params: r.params as Record<string, string>,
      matched: r.matched,
      query: {},
    },
    f && {
      name: f.name,
      path: f.path,
      fullPath: o.from!,
      params: f.params as Record<string, string>,
      matched: f.matched,
      query: {},
    },
  )) as
    | { path?: string; external?: boolean; redirectCode?: number; aborted?: { statusCode: number } }
    | undefined;
  if (result === undefined) endNavigation();
  const pending = (useNuxtApp() as { _comviCookie?: { value: string } })._comviCookie;
  return {
    // The code the middleware passed to `navigateTo` (Nuxt's default is 302), not an assumed one.
    status: result?.aborted
      ? result.aborted.statusCode
      : result?.path
        ? (result.redirectCode ?? 302)
        : 200,
    location: result?.path ?? null,
    external: !!result?.external,
    setLocale: calls,
    locale: instance.locale,
    cookie: getMockCookieWrites("comvi_locale").slice(before).at(-1) ?? pending?.value ?? null,
  };
}

beforeEach(() => {
  resetMocks();
  MODE = "as-needed";
  mockRuntimeConfig.public.comvi.locales = LOCALES;
  mockRuntimeConfig.public.comvi.localeObjects = {};
  setMockRequestHeaders({ "sec-fetch-dest": "document" });
});
afterEach(() => setRouterOverride(null));

describe("t 2: a page outside i18n", () => {
  it.each([true, false])(
    "at its own URL i18n is bypassed (server %s): no locale, no cookie",
    async (server) => {
      expect(await visit("/admin", { server, cookie: "de" })).toMatchObject({
        status: 200,
        setLocale: [],
        locale: "en",
        cookie: null,
      });
    },
  );

  it("with a locale prefix: 404, rendered in that locale, no cookie", async () => {
    expect(await visit("/de/admin", { cookie: "uk" })).toMatchObject({
      status: 404,
      locale: "de",
      cookie: null,
    });
  });

  it("deeper paths inherit nothing: /admin/users is the default locale's page", async () => {
    expect(await visit("/admin/users", { cookie: "de" })).toMatchObject({
      status: 200,
      locale: "en",
    });
  });

  it("reached through the canonical owner from another URL: ONE redirect, unprefixed, no cookie", async () => {
    expect(await visit("/y/admin", { cookie: "de", start: "de" })).toMatchObject({
      status: 307,
      location: "/x/admin",
      setLocale: [],
      cookie: null,
    });
  });

  it("the direct-entry rule: the request line in another spelling is ONE HTTP redirect to its URL", async () => {
    expect(await visit("/admin", { raw: "/%61dmin" })).toMatchObject({
      status: 307,
      location: "/admin",
      external: true,
      setLocale: [],
      cookie: null,
    });
    expect(await visit("/admin", { raw: "/admin" })).toMatchObject({ status: 200, setLocale: [] });
  });
});

describe("t 1: the page is switched off in the selected locale", () => {
  it("fix S3: a reselection whose catalogs fail to load: the locale on screen has no URL for the page → 404, never /undefined", async () => {
    setLocaleOptions({ localeDetection: { redirectOn: "all" } });
    for (const server of [true, false]) {
      const answer = await visit("/about", { server, cookie: "de", start: "de", fail: true });
      expect(answer).toMatchObject({ status: 404, cookie: null });
      expect(String(answer.location)).not.toContain("undefined");
    }
  });

  it("fix S9: the 5.3 branches and the slug read live in #build/comvi.pathnames (an app without a map ships none)", () => {
    const dir = join(__dirname, "../src/runtime");
    for (const file of ["middleware/i18n.global.ts", "plugin.ts"])
      expect([
        file,
        /\.t === [12]|slugLocale|hasUrl\(/.test(readFileSync(join(dir, file), "utf8")),
      ]).toEqual([file, false]);
  });

  it("fix S3: no runtime file asserts a URL the core may not have (pathOf/pathIn/pageUrl(...)!)", () => {
    const dir = join(__dirname, "../src/runtime");
    const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(
      (f) => f.endsWith(".ts") && !f.startsWith("_vendor"),
    );
    const hits = files.filter((f) =>
      /\b(pathOf|pathIn|pageUrl)\([^;]*?\)!/.test(readFileSync(join(dir, f), "utf8")),
    );
    expect(hits).toEqual([]);
  });

  it.each([true, false])("the locale from the prefix: 404 (server %s)", async (server) => {
    expect(await visit("/de/about", { server, cookie: "en" })).toMatchObject({
      status: 404,
      setLocale: ["de"],
      locale: "de",
      cookie: null,
    });
  });

  it('a detected locale: ONE reselection, the default locale\'s page, no cookie (redirectOn "all")', async () => {
    setLocaleOptions({ localeDetection: { redirectOn: "all" } });
    expect(await visit("/about", { cookie: "de" })).toMatchObject({
      status: 200,
      locale: "en",
      cookie: null,
    });
  });

  it("the reselection reads the same sources in the same order: Accept-Language uk", async () => {
    setLocaleOptions({ localeDetection: { redirectOn: "all" } });
    setMockRequestHeaders({ "sec-fetch-dest": "document", "accept-language": "uk" });
    expect(await visit("/about", { cookie: "de" })).toMatchObject({
      status: 307,
      location: "/uk/pro-nas",
      locale: "uk",
      cookie: null,
    });
  });

  it("no locale left (the default switched off too): 404 in the locale first selected", async () => {
    setLocaleOptions({ localeDetection: { redirectOn: "all" } });
    const pages = PAGES();
    const { map, tables } = generateRoutes(
      pages,
      {
        pathnames: { "/about": { de: false, en: false } },
        locales: LOCALES,
        defaultLocale: "en",
        localePrefix: "as-needed",
      },
      {},
    );
    setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    const instance = fakeInstance("en");
    setMockI18n(instance);
    setMockCookie("comvi_locale", "de");
    const before = getMockCookieWrites("comvi_locale").length;
    const result = (await middleware({
      name: undefined,
      path: "/about",
      fullPath: "/about",
      params: {},
      matched: [],
      query: {},
    })) as { aborted?: { statusCode: number } } | undefined;
    expect(result?.aborted?.statusCode).toBe(404);
    expect(instance.locale).toBe("de");
    expect(getMockCookieWrites("comvi_locale").length).toBe(before);
  });
});

describe("fix S4: the reselection skips the disabled LOCALE, not the Accept-Language source", () => {
  /** `always`, the module's table in a real router, a server document request. */
  async function always(map: PathnamesMap, url: string, acceptLanguage: string) {
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      { name: "only", path: "/only" },
      { name: "about", path: "/about" },
    ];
    const { map: effective, tables } = generateRoutes(
      pages,
      { pathnames: map, locales: LOCALES, defaultLocale: "en", localePrefix: "always" },
      {},
    );
    setPathnames(structuredClone(effective), { unprefixed: [], names: tables.names });
    mockRuntimeConfig.public.comvi.localePrefix = "always";
    const router = createRouter({ history: createMemoryHistory(), routes: records(pages) });
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    setMockI18n(fakeInstance("en"));
    setMockRequestHeaders({ "sec-fetch-dest": "document", "accept-language": acceptLanguage });
    const r = router.resolve(url);
    const result = (await middleware({
      name: r.name,
      path: r.path,
      fullPath: url,
      params: {},
      matched: r.matched,
      query: {},
    })) as { path?: string; aborted?: { statusCode: number } } | undefined;
    return result?.aborted ? 404 : (result?.path ?? 200);
  }

  it('"/only": { en: false }, Accept-Language en,de;q=0.5 → /de/only', async () => {
    expect(await always({ "/only": { en: false } }, "/only", "en,de;q=0.5")).toBe("/de/only");
  });

  it("{ de: false }, Accept-Language de,uk;q=0.5 → /uk/about", async () => {
    expect(await always({ "/about": { de: false } }, "/about", "de,uk;q=0.5")).toBe("/uk/about");
  });
});

describe("fix S5: the reselection writes no cookie, the redirect it makes followed in the same request or navigation", () => {
  /** `always`, `{ de: false }`, cookie de: `/about` then the redirect's own run, as Nuxt follows it. */
  async function follow(server: boolean) {
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      { name: "about", path: "/about" },
    ];
    const { map, tables } = generateRoutes(
      pages,
      {
        pathnames: { "/about": { de: false } },
        locales: LOCALES,
        defaultLocale: "en",
        localePrefix: "always",
      },
      {},
    );
    setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
    mockRuntimeConfig.public.comvi.localePrefix = "always";
    const router = createRouter({ history: createMemoryHistory(), routes: records(pages) });
    setRouterOverride(router);
    vi.stubGlobal("__COMVI_TEST_SERVER__", server);
    setMockI18n(fakeInstance("de"));
    setMockCookie("comvi_locale", "de");
    const before = getMockCookieWrites("comvi_locale").length;
    // One request (server) or one navigation (client): the same event context and Nuxt app.
    (useNuxtApp() as { ssrContext?: unknown }).ssrContext = { event: { context: {} } };
    const run = async (url: string) => {
      const r = router.resolve(url);
      return (await middleware({
        name: r.name,
        path: r.path,
        fullPath: url,
        params: {},
        matched: r.matched,
        query: {},
      })) as { path?: string } | undefined;
    };
    const first = await run("/about");
    expect(first?.path).toBe("/en/about");
    const second = await run(first!.path!);
    expect(second).toBeUndefined();
    // In the browser the write waits for the navigation to commit: what it would write.
    const pending = (useNuxtApp() as { _comviCookie?: { value: string } })._comviCookie;
    return [
      ...getMockCookieWrites("comvi_locale").slice(before),
      ...(pending ? [pending.value] : []),
    ];
  }

  it.each([true, false])("server %s: the cookie stays de", async (server) => {
    expect(await follow(server)).toEqual([]);
  });
});

describe("fix N5: Nuxt's error render of a 404 records no second cookie", () => {
  it("the error app's run (ssrContext.error) writes nothing; the page's own run wrote it once", async () => {
    app();
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    setMockI18n(fakeInstance("de"));
    // The HTML error page is rendered by a second Nuxt app on an internal request: a fresh
    // event context, `ssrContext.error` set.
    (useNuxtApp() as { ssrContext?: unknown }).ssrContext = { error: true, event: { context: {} } };
    const before = getMockCookieWrites("comvi_locale").length;
    await middleware({
      name: undefined,
      path: "/de/zzz",
      fullPath: "/de/zzz",
      params: {},
      matched: [],
      query: {},
    });
    expect(getMockCookieWrites("comvi_locale").slice(before)).toEqual([]);
  });
});

/**
 * Owner decision 02.12.2026 (`.omc/handoffs/review-R/FIX-reselection-cookie.md`): a page that
 * does not exist in the visitor's language does not change their language cookie. `/about` is
 * `false` in German here.
 */
describe("owner 02.12: a page missing in the cookie's locale keeps the cookie", () => {
  it("case 1, always: /about with cookie de is 307 /en/about without a cookie; the follow-up writes none", async () => {
    MODE = "always";
    expect(await visit("/about", { cookie: "de" })).toMatchObject({
      status: 307,
      location: "/en/about",
      cookie: null,
    });
    resetMocks();
    MODE = "always";
    mockRuntimeConfig.public.comvi.locales = LOCALES;
    setMockRequestHeaders({ "sec-fetch-dest": "document" });
    expect(await visit("/en/about", { cookie: "de" })).toMatchObject({
      status: 200,
      locale: "en",
      cookie: null,
    });
  });

  it("case 3, redirectOn all to another locale: the follow-up at /uk/pro-nas writes nothing", async () => {
    setLocaleOptions({ localeDetection: { redirectOn: "all" } });
    setMockRequestHeaders({ "sec-fetch-dest": "document", "accept-language": "uk" });
    expect(await visit("/about", { cookie: "de" })).toMatchObject({
      status: 307,
      location: "/uk/pro-nas",
      cookie: null,
    });
    resetMocks();
    mockRuntimeConfig.public.comvi.locales = LOCALES;
    setLocaleOptions({ localeDetection: { redirectOn: "all" } });
    setMockRequestHeaders({ "sec-fetch-dest": "document" });
    expect(await visit("/uk/pro-nas", { cookie: "de" })).toMatchObject({
      status: 200,
      locale: "uk",
      cookie: null,
    });
  });

  it("case 4, a direct visit from an external link: no write", async () => {
    expect(await visit("/uk/pro-nas", { cookie: "de" })).toMatchObject({
      status: 200,
      locale: "uk",
      cookie: null,
    });
  });

  it("case 6, a page that HAS a URL in the cookie's locale: written as before", async () => {
    expect(await visit("/uk", { cookie: "de" })).toMatchObject({ status: 200, cookie: "uk" });
  });

  it("case 7, no cookie at all: written", async () => {
    expect(await visit("/uk/pro-nas")).toMatchObject({ status: 200, cookie: "uk" });
  });

  it("case 10, a client navigation to such a page writes nothing either", async () => {
    expect(await visit("/uk/pro-nas", { server: false, start: "de", cookie: "de" })).toMatchObject({
      locale: "uk",
      cookie: null,
    });
  });

  it("case 11, redirectStatusCode: the reselection redirect stays 307", async () => {
    mockRuntimeConfig.public.comvi.redirectStatusCode = 308;
    MODE = "always";
    expect(await visit("/about", { cookie: "de" })).toMatchObject({
      status: 307,
      location: "/en/about",
      cookie: null,
    });
  });
});

describe("owner 02.12, case 9: never", () => {
  it("the rule is the core's one function in every mode: under never the module refuses such a map (below), so no never-only branch exists", async () => {
    const pages = PAGES();
    const { map, tables } = generateRoutes(
      pages,
      { pathnames: MAP, locales: LOCALES, defaultLocale: "en", localePrefix: "never" },
      {},
    );
    setPathnames(structuredClone(map), { unprefixed: LOCALES, names: tables.names });
    const { keepsCookie } = await import("./mocks/comvi-pathnames");
    const page = { key: "/about", captures: [] } as never;
    const config = { locales: LOCALES, defaultLocale: "en" };
    expect(keepsCookie("uk", "de", page, { ...config, localePrefix: "as-needed" } as never)).toBe(
      true,
    );
    expect(keepsCookie("uk", "de", page, { ...config, localePrefix: "never" } as never)).toBe(true);
  });
});

/**
 * Orchestrator decision 02.12 (round 2): a client navigation between two locales of the SAME page
 * is a language switch, whoever made the link: the cookie is written to the target locale, before
 * the rule above. A navigation from another page keeps it.
 */
describe("a switch between two locales of the same page writes the cookie", () => {
  it.each([
    ["as-needed", "/about"],
    ["always", "/en/about"],
    [PREFIX_AND_DEFAULT, "/en/about"],
  ] as const)(
    "%s: the reported trace: cookie de, on %s, to /uk/pro-nas → uk",
    async (mode, from) => {
      MODE = mode;
      expect(
        await visit("/uk/pro-nas", { server: false, start: "en", cookie: "de", from }),
      ).toMatchObject({ locale: "uk", cookie: "uk" });
    },
  );

  it("a plain link from another page of the same locale keeps de", async () => {
    MODE = "always";
    expect(
      await visit("/en/about", { server: false, start: "en", cookie: "de", from: "/en" }),
    ).toMatchObject({ locale: "en", cookie: null });
  });

  it("another page in another locale (/de → /en/about) keeps de", async () => {
    MODE = "always";
    expect(
      await visit("/en/about", { server: false, start: "de", cookie: "de", from: "/de" }),
    ).toMatchObject({ locale: "en", cookie: null });
  });

  it("named limit: a hard document load of the switch URL (no `from`) keeps de", async () => {
    MODE = "always";
    expect(await visit("/uk/pro-nas", { cookie: "de" })).toMatchObject({
      status: 200,
      locale: "uk",
      cookie: null,
    });
  });
});

/**
 * Parity question for the merge (orchestrator, 02.12 round 2): under `never` the MODULE refuses a
 * page `false` in one locale at setup (the core's grammar, `unprefixed` = every locale), so a
 * visitor never meets one; the route table builder alone does not check it (the module does it
 * first). Pinned at the module and on the never stand (a build that must fail).
 */
describe("case 9: never with a page false in one locale", () => {
  it("the module stops the build, naming the key and the locale", async () => {
    const { checkPathnames } = await import("../src/routes");
    let error: (Error & { code?: string }) | undefined;
    try {
      checkPathnames(MAP, LOCALES, "@comvi/nuxt", { emptyRest: true, unprefixed: LOCALES });
    } catch (e) {
      error = e as Error & { code?: string };
    }
    // The core's code and sentence, as Next's middleware gives them (its place without `comvi.`).
    expect(error?.code).toBe("unprefixed_false");
    expect(error?.message).toBe(
      '[@comvi/nuxt] `comvi.pathnames["/about"]["de"]` cannot be `false` where locales share one unprefixed route table (`localePrefix: "never"`): one URL serves every locale there.',
    );
  });
});

/**
 * An unreadable cookie value is no cookie. Nuxt's `useCookie` and h3's `getCookie` hand the raw
 * text back when it is not a readable percent-encoding (`%`, `%E0%A4%A`): it names no locale, and
 * the middleware answers exactly as without a cookie, on the server and in the browser.
 */
describe("an unreadable cookie is no cookie", () => {
  it.each([
    ["%", true],
    ["%E0%A4%A", true],
    ["%", false],
    ["%E0%A4%A", false],
  ] as const)("comvi_locale=%s (server %s): the answer without a cookie", async (raw, server) => {
    MODE = "always";
    setMockRequestHeaders({ "sec-fetch-dest": "document", "accept-language": "uk" });
    const without = await visit("/about", { server });
    resetMocks();
    mockRuntimeConfig.public.comvi.locales = LOCALES;
    mockRuntimeConfig.public.comvi.localeObjects = {};
    setMockRequestHeaders({ "sec-fetch-dest": "document", "accept-language": "uk" });
    const withRaw = await visit("/about", { server, cookie: raw });
    // The cookie writes too: the answer without a cookie, compared as observed.
    expect(withRaw).toEqual(without);
    expect(withRaw.status).toBe(307);
  });
});

/**
 * The same page with translated parameter values (`useLocaleParams` on the page being left): the
 * destination is what that page's own switch gives for the locale, so `/blog/hello` →
 * `/uk/blog/pryvit` is a switch and writes; another post is not.
 */
describe("a switch between two locales of a page with translated values writes the cookie", () => {
  const given = (value: Record<string, Record<string, string>>) => {
    (useNuxtApp() as { _comviLocaleParams?: unknown })._comviLocaleParams = shallowRef({
      path: "/blog/hello",
      value,
      live: false,
      page: true,
    });
  };
  it("the same slug: /blog/hello → /uk/blog/hello writes uk", async () => {
    expect(
      await visit("/uk/blog/hello", {
        server: false,
        start: "en",
        cookie: "de",
        from: "/blog/hello",
      }),
    ).toMatchObject({ locale: "uk", cookie: "uk" });
  });
  it("values uk: pryvit: /blog/hello → /uk/blog/pryvit writes uk", async () => {
    given({ uk: { slug: "pryvit" } });
    expect(
      await visit("/uk/blog/pryvit", {
        server: false,
        start: "en",
        cookie: "de",
        from: "/blog/hello",
      }),
    ).toMatchObject({ locale: "uk", cookie: "uk" });
  });
  it("values uk: '' (no uk switch URL): /blog/hello → /uk/blog/hello keeps de", async () => {
    given({ uk: { slug: "" } });
    expect(
      await visit("/uk/blog/hello", {
        server: false,
        start: "en",
        cookie: "de",
        from: "/blog/hello",
      }),
    ).toMatchObject({ locale: "uk", cookie: null });
  });
  it("another post in uk keeps de", async () => {
    given({ uk: { slug: "pryvit" } });
    expect(
      await visit("/uk/blog/inshe", {
        server: false,
        start: "en",
        cookie: "de",
        from: "/blog/hello",
      }),
    ).toMatchObject({ locale: "uk", cookie: null });
  });
});

describe("a navigation to a page that is switched off, superseded while its 404's locale loads", () => {
  it("shows no error page: its run ends as a navigation the router cancelled", async () => {
    const router = app();
    vi.stubGlobal("__COMVI_TEST_SERVER__", false);
    const instance = deferredInstance("en");
    setMockI18n(instance);
    const route = (url: string) => {
      const r = router.resolve(url);
      return {
        name: r.name,
        path: r.path,
        fullPath: url,
        params: {},
        matched: r.matched,
        query: {},
      };
    };
    // `/de/admin`: the page is outside i18n, so a prefixed URL is the 404, rendered in `de`.
    const first = route("/de/admin");
    start(first);
    const run = middleware(first) as Promise<{ type?: number; aborted?: unknown } | undefined>;
    await Promise.resolve();
    expect(instance.targets).toEqual(["de"]);
    // A newer navigation begins while `de` loads.
    start(route("/about"));
    instance.resolve(0);

    expect(await run).toMatchObject({ type: 8 });
  });
});
