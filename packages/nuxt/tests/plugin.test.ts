import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AsyncLocalStorage } from "node:async_hooks";
import { createApp, nextTick } from "vue";
import type { Loader } from "@comvi/core";
import type { VueI18n } from "@comvi/vue";
import * as nuxtAppMocks from "./mocks/nuxt-app";
import {
  getMockCookieWrites,
  resetMocks,
  setMockCookie,
  setMockRequestHeaders,
} from "./mocks/nuxt-app";
import { setComviOptions } from "./mocks/comvi-options";

vi.unmock("../src/runtime/utils/locale");

const CATALOGS: Record<string, Record<string, string>> = {
  "en:default": { hello: "Hello" },
  "uk:default": { hello: "Привіт" },
  "en:admin": { title: "Admin" },
};

beforeEach(() => {
  resetMocks();
  nuxtAppMocks.mockRuntimeConfig.public.comvi.locales = ["en", "uk"];
  vi.spyOn(nuxtAppMocks, "useHead").mockImplementation((input: unknown) => input as never);
});

/** Runs the plugin on a mock Nuxt app; the instance, the hooks it registered and the app. */
async function run({
  payload = {},
  event,
  url,
  loader,
  data = {},
  error,
}: {
  payload?: Record<string, unknown>;
  event?: object;
  url?: string;
  loader?: Loader;
  data?: Record<string, unknown>;
  error?: boolean;
} = {}) {
  const calls: string[] = [];
  const counted: Loader = async (locale, ns, signal) => {
    calls.push(`${locale}:${ns}`);
    if (loader) return loader(locale, ns, signal);
    const catalog = CATALOGS[`${locale}:${ns}`];
    if (!catalog) throw new Error(`${locale}:${ns}`);
    return catalog;
  };
  const factory = vi.fn(() => ({ loader: counted }));
  setComviOptions({ fallbackLocale: "en", ...data }, factory);
  const hooks: Record<string, () => void> = {};
  const vueApp = createApp({ render: () => null });
  const nuxtApp = Object.assign(nuxtAppMocks.useNuxtApp(), {
    vueApp,
    payload,
    ssrContext: event ? { event, url, error } : undefined,
    hook: (name: string, fn: () => void) => void (hooks[name] = fn),
  });
  const plugin = (await import("../src/runtime/plugin")).default;
  const { provide } = (await plugin.setup(nuxtApp as never)) as { provide: { i18n: VueI18n } };
  return { i18n: provide.i18n, hooks, nuxtApp, calls, factory };
}

describe("the plugin on the server", () => {
  beforeEach(() => vi.stubGlobal("__COMVI_TEST_SERVER__", true));

  it("resolves the request's locale BEFORE the instance exists and creates it in it; writes no cookie (the middleware does, after resolving the page)", async () => {
    const event = { context: {} };
    setMockRequestHeaders({ "accept-language": "uk" });
    const { i18n, calls, factory } = await run({ event, url: "/uk/admin?x=1" });

    expect(i18n.locale).toBe("uk");
    expect(factory).toHaveBeenCalledWith(event);
    // Started in its locale: no load of the default locale's own catalog first.
    expect(calls).toEqual(["uk:default", "en:default"]);
    expect(getMockCookieWrites("comvi_locale")).toEqual([]);
  });

  it("a fetch of the page without a navigation (Sec-Fetch-Dest: empty) renders uk and records nothing", async () => {
    setMockRequestHeaders({ "sec-fetch-dest": "empty" });
    const { i18n } = await run({ event: { context: {} }, url: "/uk/admin" });

    expect(i18n.locale).toBe("uk");
    expect(getMockCookieWrites("comvi_locale")).toEqual([]);
  });

  it("strips the app's baseURL by segment: /app/uk is uk, /appuk is not under /app", async () => {
    nuxtAppMocks.mockRuntimeConfig.app.baseURL = "/app/";
    expect((await run({ event: { context: {} }, url: "/app/uk/admin" })).i18n.locale).toBe("uk");
    resetMocks();
    nuxtAppMocks.mockRuntimeConfig.public.comvi.locales = ["en", "uk"];
    nuxtAppMocks.mockRuntimeConfig.app.baseURL = "/app/";
    expect((await run({ event: { context: {} }, url: "/appuk" })).i18n.locale).toBe("en");
  });

  describe("the catalog scope (a real AsyncLocalStorage, as the Nitro plugin installs it)", () => {
    const KEY = Symbol.for("@comvi/nuxt/catalog-scope");
    let als: AsyncLocalStorage<true>;
    beforeEach(() => {
      als = new AsyncLocalStorage<true>();
      (globalThis as Record<symbol, unknown>)[KEY] = als;
    });
    afterEach(() => void delete (globalThis as Record<symbol, unknown>)[KEY]);

    it("a render inside a loader call (its catalog request reached a page) answers 404 before any instance or load", async () => {
      const event = { context: {}, headers: new Headers() };
      const loader = vi.fn<Loader>(async () => ({}));

      const rendered = als.run(true, () => run({ event, url: "/api/i18n/en/default", loader }));

      await expect(rendered).rejects.toMatchObject({ statusCode: 404 });
      expect(loader).not.toHaveBeenCalled();
      expect(event.context).toEqual({});
    });

    it("the server's loader runs inside the scope, its startup load included; the render itself does not", async () => {
      const seen: (boolean | undefined)[] = [];
      const { inCatalogScope } = await import("../src/runtime/utils/catalog-scope");
      const loader: Loader = async (locale, ns) => {
        await Promise.resolve();
        seen.push(inCatalogScope());
        return CATALOGS[`${locale}:${ns}`]!;
      };
      const { calls, i18n } = await run({ event: { context: {} }, url: "/", loader });

      expect(calls).toEqual(["en:default"]);
      expect(seen).toEqual([true]);
      expect(inCatalogScope()).toBe(false);
      await i18n.load("admin");
      expect(seen).toEqual([true, true]);
    });

    it("a loader call made inside the scope is refused before the app's loader runs (load_failed)", async () => {
      const onError = vi.fn();
      const loader = vi.fn<Loader>(async () => ({}));
      const { i18n } = await run({ event: { context: {} }, url: "/", loader, data: { onError } });
      loader.mockClear();

      const failed = await als.run(true, () => i18n.load("admin"));

      expect(loader).not.toHaveBeenCalled();
      expect(failed).toBeInstanceOf(Error);
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({ code: "load_failed", ns: "admin" }),
      );
    });

    it("the header is inert: a request outside the scope carrying it renders, an error render and a server sub-request included", async () => {
      const errorRender = {
        context: {},
        headers: new Headers({ "x-comvi-catalog": "1", "x-nuxt-error": "true" }),
      };
      expect((await run({ event: errorRender, url: "/__nuxt_error", error: true })).calls).toEqual([
        "en:default",
      ]);
      const subRequest = {
        context: {},
        headers: new Headers({ "x-comvi-catalog": "1" }),
        node: { req: { __unenv__: { __comvi: new Set() } } },
      };
      expect((await run({ event: subRequest, url: "/about" })).calls).toEqual(["en:default"]);
    });
  });

  it("no store (a runtime without AsyncLocalStorage), the 0.8.0 header contract: a server instance's sub-request carrying the header answers 404 and starts no load", async () => {
    // An in-process sub-request of a server instance's loader: Nitro hands it the
    // caller's `event.context`, which holds that instance.
    const caller = { __comvi: new Set() };
    const event = {
      context: {},
      headers: new Headers({ "x-comvi-catalog": "1" }),
      node: { req: { __unenv__: caller } },
    };
    await expect(run({ event, url: "/api/i18n/en/default" })).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(event.context).toEqual({});
  });

  it("no store, the 0.8.0 header contract: Nuxt's error render of a catalog request (headers forwarded, no caller context) → 404, no load", async () => {
    const event = {
      context: {},
      headers: new Headers({ "x-comvi-catalog": "1", "x-nuxt-error": "true" }),
      node: { req: { __unenv__: undefined } },
    };

    await expect(run({ event, url: "/__nuxt_error", error: true })).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("an outside request carrying the catalog header → renders the page normally", async () => {
    const event = { context: {}, headers: new Headers({ "x-comvi-catalog": "1" }) };

    const { calls, i18n } = await run({ event, url: "/" });

    expect(calls).toEqual(["en:default"]);
    expect(i18n.locale).toBe("en");
  });

  it("an in-process request from a context with no server instance, carrying the header → renders the page normally", async () => {
    const event = {
      context: {},
      headers: new Headers({ "x-comvi-catalog": "1" }),
      node: { req: { __unenv__: { _platform: {} } } },
    };

    const { calls } = await run({ event, url: "/" });

    expect(calls).toEqual(["en:default"]);
  });

  it("an ordinary page render (no catalog header) is unchanged", async () => {
    const event = { context: {}, headers: new Headers({ accept: "text/html" }) };
    const { calls } = await run({ event, url: "/" });
    expect(calls).toEqual(["en:default"]);
  });

  it("a repeated query parameter resolves to its FIRST value, as the route middleware reads it", async () => {
    nuxtAppMocks.setLocaleOptions({ localeDetection: { queryParam: "lang" } });
    const { i18n } = await run({ event: { context: {} }, url: "/?lang=uk&lang=en" });

    expect(i18n.locale).toBe("uk");
  });

  it("keeps a stored preference on a path-implied default (as-needed)", async () => {
    setMockCookie("comvi_locale", "uk");
    const { i18n } = await run({ event: { context: {} }, url: "/admin" });

    expect(i18n.locale).toBe("en");
    // The stored value only (setMockCookie's write): nothing new to send.
    expect(getMockCookieWrites("comvi_locale")).toEqual(["uk"]);
  });

  it("registers the instance on the request and hands the snapshot over in app:rendered", async () => {
    const event = { context: {} as Record<string, Set<unknown>> };
    const { i18n, hooks, nuxtApp } = await run({ event, url: "/" });

    expect([...event.context.__comvi!]).toEqual([i18n]);
    expect(nuxtApp.payload.comvi).toBeUndefined();
    await i18n.load("admin");
    hooks["app:rendered"]!();
    expect(nuxtApp.payload.comvi).toMatchObject({
      locale: "en",
      timeZone: "UTC",
      catalogs: { default: { en: CATALOGS["en:default"] }, admin: { en: CATALOGS["en:admin"] } },
    });
  });
});

describe("reports name the package the app installed", () => {
  beforeEach(() => vi.stubGlobal("__COMVI_TEST_SERVER__", true));

  it("a failed load prints [@comvi/nuxt], not the Vue binding's name", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await run({
      event: { context: {} },
      url: "/uk",
      loader: () => Promise.reject(new Error("down")),
    });
    const lines = error.mock.calls.map((c) => String(c[0]));
    error.mockRestore();
    expect(lines.some((l) => l.startsWith("[@comvi/nuxt] load_failed"))).toBe(true);
    expect(lines.filter((l) => l.startsWith("[@comvi/vue]"))).toEqual([]);
  });
});

describe("the snapshot and the inline comvi.messages", () => {
  beforeEach(() => vi.stubGlobal("__COMVI_TEST_SERVER__", true));

  it("leaves out the slots of the inline catalogs: the browser has them from its bundle", async () => {
    const event = { context: {} };
    const { i18n, hooks, nuxtApp } = await run({
      event,
      url: "/",
      data: { messages: { uk: { hello: "Привіт (inline)" } } },
    });
    expect(i18n.ns("default")("hello", { locale: "uk" } as never)).toBe("Привіт (inline)");
    hooks["app:rendered"]!();
    expect(
      Object.keys((nuxtApp.payload.comvi as { catalogs: { default: object } }).catalogs.default),
    ).toEqual(["en"]);
  });

  it("keeps an inline slot a server add() changed: the bundle has the catalog without the patch", async () => {
    const { i18n, hooks, nuxtApp } = await run({
      event: { context: {} },
      url: "/",
      data: { messages: { uk: { hello: "Привіт (inline)" } } },
    });
    i18n.add("uk", { extra: "Додано на сервері" });
    hooks["app:rendered"]!();
    const slots = (nuxtApp.payload.comvi as { catalogs: { default: Record<string, object> } })
      .catalogs.default;
    expect(slots.uk).toEqual({ hello: "Привіт (inline)", extra: "Додано на сервері" });
  });
});

describe("the plugin in the browser", () => {
  it("starts from the snapshot: its locale and catalogs, a null slot included, and asks the loader for nothing", async () => {
    const { i18n, calls, factory } = await run({
      payload: {
        comvi: {
          locale: "uk",
          timeZone: "UTC",
          serverNow: 0,
          catalogs: {
            default: { uk: CATALOGS["uk:default"], en: CATALOGS["en:default"] },
            admin: { uk: null, en: CATALOGS["en:admin"] },
          },
        },
      },
    });

    expect(factory).toHaveBeenCalledWith(undefined);
    expect(i18n.locale).toBe("uk");
    expect(i18n.t("hello")).toBe("Привіт");
    expect(i18n.ns("admin")("title")).toBe("Admin");
    expect(calls).toEqual([]);
    // The server's null is a failed pair: an explicit retry asks again.
    await i18n.load("admin");
    expect(calls).toEqual(["uk:admin"]);
  });

  it("with no snapshot (no server render) resolves the locale from the location and the cookie", async () => {
    history.replaceState(null, "", "/uk/admin");
    const { i18n } = await run();
    expect(i18n.locale).toBe("uk");
    history.replaceState(null, "", "/");
  });

  it("records a locale change outside a navigation in the cookie; a navigation's own change is the middleware's", async () => {
    // Under `never`: with prefixes the app's `setLocale()` is a navigation (`direct-set-locale.test.ts`).
    nuxtAppMocks.mockRuntimeConfig.public.comvi.localePrefix = "never";
    const { i18n, nuxtApp } = await run({
      payload: {
        comvi: {
          locale: "en",
          timeZone: "UTC",
          serverNow: 0,
          catalogs: { default: { en: CATALOGS["en:default"] } },
        },
      },
    });
    await i18n.setLocale("uk");
    await nextTick();
    expect(getMockCookieWrites("comvi_locale")).toEqual(["uk"]);

    (nuxtApp as unknown as { _comviNavigating: number })._comviNavigating = 1;
    await i18n.setLocale("en");
    expect(getMockCookieWrites("comvi_locale")).toEqual(["uk"]);
  });
});

describe("comvi.namespaces is the COMPLETE startup set (no implied `default`)", () => {
  beforeEach(() => vi.stubGlobal("__COMVI_TEST_SERVER__", true));

  /** The loads a server render starts before anything else asks: the startup set. */
  const startup = async (namespaces?: readonly string[]) => {
    const { i18n, calls } = await run({
      event: { context: {} },
      url: "/",
      data: namespaces === undefined ? {} : { namespaces },
    });
    await i18n.ready;
    return calls;
  };

  it("omitted: `default` only", async () => {
    expect(await startup()).toEqual(["en:default"]);
  });

  it("[]: nothing", async () => {
    expect(await startup([])).toEqual([]);
  });

  it('["admin"]: admin, and NOT default (an app that wants both lists both)', async () => {
    expect(await startup(["admin"])).toEqual(["en:admin"]);
    expect(await startup(["default", "admin"])).toEqual(["en:default", "en:admin"]);
  });
});

describe("development: trailingSlash true beside a strict router (fix N7)", () => {
  const strictRouter = (strict: boolean) =>
    ({ ...nuxtAppMocks.useRouter(), options: { strict } }) as never;
  afterEach(() => nuxtAppMocks.setRouterOverride(null));

  it.each([
    [true, true, true],
    [true, false, false],
    [false, true, false],
  ])("dev %s, strict %s: warns %s", async (dev, strict, warns) => {
    vi.stubGlobal("__COMVI_TEST_SERVER__", false);
    vi.stubGlobal("__COMVI_TEST_DEV__", dev);
    nuxtAppMocks.mockRuntimeConfig.public.comvi.trailingSlash = true;
    nuxtAppMocks.setRouterOverride(strictRouter(strict));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await run({});
    const said = warn.mock.calls.some(([m]) => String(m).includes("router.options.strict"));
    warn.mockRestore();
    expect(said).toBe(warns);
  });
});
