/**
 * The catalog store (design §2.3 item 6, R4-13) and `api()` (§3.2), against an injected
 * `fetch` that answers with real `Response` objects. Nothing is timed: the store's clock
 * is `performance.now()` (stubbed here), and "the compile cache survived" is COUNTED — the
 * compiled record of the catalog is the same object and holds the same compiled message.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, cdn, createCatalogStore, type CatalogStore } from "../../src/cdn";
import { recordFor, type Catalog } from "../../src/compile/cache";
import { state } from "../../src/internal";
import { flush, make } from "../instance/helpers";

const EN = { hi: "Hello, {name}!", items: "{count, plural, one {# item} other {# items}}" };

type Answer = { status?: number; body?: unknown; etag?: string } | "hold";

/**
 * A `fetch` double: each request takes the next queued answer (default 200 with `EN`).
 * `held` keeps the resolvers of requests answered with "hold".
 */
const fake = (...answers: Answer[]) => {
  const calls: { url: string; init: RequestInit }[] = [];
  const held: ((r: Response) => void)[] = [];
  const f = vi.fn((url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init! });
    const a = answers.shift() ?? {};
    if (a === "hold") return new Promise<Response>((y) => held.push(y));
    const { status = 200, body = EN, etag } = a;
    return Promise.resolve(
      new Response(status == 304 ? null : JSON.stringify(body), {
        status,
        headers: etag ? { etag } : {},
      }),
    );
  });
  return { f: f as unknown as typeof fetch, calls, held };
};

const sig = () => new AbortController().signal;
/** The store's clock (`performance.now()`) reads `t` from now on. */
const at = (t: number) => vi.spyOn(performance, "now").mockReturnValue(t);
const ok = (body: unknown = EN, etag?: string) =>
  new Response(JSON.stringify(body), { headers: etag ? { etag } : {} });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createCatalogStore()", () => {
  it("dedupe: concurrent loads of one URL share one fetch, and every caller gets the same object", async () => {
    const { f, calls, held } = fake("hold");
    const store = createCatalogStore();
    const load = cdn("https://cdn.example", { fetch: f, store });
    const ps = [load("en", "default", sig()), load("en", "default", sig())];
    const other = cdn("https://cdn.example", { fetch: f, store })("en", "default", sig());
    expect(calls).toHaveLength(1);
    held[0](ok());
    const [a, b, c] = await Promise.all([...ps, other]);
    expect(a).toEqual(EN);
    expect(b).toBe(a);
    expect(c).toBe(a);
    // Within ttl: answered from the store, no request.
    expect(await load("en", "default", sig())).toBe(a);
    expect(calls).toHaveLength(1);
  });

  it("abort ownership: a caller that aborts neither cancels the shared fetch nor loses it for the others", async () => {
    const { f, calls, held } = fake("hold");
    const store = createCatalogStore();
    const load = cdn("https://cdn.example", { fetch: f, store });
    const a = new AbortController();
    const first = load("en", "default", a.signal);
    const second = load("en", "default", sig());
    a.abort();
    expect(calls[0].init.signal!.aborted).toBe(false);
    held[0](ok());
    expect(await second).toEqual(EN);
    // The aborted caller's load lands too (its instance has stopped waiting on its own).
    expect(await first).toBe(await second);
  });

  it("an instance aborted mid-load leaves the shared fetch running; the next instance gets the catalog without a request", async () => {
    const { f, calls, held } = fake("hold");
    const store = createCatalogStore();
    const loader = cdn("https://cdn.example", { fetch: f, store });
    const one = make({ locale: "en", loader });
    one.i18n.destroy();
    expect(calls[0].init.signal!.aborted).toBe(false);
    held[0](ok());
    await flush();
    const two = make({ locale: "en", loader });
    await two.i18n.ready;
    expect(two.i18n.t("hi", { name: "Ann" })).toBe("Hello, Ann!");
    expect(calls).toHaveLength(1);
  });

  it("ETag 304: the revalidated catalog is the SAME object, and its compiled messages are reused (counted)", async () => {
    at(0);
    const { f, calls } = fake(
      { etag: '"v1"' },
      { status: 304 },
      { body: { hi: "Hi!" }, etag: '"v2"' },
    );
    const store = createCatalogStore({ ttl: 1000 });
    const loader = cdn("https://cdn.example", { fetch: f, store });

    const a = make({ locale: "en", loader });
    await a.i18n.ready;
    expect(a.i18n.t("items", { count: 2 })).toBe("2 items");
    const cat = state(a.i18n).c.default.en.m;
    const record = recordFor(cat);
    const compiled = record.items;
    expect(typeof compiled).toBe("function");
    const entries = Object.keys(record).length;

    // Past ttl: answered with the stored object at once, revalidated behind it.
    at(1500);
    const b = make({ locale: "en", loader });
    await b.i18n.ready;
    expect(calls).toHaveLength(2);
    expect((calls[1].init.headers as Record<string, string>)["If-None-Match"]).toBe('"v1"');
    await flush();

    // After the 304: a third instance gets the same object; nothing is compiled again.
    const c = make({ locale: "en", loader });
    await c.i18n.ready;
    expect(state(c.i18n).c.default.en.m).toBe(cat);
    expect(state(c.i18n).c.default.en.c).toBe(record);
    expect(c.i18n.t("items", { count: 3 })).toBe("3 items");
    expect(record.items).toBe(compiled);
    expect(Object.keys(record).length).toBe(entries);
    // The 304 counted as fetched now: no request inside the new ttl.
    expect(calls).toHaveLength(2);

    // A 200 replaces it.
    at(3000);
    const d = make({ locale: "en", loader });
    await d.i18n.ready;
    await flush();
    const e = make({ locale: "en", loader });
    await e.i18n.ready;
    expect(calls).toHaveLength(3);
    expect(state(e.i18n).c.default.en.m).not.toBe(cat);
    expect(e.i18n.t("hi")).toBe("Hi!");
  });

  it("ttl: no request while the catalog is younger than ttl, one revalidation when it is older", async () => {
    at(10_000);
    const { f, calls } = fake({}, {});
    const store = createCatalogStore({ ttl: 500 });
    const load = cdn("https://cdn.example", { fetch: f, store });
    const first = await load("en", "default", sig());
    at(10_499);
    expect(await load("en", "default", sig())).toBe(first);
    expect(calls).toHaveLength(1);
    at(10_500);
    // Stale-while-revalidate: the old object now, the new one once the request lands.
    expect(await load("en", "default", sig())).toBe(first);
    expect(await load("en", "default", sig())).toBe(first);
    expect(calls).toHaveLength(2);
    await flush();
    const next = await load("en", "default", sig());
    expect(next).toEqual(EN);
    expect(next).not.toBe(first);
  });

  it("reads no wall clock: Date.now() is never called (a prerender that rejects it, as Next.js Cache Components does)", async () => {
    const wall = vi.spyOn(Date, "now");
    const { f, calls } = fake({}, {});
    // ttl 0: the second load compares the catalog's age and revalidates.
    const load = cdn("https://cdn.example", { fetch: f, store: createCatalogStore({ ttl: 0 }) });
    const first = await load("en", "default", sig());
    expect(await load("en", "default", sig())).toBe(first);
    await flush();
    expect(calls).toHaveLength(2);
    expect(wall).not.toHaveBeenCalled();
  });

  it("the default ttl is 60 s", async () => {
    at(0);
    const { f, calls } = fake({}, {});
    const load = cdn("https://cdn.example", { fetch: f, store: createCatalogStore() });
    await load("en", "default", sig());
    at(59_999);
    await load("en", "default", sig());
    expect(calls).toHaveLength(1);
    at(60_000);
    await load("en", "default", sig());
    expect(calls).toHaveLength(2);
  });

  it("stale-on-error: a failed revalidation keeps the last good catalog; a failure with nothing stored rejects and is not remembered", async () => {
    at(0);
    const { f, calls } = fake({ status: 500 }, {}, { status: 503 });
    const store = createCatalogStore({ ttl: 100 });
    const load = cdn("https://cdn.example", { fetch: f, store });
    await expect(load("en", "default", sig())).rejects.toThrow("HTTP 500");
    const good = await load("en", "default", sig());
    expect(calls).toHaveLength(2);
    at(200);
    expect(await load("en", "default", sig())).toBe(good);
    await flush();
    expect(calls).toHaveLength(3);
    expect(await load("en", "default", sig())).toBe(good);
    expect(calls).toHaveLength(3);
  });

  it("a failed first load leaves no entry behind (the store does not grow with failed URLs)", async () => {
    const del = vi.spyOn(Map.prototype, "delete");
    const { f } = fake({ status: 404 }, { status: 404 });
    const load = cdn("https://cdn.example", { fetch: f, store: createCatalogStore() });
    await expect(load("xx", "default", sig())).rejects.toThrow("HTTP 404");
    await expect(load("yy", "default", sig())).rejects.toThrow("HTTP 404");
    expect(del.mock.calls.map((c) => c[0])).toEqual([
      "https://cdn.example/xx.json",
      "https://cdn.example/yy.json",
    ]);
    del.mockRestore();
  });

  it("a signal that is already aborted makes no request, with a store too", async () => {
    const { f, calls } = fake();
    const a = new AbortController();
    a.abort();
    const load = cdn("https://cdn.example", { fetch: f, store: createCatalogStore() });
    await expect(load("en", "default", a.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(calls).toHaveLength(0);
  });

  it("timeout: a fetch that never answers rejects with the timeout, the fallback answers it", async () => {
    vi.useFakeTimers();
    const { f } = fake("hold", "hold");
    const store = createCatalogStore();
    const p = cdn("https://cdn.example", { fetch: f, store, timeout: 50 })("en", "default", sig());
    const check = expect(p).rejects.toThrow(
      "[@comvi/core/cdn] timeout 50 ms: https://cdn.example/en.json",
    );
    await vi.advanceTimersByTimeAsync(50);
    await check;
    const fb = cdn("https://cdn.example", {
      fetch: f,
      store,
      timeout: 50,
      fallback: { de: () => ({ a: "fallback" }) },
    })("de", "default", sig());
    await vi.advanceTimersByTimeAsync(50);
    await expect(fb).resolves.toEqual({ a: "fallback" });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("fetch injection (R4-13d)", () => {
  it("cdn({ fetch }) calls the injected fetch, never the global one — with and without a store", async () => {
    const global = vi.fn();
    vi.stubGlobal("fetch", global);
    const { f, calls } = fake({}, {});
    await cdn("https://cdn.example/", { fetch: f })("en", "shop", sig());
    await cdn("https://cdn.example", { fetch: f, store: createCatalogStore() })(
      "de",
      "default",
      sig(),
    );
    expect(calls.map((c) => c.url)).toEqual([
      "https://cdn.example/shop/en.json",
      "https://cdn.example/de.json",
    ]);
    expect(calls[0].init.headers).toEqual({ Accept: "application/json" });
    expect(global).not.toHaveBeenCalled();
  });
});

describe("a base with a query string", () => {
  const bases = ["https://cdn.example/translations", "/translations"];
  it.each(bases.flatMap((b) => [b, b + "/"]))(
    "cdn(%j + '?v=8'): the catalog path goes into the pathname, the query is kept",
    async (base) => {
      const { f, calls } = fake({}, {});
      const load = cdn(base + "?v=8", { fetch: f });
      await load("fr", "shop", sig());
      await load("fr", "default", sig());
      expect(calls.map((c) => c.url)).toEqual([
        base.replace(/\/$/, "") + "/shop/fr.json?v=8",
        base.replace(/\/$/, "") + "/fr.json?v=8",
      ]);
    },
  );

  it.each(bases.flatMap((b) => [b, b + "/"]))(
    "api(%j + '?v=8'): the path goes into the pathname, the query is kept",
    async (base) => {
      const { f, calls } = fake({
        body: { locales: ["fr"], namespaces: { shop: { fr: { a: "A" } } } },
      });
      expect(await api(base + "?v=8", { key: "k", fetch: f })("fr", "shop", sig())).toEqual({
        a: "A",
      });
      expect(calls[0].url).toBe(
        base.replace(/\/$/, "") + "/v1/translations?locales=fr&namespaces=shop&v=8",
      );
    },
  );

  it("a base without a query keeps its URLs (one trailing slash stripped)", async () => {
    const { f, calls } = fake({}, {});
    await cdn("https://cdn.example/t//", { fetch: f })("fr", "shop", sig());
    await api("https://api.example/", { key: "k", fetch: f })("fr", "default", sig()).catch(
      () => {},
    );
    expect(calls.map((c) => c.url)).toEqual([
      "https://cdn.example/t//shop/fr.json",
      "https://api.example/v1/translations?locales=fr&namespaces=default",
    ]);
  });
});

describe("cdn({ store, next })", () => {
  // Any `next` object, whatever it holds.
  it.each([[{ revalidate: 60 }], [{}], [{ revalidate: 0 }], [{ tags: ["x"] }]])(
    "with `next: %j` every load calls the given fetch with `next`, even when the store holds the catalog",
    async (next) => {
      const { f, calls } = fake({}, {}, {});
      const store = createCatalogStore();
      // The store holds the catalog: a loader without `next` filled it.
      await cdn("https://cdn.example", { fetch: f, store })("en", "default", sig());
      const load = cdn("https://cdn.example", { fetch: f, store, next });
      expect(await load("en", "default", sig())).toEqual(EN);
      expect(await load("en", "default", sig())).toEqual(EN);
      expect(calls).toHaveLength(3);
      expect(calls.slice(1).map((c) => (c.init as { next?: unknown }).next)).toEqual([next, next]);
    },
  );

  it("without `next` the store answers the second load without a request", async () => {
    const { f, calls } = fake({}, {});
    const load = cdn("https://cdn.example", { fetch: f, store: createCatalogStore() });
    await load("en", "default", sig());
    expect(await load("en", "default", sig())).toEqual(EN);
    expect(calls).toHaveLength(1);
  });
});

describe("api(base, { key })", () => {
  const body = (l: string, n: string, c: Catalog) => ({
    locales: [l],
    namespaces: { [n]: { [l]: c } },
  });

  it("GET <base>/v1/translations?locales&namespaces with Authorization: Bearer <key>; answers the catalog", async () => {
    const { f, calls } = fake({ body: body("pt-BR", "shop", { a: "A" }) });
    const load = api("https://api.example/", { key: "k_test", fetch: f });
    expect(await load("pt-BR", "shop", sig())).toEqual({ a: "A" });
    expect(calls[0].url).toBe("https://api.example/v1/translations?locales=pt-BR&namespaces=shop");
    expect(calls[0].init.headers).toEqual({
      Accept: "application/json",
      Authorization: "Bearer k_test",
    });
  });

  it("a locale or namespace the body does not hold is a load failure; an HTTP error names the URL", async () => {
    const { f } = fake(
      { body: body("en", "default", {}) },
      { status: 401, body: { message: "x" } },
    );
    const load = api("https://api.example", { key: "k", fetch: f });
    await expect(load("de", "default", sig())).rejects.toThrow(
      "[@comvi/core/cdn] de/default is not in the response: https://api.example/v1/translations?locales=de&namespaces=default",
    );
    await expect(load("en", "default", sig())).rejects.toThrow("HTTP 401");
  });

  it("without the options object or without `key` it throws a TypeError naming api(base, { key })", () => {
    const call = api as (base: string, o?: unknown) => unknown;
    for (const o of [undefined, {}])
      expect(() => call("https://api.example", o)).toThrow(
        new TypeError("[@comvi/core/cdn] api(base, { key }): `key` is required"),
      );
  });

  it("refuses an invalid locale or namespace before any request", async () => {
    const { f, calls } = fake();
    await expect(
      api("https://api.example", { key: "k", fetch: f })("a&b", "x", sig()),
    ).rejects.toThrow("invalid locale or namespace");
    expect(calls).toHaveLength(0);
  });

  it("with a store: the key is part of the store key, so two keys never share a catalog", async () => {
    const { f, calls } = fake(
      { body: body("en", "default", { a: "one" }) },
      { body: body("en", "default", { a: "two" }) },
    );
    const store = createCatalogStore();
    const one = api("https://api.example", { key: "k1", fetch: f, store });
    const two = api("https://api.example", { key: "k2", fetch: f, store });
    expect(await one("en", "default", sig())).toEqual({ a: "one" });
    expect(await two("en", "default", sig())).toEqual({ a: "two" });
    expect(await one("en", "default", sig())).toEqual({ a: "one" });
    expect(calls).toHaveLength(2);
  });

  it("reads only the body's own properties: `constructor`/`prototype` never answer Object.prototype", async () => {
    const { f } = fake(
      { body: { namespaces: {} } },
      { body: { namespaces: { x: {} } } },
      { body: { namespaces: { x: { a: "not a catalog" } } } },
    );
    const load = api("https://api.example", { key: "k", fetch: f });
    await expect(load("prototype", "constructor", sig())).rejects.toThrow(
      "prototype/constructor is not in the response",
    );
    await expect(load("constructor", "x", sig())).rejects.toThrow(
      "constructor/x is not in the response",
    );
    await expect(load("a", "x", sig())).rejects.toThrow("not a catalog");
  });

  it("without Web Crypto, two copies of the core sharing one store never serve one key's catalog to another (lot K1 review item 4)", async () => {
    vi.stubGlobal("crypto", {});
    // Two loaded copies of the cdn module: each has its own module state.
    vi.resetModules();
    const one = await import("../../src/cdn");
    vi.resetModules();
    const two = await import("../../src/cdn");
    const store = one.createCatalogStore();
    const f = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
      const auth = (init!.headers as Record<string, string>).Authorization;
      return new Response(JSON.stringify(body("en", "default", { who: auth })));
    }) as unknown as typeof fetch;
    const a = one.api("https://api.example", { key: "project-a", fetch: f, store });
    const b = two.api("https://api.example", { key: "project-b", fetch: f, store });
    expect(await a("en", "default", sig())).toEqual({ who: "Bearer project-a" });
    expect(await b("en", "default", sig())).toEqual({ who: "Bearer project-b" });
    expect(await a("en", "default", sig())).toEqual({ who: "Bearer project-a" });
  });

  it("the store key holds no credential: the store sees a SHA-256 partition, never the key", async () => {
    const { f } = fake({ body: body("en", "default", { a: "one" }) });
    // The store is opaque to apps (lot K1 item 3); the test reaches the loaders' seam to read
    // the keys they use.
    type Seam = { g(k: string, load: unknown): unknown };
    const inner = createCatalogStore() as unknown as Seam;
    const keys: string[] = [];
    const store = {
      g: (k: string, load: unknown) => (keys.push(k), inner.g(k, load)),
    } as unknown as CatalogStore;
    const secret = "k_live_SECRET_123";
    await api("https://api.example", { key: secret, fetch: f, store })("en", "default", sig());
    expect(keys).toHaveLength(1);
    expect(keys[0]).not.toContain(secret);
    expect(keys[0]).not.toContain("SECRET");
    // The partition is the key's SHA-256 (hex): the same key always lands in the same one.
    const hex = [
      ...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))),
    ]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    expect(keys[0]).toBe(
      "https://api.example/v1/translations?locales=en&namespaces=default\0" + hex,
    );
  });

  // The platform canonicalises a locale code (`pt-br` → `pt-BR`, BCP-47 case) and keys the
  // body by its spelling. Every other answer here has its own text, so only the pt-BR
  // catalog can satisfy the assertion: not another key of the body (`pt`, `en`), and in the
  // instance below not the parent locale `pt` nor the fallback locale `en` (`api()` takes no
  // bundled `fallback`).
  const BR = { hi: "Olá do Brasil" };
  const canon = { namespaces: { shop: { en: { hi: "Hello" }, pt: { hi: "Olá" }, "pt-BR": BR } } };

  it("a locale the platform answers in another case (`pt-br` asked, `pt-BR` keyed) loads that catalog", async () => {
    const { f, calls } = fake({ body: canon });
    const load = api("https://api.example", { key: "k", fetch: f });
    expect(await load("pt-br", "shop", sig())).toEqual(BR);
    expect(calls[0].url).toBe("https://api.example/v1/translations?locales=pt-br&namespaces=shop");
  });

  it("the exact spelling wins; two keys that match only in case and none exactly are refused", async () => {
    const { f } = fake(
      { body: { namespaces: { x: { "pt-br": { a: "exact" }, "pt-BR": { a: "case" } } } } },
      { body: { namespaces: { x: { "pt-BR": { a: "one" }, "PT-br": { a: "two" } } } } },
    );
    const load = api("https://api.example", { key: "k", fetch: f });
    expect(await load("pt-br", "x", sig())).toEqual({ a: "exact" });
    await expect(load("pt-br", "x", sig())).rejects.toThrow(
      "[@comvi/core/cdn] pt-br/x is not in the response: https://api.example/v1/translations?locales=pt-br&namespaces=x",
    );
  });

  it("the case-insensitive lookup reads only own keys: `constructor`/`toString` never answer Object.prototype", async () => {
    const { f } = fake(
      { body: { namespaces: { x: {} } } },
      { body: { namespaces: { x: { en: { a: "A" } } } } },
      { body: { namespaces: { x: { Constructor: { a: "own" } } } } },
      { body: { namespaces: { x: { undefined: { a: "no key matched" } } } } },
    );
    const load = api("https://api.example", { key: "k", fetch: f });
    await expect(load("constructor", "x", sig())).rejects.toThrow(
      "constructor/x is not in the response",
    );
    await expect(load("toString", "x", sig())).rejects.toThrow("toString/x is not in the response");
    expect(await load("constructor", "x", sig())).toEqual({ a: "own" });
    await expect(load("de", "x", sig())).rejects.toThrow("de/x is not in the response");
  });

  it("with a store: a second load of `pt-br` is served from the store with the pt-BR catalog", async () => {
    const { f, calls } = fake({ body: canon });
    const load = api("https://api.example", { key: "k", fetch: f, store: createCatalogStore() });
    expect(await load("pt-br", "shop", sig())).toEqual(BR);
    expect(await load("pt-br", "shop", sig())).toEqual(BR);
    expect(calls).toHaveLength(1);
  });

  it("an instance on `pt-br` renders the pt-BR text the platform keyed `pt-BR`", async () => {
    // Answers by the requested locale, keyed as the platform canonicalises it.
    const texts: Record<string, [string, string]> = {
      "pt-br": ["pt-BR", "Olá do Brasil"],
      pt: ["pt", "Olá"],
      en: ["en", "Hello"],
    };
    const f = vi.fn(async (u: string | URL | Request) => {
      const [k, hi] = texts[new URL(String(u)).searchParams.get("locales")!];
      return ok({ namespaces: { default: { [k]: { hi } } } });
    }) as unknown as typeof fetch;
    const { i18n } = make({
      locale: "pt-br",
      fallbackLocale: "en",
      loader: api("https://api.example", { key: "k", fetch: f }),
    });
    await i18n.ready;
    expect(i18n.t("hi")).toBe("Olá do Brasil");
  });

  it("an instance loads through api()", async () => {
    const { f } = fake({ body: body("en", "default", EN) });
    const { i18n } = make({
      locale: "en",
      loader: api("https://api.example", { key: "k", fetch: f }),
    });
    await i18n.ready;
    expect(i18n.t("hi", { name: "Ann" })).toBe("Hello, Ann!");
  });
});
