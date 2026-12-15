// @vitest-environment node
/**
 * The catalog scope (runtime/utils/catalog-scope) with Node's real AsyncLocalStorage, as the
 * module's Nitro plugin installs it, and without one; and the catalog middleware
 * (runtime/server/middleware/catalog) in a real h3 app.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, createRouter, eventHandler, toWebHandler } from "h3";
import type { Loader } from "@comvi/core";
import {
  inCatalogScope,
  installCatalogScope,
  withCatalogScope,
} from "../src/runtime/utils/catalog-scope";

/** The server's loader for `loader` (the options' other fields are tested in plugin.test.ts). */
const scoped = (loader: Loader) => withCatalogScope({ loader }).loader;
import catalogMiddleware from "../src/runtime/server/middleware/catalog";
import comviRequestEnd from "../src/runtime/server/plugins/comvi";
import { useTranslation } from "../src/runtime/server/utils/useTranslation";
import { mockRuntimeConfig, resetMocks } from "./mocks/nuxt-app";
import { setComviOptions } from "./mocks/comvi-options";

const KEY = Symbol.for("@comvi/nuxt/catalog-scope");
const installed = () => (globalThis as Record<symbol, unknown>)[KEY];
const tick = () => new Promise((r) => setTimeout(r, 1));

afterEach(() => void delete (globalThis as Record<symbol, unknown>)[KEY]);

describe("installing the store", () => {
  it("the Nitro plugin installs Node's AsyncLocalStorage once per process", () => {
    const hooks = { hook: vi.fn() };
    comviRequestEnd({ hooks } as never);
    const first = installed();
    comviRequestEnd({ hooks } as never);

    expect(first).toBeInstanceOf(AsyncLocalStorage);
    expect(installed()).toBe(first);
  });

  it("unenv's stand-in (it loses the store at the first await) is not installed", () => {
    class UnenvStub {
      __unenv__ = true;
      run<R>(_store: true, fn: () => R) {
        return fn();
      }
      getStore() {
        return undefined;
      }
    }
    installCatalogScope(new UnenvStub());

    expect(installed()).toBeUndefined();
  });
});

describe("the loader in the scope", () => {
  it("no store: the loader is called as it is, and nothing is in the scope", async () => {
    const seen: (boolean | undefined)[] = [];
    const loader = vi.fn<Loader>(async () => (seen.push(inCatalogScope()), { a: "A" }));
    const signal = new AbortController().signal;

    await expect(scoped(loader)("en", "default", signal)).resolves.toEqual({ a: "A" });

    expect(loader).toHaveBeenCalledWith("en", "default", signal);
    expect(seen).toEqual([undefined]);
  });

  describe("with Node's AsyncLocalStorage", () => {
    beforeEach(() => installCatalogScope(new AsyncLocalStorage<true>()));

    it("the scope holds across awaits and timers inside the loader, and ends with it", async () => {
      const seen: (boolean | undefined)[] = [];
      const loader: Loader = async () => {
        seen.push(inCatalogScope());
        await tick();
        seen.push(inCatalogScope());
        return {};
      };

      await scoped(loader)("en", "default", new AbortController().signal);

      expect(seen).toEqual([true, true]);
      expect(inCatalogScope()).toBe(false);
    });

    it("a second loader call inside the scope is refused before the app's loader runs", async () => {
      const inner = vi.fn<Loader>(async () => ({}));
      const outer: Loader = async () => {
        await tick();
        await expect(scoped(inner)("uk", "admin", new AbortController().signal)).rejects.toThrow(
          "[@comvi/nuxt] a catalog request called the loader",
        );
        return {};
      };

      await scoped(outer)("en", "default", new AbortController().signal);

      expect(inner).not.toHaveBeenCalled();
    });

    it("the result, a rejection and a synchronous throw pass through", async () => {
      await expect(
        scoped(async () => ({ a: "A" }))("en", "x", new AbortController().signal),
      ).resolves.toEqual({ a: "A" });
      await expect(
        scoped(async () => Promise.reject(new Error("down")))(
          "en",
          "x",
          new AbortController().signal,
        ),
      ).rejects.toThrow("down");
      expect(() =>
        scoped(() => {
          throw new Error("sync");
        })("en", "x", new AbortController().signal),
      ).toThrow("sync");
    });
  });
});

/**
 * A real h3 app (the catalog middleware, then a router with the mock's routes and a renderer),
 * called in-process as Nitro's local fetch calls it: in the caller's asynchronous context.
 */
function serve() {
  const rendered: string[] = [];
  const app = createApp();
  app.use(catalogMiddleware);
  const router = createRouter()
    .get(
      "/api/i18n/:locale/:ns",
      eventHandler(() => ({ hello: "Hello" })),
    )
    .post(
      "/api/upload",
      eventHandler(() => "uploaded"),
    )
    .use(
      "/files/**",
      eventHandler(() => "file"),
    )
    .use(
      "/**",
      eventHandler((event) => {
        rendered.push(event.path);
        return "<html>page</html>";
      }),
    );
  app.use(router);
  const handler = toWebHandler(app);
  const fetch = (path: string, init?: RequestInit) =>
    handler(new Request(`http://localhost${path}`, init));
  return { fetch, rendered };
}

describe("the catalog middleware", () => {
  let als: AsyncLocalStorage<true>;
  beforeEach(() => {
    als = new AsyncLocalStorage<true>();
    installCatalogScope(als);
  });

  it("outside the scope every request passes, the header included", async () => {
    const s = serve();
    const res = await s.fetch("/missing", { headers: { "x-comvi-catalog": "1" } });

    expect(res.status).toBe(200);
    expect(s.rendered).toEqual(["/missing"]);
  });

  it("in the scope a URL no server route answers gets a 404, uncached, with no render", async () => {
    const s = serve();
    const res = await als.run(true, () =>
      s.fetch("/about?x=1", { headers: { accept: "text/html" } }),
    );
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({ statusCode: 404, statusMessage: "No catalog route" });
    expect(s.rendered).toEqual([]);
  });

  it("in the scope a server route passes, by path and method as the router matches it", async () => {
    const s = serve();
    const [catalog, file, wrongMethod, upload] = await als.run(true, () =>
      Promise.all([
        s.fetch("/api/i18n/en/default?v=2"),
        s.fetch("/files/a/b.json"),
        s.fetch("/api/upload"),
        s.fetch("/api/upload", { method: "POST" }),
      ]),
    );
    const texts = await Promise.all([catalog.json(), file.text(), upload.text()]);

    expect([catalog.status, file.status, wrongMethod.status, upload.status]).toEqual([
      200, 200, 404, 200,
    ]);
    expect(texts).toEqual([{ hello: "Hello" }, "file", "uploaded"]);
    expect(s.rendered).toEqual([]);
  });
});

describe("useTranslation inside the scope (a catalog route that translates)", () => {
  beforeEach(() => {
    resetMocks();
    Object.assign(mockRuntimeConfig.public.comvi, {
      locales: ["en"],
      localeObjects: {},
      defaultLocale: "en",
      localePrefix: "as-needed",
      localeCookie: { name: "comvi_locale", maxAge: 60, secure: true, sameSite: "lax" },
      localeDetection: { order: ["cookie"] },
    });
    installCatalogScope(new AsyncLocalStorage<true>());
  });

  it("its load fails without calling the app's loader again; outside the scope it loads", async () => {
    const loader = vi.fn<Loader>(async () => ({ hello: "Hello" }));
    setComviOptions({}, () => ({ loader }));
    const event = () =>
      ({ context: {}, path: "/", headers: new Headers(), node: { req: { headers: {} } } }) as never;

    const inside = scoped(async () => {
      await expect(useTranslation(event())).rejects.toThrow(/failed to load/);
      return {};
    });
    await inside("en", "default", new AbortController().signal);
    expect(loader).not.toHaveBeenCalled();

    const { t } = await useTranslation(event());
    expect(t("hello")).toBe("Hello");
    expect(loader).toHaveBeenCalledTimes(1);
  });
});
