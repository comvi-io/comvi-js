/**
 * The `Link` header of `comvi.alternateLinks` (release security review N2): sent for a route
 * the app's router MATCHED only (Nuxt knows its pages; an unmatched path is a 404, and a 404
 * repeating the visitor's path once per locale is an amplification), and never over the core's
 * byte bound (`LINK_HEADER_LIMIT`), so a long URL of a real page is never a 502 behind a
 * proxy with default header buffers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import middleware from "../src/runtime/middleware/i18n.global";
import { LINK_HEADER_LIMIT } from "../src/runtime/_vendor/locale-routing";
import {
  fakeInstance,
  mockRuntimeConfig,
  resetMocks,
  setMockI18n,
  setMockRequestHeaders,
  setRouterOverride,
  useNuxtApp,
} from "./mocks/nuxt-app";
import { setHosts } from "./mocks/comvi-hosts";

const ROUTES = [
  { path: "/", name: "index", component: {} },
  { path: "/about", name: "about", component: {} },
  { path: "/de", name: "index___de", component: {} },
  { path: "/de/about", name: "about___de", component: {} },
  { path: "/docs/:p(.*)*", name: "docs", component: {} },
  { path: "/de/docs/:p(.*)*", name: "docs___de", component: {} },
];

async function linkOf(url: string): Promise<string | undefined> {
  const headers: Record<string, string> = {};
  (useNuxtApp() as { ssrContext?: unknown }).ssrContext = {
    event: {
      node: { res: { setHeader: (n: string, v: string) => (headers[n] = v) } },
      context: {},
    },
  };
  const router = createRouter({ history: createMemoryHistory(), routes: ROUTES });
  setRouterOverride(router as never);
  const r = router.resolve(url);
  await middleware({
    name: r.name,
    path: r.path,
    fullPath: url,
    params: r.params as Record<string, string>,
    matched: r.matched,
    query: {},
  });
  return headers.Link;
}

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = ["en", "de"];
  vi.stubGlobal("__COMVI_TEST_SERVER__", true);
  setHosts({ alternateLinks: { origin: "https://a.test" } }, true);
  setMockRequestHeaders({ host: "a.test" });
  setMockI18n(fakeInstance("en"));
});
afterEach(() => setRouterOverride(null));

describe("the Link header on the server", () => {
  it("a matched page has it", async () => {
    expect(await linkOf("/about")).toContain('<https://a.test/de/about>; rel="alternate"');
  });
  it("an unmatched path (the app's 404) has none", async () => {
    expect(await linkOf("/nope")).toBeUndefined();
    expect(await linkOf("/" + "x".repeat(3000))).toBeUndefined();
  });
  it("a matched page with a path too long for the bound has none; a value is never over it", async () => {
    expect(await linkOf("/docs/" + "a".repeat(3000))).toBeUndefined();
    const ok = await linkOf("/docs/" + "a".repeat(500));
    expect(ok).toBeTruthy();
    expect(new TextEncoder().encode(ok!).length).toBeLessThanOrEqual(LINK_HEADER_LIMIT);
  });
});
