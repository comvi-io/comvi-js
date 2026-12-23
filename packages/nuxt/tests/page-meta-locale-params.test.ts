/**
 * `definePageMeta({ localeParams })` (COMVI-12): the page's values per locale are resolved in the
 * route middleware, before anything renders. A real vue-router (4 and 5) with one guard that runs
 * the middleware as Nuxt's router plugin does: a reactive `meta`, the processing flag for the
 * guard's life, the module's first middleware, then this one, then the page's own.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as router5 from "vue-router";
import * as router4 from "vue-router-4";
import type { RouteLocationNormalized, RouteRecordRaw } from "vue-router";
import { onScopeDispose, reactive } from "vue";
import start from "../src/runtime/middleware/start.global";
import localeParams from "../src/runtime/middleware/locale-params.global";
import { useCurrentParams, useLocaleParams } from "../src/runtime/composables/useLocaleParams";
import { watchNavigations } from "../src/runtime/utils/target";
import {
  payloadLoads,
  resetMocks,
  setMockI18n,
  setMockPayload,
  setMockRoute,
  setRouterOverride,
  useNuxtApp,
} from "./mocks/nuxt-app";

const KEY = "comvi:locale-params";
const Stub = { render: () => null };
type Values = Record<string, Record<string, string>>;
const de = (slug: string): Values => ({ de: { slug } });
const app = () => useNuxtApp() as unknown as Record<string, any>;
/** The values a switch reads for the route on screen. */
const read = (router: router5.Router) =>
  useCurrentParams()(router.currentRoute.value as never) as Values | undefined;

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe.each([
  ["vue-router 5", router5],
  ["vue-router 4", router4 as unknown as typeof router5],
])("definePageMeta({ localeParams }), %s", (_name, lib) => {
  let ran: string[];
  function stand(give: unknown, extra: RouteRecordRaw[] = []) {
    const router = lib.createRouter({
      history: lib.createMemoryHistory(),
      routes: [
        { path: "/", component: Stub },
        { path: "/about", component: Stub },
        {
          path: "/post/:slug",
          name: "post",
          component: Stub,
          meta: { localeParams: give } as never,
        },
        ...extra,
      ],
    });
    setRouterOverride(router as never);
    watchNavigations(app(), router as never);
    router.beforeEach(async (to, from) => {
      to.meta = reactive(to.meta);
      app()._processingMiddleware = true;
      for (const mw of [start, localeParams] as unknown as ((
        to: RouteLocationNormalized,
        from: RouteLocationNormalized,
      ) => unknown)[]) {
        const answer = await mw(to, from);
        if (answer !== undefined) return answer as never;
      }
      ran.push(to.path);
    });
    router.afterEach(() => void delete app()._processingMiddleware);
    return router;
  }

  beforeEach(() => {
    ran = [];
    resetMocks();
    setMockPayload({});
    setMockI18n({ locale: "en", setLocale: async () => undefined });
    Object.assign(app(), {
      payload: { data: {} },
      isHydrating: false,
      ssrContext: undefined,
      runWithContext: (fn: () => unknown) => fn(),
    });
    delete app()._comviLatest;
    delete app()._comviTargetEnds;
    delete app()._comviLocaleParams;
    delete app()._comviLocaleBound;
  });
  afterEach(() => {
    setRouterOverride(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("the values are there when the navigation lands, for that page only", async () => {
    const give = vi.fn(async (to: RouteLocationNormalized) => de(`${String(to.params.slug)}-de`));
    const router = stand(give);
    await router.push("/post/a");
    expect(read(router)).toEqual(de("a-de"));
    await router.push("/post/b");
    expect(read(router)).toEqual(de("b-de"));
    await router.push("/about");
    expect(read(router)).toBeUndefined();
    expect(give).toHaveBeenCalledTimes(2);
  });

  it("the leaving page keeps its own values while the next one waits", async () => {
    const next = deferred<Values>();
    const router = stand((to: RouteLocationNormalized) =>
      to.params.slug === "a" ? de("a-de") : next.promise,
    );
    await router.push("/post/a");
    const going = router.push("/post/b");
    await settle();
    expect(read(router)).toEqual(de("a-de"));
    next.resolve(de("b-de"));
    await going;
    expect(read(router)).toEqual(de("b-de"));
  });

  it("a query or a hash change reuses the values, `null` included", async () => {
    const give = vi.fn(async (to: RouteLocationNormalized) =>
      to.params.slug === "a" ? de("a-de") : undefined,
    );
    const router = stand(give);
    await router.push("/post/a");
    await router.push("/post/a?x=1#h");
    expect(read(router)).toEqual(de("a-de"));
    expect(give).toHaveBeenCalledTimes(1);
    await router.push("/post/none");
    await router.push("/post/none?x=1");
    expect(read(router)).toBeUndefined();
    expect(give).toHaveBeenCalledTimes(2);
  });

  it("an SPA's first load: the router replaces the same URL, and the function runs", async () => {
    const give = vi.fn(() => de("a-de"));
    const router = lib.createRouter({
      history: lib.createMemoryHistory(),
      routes: [{ path: "/post/:slug", component: Stub, meta: { localeParams: give } as never }],
    });
    // Nuxt's client: the first navigation ends before the guard that runs the middleware exists.
    await router.push("/post/a");
    router.beforeEach((to, from) => localeParams(to as never, from as never) as never);
    await router.replace({ path: "/post/a", force: true });
    expect(give).toHaveBeenCalledTimes(1);
    expect(read(router)).toEqual(de("a-de"));
  });

  it("a throw is reported, the page renders without values, and the next visit asks again", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    let fails = true;
    const router = stand(async () => {
      if (fails) throw new Error("cms");
      return de("a-de");
    });
    await router.push("/post/a");
    expect(router.currentRoute.value.path).toBe("/post/a");
    expect(read(router)).toBeUndefined();
    expect(report).toHaveBeenCalledTimes(1);
    fails = false;
    await router.push("/post/a?again");
    expect(read(router)).toEqual(de("a-de"));
  });

  it("a newer navigation: the overtaken one ends before the page's own middleware", async () => {
    const slow = deferred<Values>();
    const router = stand(() => slow.promise);
    const old = router.push("/post/a");
    await settle();
    await router.push("/about");
    slow.resolve(de("a-de"));
    expect(((await old) as { type?: number } | undefined)?.type).toBe(8);
    expect(ran).toEqual(["/about"]);
    expect(router.currentRoute.value.path).toBe("/about");
  });

  it("a link to the page on screen supersedes the wait too", async () => {
    const slow = deferred<Values>();
    const router = stand(() => slow.promise);
    await router.push("/about");
    const old = router.push("/post/a");
    await settle();
    await router.push("/about");
    slow.resolve(de("a-de"));
    await old;
    expect(ran).toEqual(["/about"]);
    expect(router.currentRoute.value.path).toBe("/about");
  });

  it("while it waits Nuxt's middleware flag is off (a click's `navigateTo` navigates), then on", async () => {
    const slow = deferred<Values>();
    let inside: unknown;
    const router = stand(() => {
      inside = app()._processingMiddleware;
      return slow.promise;
    });
    let after: unknown;
    router.beforeEach(() => void (after = app()._processingMiddleware));
    const going = router.push("/post/a");
    await settle();
    expect(inside).toBe(true);
    expect(app()._processingMiddleware).toBeUndefined();
    slow.resolve(de("a-de"));
    await going;
    expect(after).toBe(true);
  });

  it("a prerendered or cached page: from its payload, asked without the query and the hash", async () => {
    const give = vi.fn(() => de("never"));
    setMockPayload({ "/post/a": { data: { [KEY]: { at: "", values: de("a-de") } } } });
    const router = stand(give);
    await router.push("/post/a?p=1#h");
    expect(read(router)).toEqual(de("a-de"));
    expect(payloadLoads).toEqual(["/post/a"]);
    expect(give).not.toHaveBeenCalled();
  });

  it("a superseded navigation ends at once, not when its function answers", async () => {
    const never = new Promise<Values>(() => {});
    const router = stand(() => never);
    await router.push("/about");
    const going = router.push("/post/slow");
    await settle();
    // The newer one waits too: it has not landed when the older one ends.
    void router.push("/post/slower");
    expect(((await going) as { type?: number } | undefined)?.type).toBe(8);
    expect(router.currentRoute.value.path).toBe("/about");
    await router.push("/");
    expect(ran).toEqual(["/about", "/"]);
    expect(app()._comviOver).toBeUndefined();
    expect(router.currentRoute.value.path).toBe("/");
  });

  it("a link to the URL on screen ends the wait too", async () => {
    const never = new Promise<Values>(() => {});
    const router = stand(() => never);
    await router.push("/about");
    const going = router.push("/post/slow");
    await settle();
    await router.push("/about");
    expect(((await going) as { type?: number } | undefined)?.type).toBe(8);
    expect(router.currentRoute.value.path).toBe("/about");
  });

  it("the function's effects end when another page has landed, or when its navigation failed", async () => {
    const ended: string[] = [];
    const router = stand((to: RouteLocationNormalized) => {
      onScopeDispose(() => ended.push(String(to.params.slug)));
      return to.params.slug === "slow" ? new Promise(() => {}) : de("x");
    });
    await router.push("/post/a");
    void router.push("/post/slow");
    await settle();
    expect(ended).toEqual([]);
    await router.push("/post/a?x=1");
    await settle();
    expect(ended.sort()).toEqual(["a", "slow"]);
    await router.push("/post/b");
    expect(ended).toHaveLength(2);
    await router.push("/about");
    expect(ended.at(-1)).toBe("b");
  });

  describe("a navigation that fails after the function: its effects end with it", () => {
    let ended: string[];
    const give = (to: RouteLocationNormalized) => {
      onScopeDispose(() => ended.push(String(to.params.slug)));
      return de("x");
    };
    beforeEach(() => void (ended = []));

    it("in the page's own middleware; the page on screen keeps its own", async () => {
      const router = stand(give);
      const seen = vi.fn();
      router.onError(seen);
      router.beforeEach((to) => {
        if (to.params.slug === "bad") throw new Error("guard");
      });
      await router.push("/post/a");
      await expect(router.push("/post/bad")).rejects.toThrow("guard");
      expect(ended).toEqual(["bad"]);
      expect(seen).toHaveBeenCalledTimes(1);
      expect(router.currentRoute.value.path).toBe("/post/a");
      await router.push("/about");
      expect(ended).toEqual(["bad", "a"]);
    });

    it("in the page it redirected to", async () => {
      const router = stand(give);
      router.onError(() => {});
      router.beforeEach((to) => {
        if (to.params.slug === "moved") return "/about?bad";
        if (to.fullPath === "/about?bad") throw new Error("guard");
      });
      await expect(router.push("/post/moved")).rejects.toThrow("guard");
      expect(ended).toEqual(["moved"]);
    });

    it.each([
      ["the page on screen", "/about"],
      ["a page whose guard aborts", "/closed"],
    ])("redirected to %s", async (_case, target) => {
      const router = stand(give, [{ path: "/closed", component: Stub }]);
      router.beforeEach((to) => {
        if (to.params.slug === "private") return target;
        if (to.path === "/closed") return false;
      });
      await router.push("/post/a");
      await router.push("/about");
      ended = [];
      await router.push("/post/private");
      expect(router.currentRoute.value.path).toBe("/about");
      expect(ended).toEqual(["private"]);
    });

    it("Back to a page whose guard throws", async () => {
      let closed = false;
      const router = stand(give);
      const failed = new Promise((r) => router.onError(r));
      router.beforeEach((to) => {
        if (closed && to.params.slug) throw new Error("guard");
      });
      await router.push("/post/a");
      await router.push("/about");
      ended = [];
      closed = true;
      router.back();
      await failed;
      expect(ended).toEqual(["a"]);
    });

    it("an older navigation's late error leaves the effects of the newer one, which waits", async () => {
      const slow = deferred<Values>();
      const older = deferred<void>();
      const router = stand((to: RouteLocationNormalized) => (give(to), slow.promise));
      router.onError(() => {});
      router.beforeEach((to) => (to.path === "/about" ? older.promise : undefined));
      const failing = router.push("/about");
      await settle();
      const going = router.push("/post/a");
      await settle();
      older.reject(new Error("guard"));
      await expect(failing).rejects.toThrow("guard");
      expect(ended).toEqual([]);
      slow.resolve(de("a-de"));
      await going;
      expect(read(router)).toEqual(de("a-de"));
      expect(ended).toEqual([]);
    });

    it("a page that landed listens no more, and another navigation's error leaves its effects", async () => {
      const router = stand(give);
      const listening = new Set<unknown>();
      const onError = router.onError;
      router.onError = (handler) => {
        const off = onError(handler);
        listening.add(handler);
        return () => (listening.delete(handler), off());
      };
      router.beforeEach((to) => {
        if (to.path === "/about") throw new Error("guard");
      });
      await router.push("/");
      const before = listening.size;
      await router.push("/post/a");
      // vue-router reports an error of `scrollBehavior` for the page on screen.
      expect(listening.size).toBe(before);
      onError(() => {});
      await expect(router.push("/about")).rejects.toThrow("guard");
      expect(ended).toEqual([]);
    });
  });

  it("unnamed pages under one parent: each asks its parent's function", async () => {
    const give = vi.fn((to: RouteLocationNormalized) => de(to.path.split("/").pop()!));
    const router = stand(give, [
      {
        path: "/shop/:slug",
        component: Stub,
        meta: { localeParams: give } as never,
        children: [
          { path: "reviews", component: Stub },
          { path: "details", component: Stub },
        ],
      },
    ]);
    await router.push("/shop/a/reviews");
    await router.push("/shop/a/details");
    expect(give).toHaveBeenCalledTimes(2);
  });

  describe("hydration", () => {
    const at = JSON.stringify(["post", { slug: "a" }]);
    it("reads the payload, whatever the spelling of the URL", async () => {
      const give = vi.fn(() => de("never"));
      Object.assign(app(), {
        isHydrating: true,
        payload: { serverRendered: true, data: { [KEY]: { at, values: de("a-de") } } },
      });
      const router = stand(give);
      await router.push("/post/a/");
      expect(read(router)).toEqual(de("a-de"));
      expect(give).not.toHaveBeenCalled();
    });
    it("the server had none: none in the first render either", async () => {
      const give = vi.fn(() => de("a-de"));
      Object.assign(app(), { isHydrating: true, payload: { serverRendered: true, data: {} } });
      const router = stand(give);
      await router.push("/post/a");
      expect(read(router)).toBeUndefined();
      expect(give).not.toHaveBeenCalled();
    });
    it("a page without the function is hydrating: a link to a page with one runs it", async () => {
      const give = vi.fn(() => de("a-de"));
      const router = stand(give);
      await router.push("/about");
      Object.assign(app(), { isHydrating: true, payload: { serverRendered: true, data: {} } });
      await router.push("/post/a");
      expect(give).toHaveBeenCalledTimes(1);
      expect(read(router)).toEqual(de("a-de"));
    });

    it("superseded while hydrating: the page's own middleware does not run", async () => {
      const router = stand(() => new Promise(() => {}));
      await router.push("/about");
      Object.assign(app(), { isHydrating: true, payload: { serverRendered: true, data: {} } });
      ran = [];
      const going = router.push("/post/a");
      await settle();
      await router.push("/");
      await going;
      expect(ran).toEqual(["/"]);
      expect(router.currentRoute.value.path).toBe("/");
    });

    it("a navigation to another page while hydrating never takes the payload's values", async () => {
      Object.assign(app(), {
        isHydrating: true,
        payload: { serverRendered: true, data: { [KEY]: { at, values: de("a-de") } } },
      });
      const router = stand(() => de("b-de"));
      await router.push("/post/b");
      expect(read(router)).toEqual(de("b-de"));
    });
  });

  it("a nested page inherits its parent's function; its own replaces it", async () => {
    const router = stand(undefined, [
      {
        path: "/shop/:slug",
        component: Stub,
        meta: { localeParams: () => de("parent") } as never,
        children: [
          { path: "reviews", component: Stub },
          { path: "own", component: Stub, meta: { localeParams: () => de("child") } as never },
        ],
      },
    ]);
    await router.push("/shop/a/reviews");
    expect(read(router)).toEqual(de("parent"));
    await router.push("/shop/a/own");
    expect(read(router)).toEqual(de("child"));
  });

  it("the page's meta wins over `useLocaleParams()`; `null` leaves the composable's", async () => {
    const router = stand((to: RouteLocationNormalized) =>
      to.params.slug === "a" ? de("meta") : null,
    );
    await router.push("/post/a");
    setMockRoute({ name: "post", path: "/post/a", fullPath: "/post/a", params: { slug: "a" } });
    useLocaleParams(() => de("composable"));
    expect(read(router)).toEqual(de("meta"));
    await router.push("/post/b");
    expect(read(router)).toEqual(de("composable"));
  });

  it("development: a name the page does not have is an error that names `localeParams`", async () => {
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    const router = stand(() => ({ de: { slgu: "x" } }));
    await expect(router.push("/post/a")).rejects.toThrow(/localeParams[\s\S]*slgu/);
  });

  describe("on the server", () => {
    beforeEach(() => vi.stubGlobal("__COMVI_TEST_SERVER__", true));
    it("the values go to the payload with their page; an empty answer is `null`", async () => {
      const router = stand((to: RouteLocationNormalized) =>
        to.params.slug === "a" ? de("a-de") : undefined,
      );
      await router.push("/post/a");
      expect(read(router)).toEqual(de("a-de"));
      const at = JSON.stringify(["post", { slug: "a" }]);
      expect(app().payload.data[KEY]).toEqual({ at, values: de("a-de") });
      await router.push("/post/b");
      expect(app().payload.data[KEY].values).toBeNull();
      expect(payloadLoads).toEqual([]);
    });
    it("a throw leaves the payload without the key, so the browser does not trust it", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const router = stand(() => Promise.reject(new Error("cms")));
      await router.push("/post/a");
      expect(KEY in app().payload.data).toBe(false);
    });
    it("Nuxt's error render does not call the function again", async () => {
      const give = vi.fn(() => de("a-de"));
      app().ssrContext = { error: true };
      await stand(give).push("/post/a");
      expect(give).not.toHaveBeenCalled();
    });
  });
});
