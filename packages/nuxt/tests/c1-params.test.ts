/**
 * Parameters (lot C1, routing contract 5.5 Nuxt side): the page identity of a route is its
 * params through the core's `encodeCaptures` (decoded values, `encodeURIComponent` once per
 * segment, `.`/`..` no value); `localePath({ name, params })` and `localeRoute` stay the
 * template form, and a map page's params go through the same encoder, so its errors are the
 * core's (`param_missing`, `param_value`, `param_kind`) with the core's sentences.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import { useLocaleRoute } from "../src/runtime/composables/useLocaleRoute";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { generateRoutes } from "../src/routes";
import type { PathnamesMap } from "../src/runtime/_vendor/locale-routing";
import { mockRuntimeConfig, resetMocks, setMockRoute, setRouterOverride } from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { useState } from "#app";

const LOCALES = ["en", "de"];
const MAP: PathnamesMap = {
  "/blog/[slug]": { de: "/artikel/[slug]" },
  "/docs/[...path]": { de: "/doku/[...path]" },
  "/admin": false,
};
const PAGES = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "blog-slug", path: "/blog/:slug()" },
  { name: "docs-path", path: "/docs/:path(.*)*" },
  { name: "admin", path: "/admin" },
];

function app() {
  const pages = PAGES();
  const { map, tables } = generateRoutes(
    pages,
    { pathnames: MAP, locales: LOCALES, defaultLocale: "en", localePrefix: "as-needed" },
    {},
  );
  setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: pages.map((p) => ({ path: p.path, name: p.name, component: {} })) as RouteRecordRaw[],
  });
  setRouterOverride(router);
  return router;
}

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = LOCALES;
  mockRuntimeConfig.public.comvi.localeObjects = {};
  useState("i18n-locale", () => "en").value = "en";
});
afterEach(() => setRouterOverride(null));

describe("the identity of a route: its params through encodeCaptures", () => {
  it.each([
    ["100%", "/de/artikel/100%25"],
    ["a%2Fb", "/de/artikel/a%252Fb"],
    ["a/b", "/de/artikel/a%2Fb"],
  ])("slug %j → %s", (slug, url) => {
    app();
    setMockRoute({ name: "blog-slug", path: "/blog/x", fullPath: "/blog/x", params: { slug } });
    expect(useSwitchLocalePath()("de")).toBe(url);
  });

  it("a dot segment is no value: no identity, never a URL that resolves away", () => {
    app();
    setMockRoute({
      name: "blog-slug",
      path: "/blog/%2E",
      fullPath: "/blog/%2E",
      params: { slug: "." },
    });
    expect(useSwitchLocalePath()("de")).not.toMatch(/\/\.(\/|$)/);
  });
});

describe("localePath({ name, params }): the template form, the core's errors", () => {
  it("the page's URL in the locale, query and hash kept", () => {
    app();
    expect(
      useLocalePath()(
        { name: "blog-slug", params: { slug: "a b" }, query: { x: "1" }, hash: "#h" },
        "de",
      ),
    ).toBe("/de/artikel/a%20b?x=1#h");
    expect(useLocalePath()({ name: "docs-path", params: { path: ["a", "b/c"] } }, "de")).toBe(
      "/de/doku/a/b%2Fc",
    );
    expect(useLocalePath()({ name: "blog-slug___de", params: { slug: "x" } }, "en")).toBe(
      "/blog/x",
    );
    expect(useLocalePath()({ name: "admin" }, "de")).toBe("/admin");
  });

  it("fix S8: numbers (as vue-router and Nuxt's typed pages accept) are written as strings", () => {
    app();
    expect(useLocalePath()({ name: "blog-slug", params: { slug: 7 } } as never, "de")).toBe(
      "/de/artikel/7",
    );
    expect(useLocalePath()({ name: "docs-path", params: { path: [1, 2] } } as never, "de")).toBe(
      "/de/doku/1/2",
    );
  });

  it.each([
    [
      {},
      "param_missing",
      '`pathname` "/blog/[slug]" has no value for the required parameter "slug"',
    ],
    [{ slug: ".." }, "param_value", "which a URL drops or resolves away"],
    [{ slug: ["a"] }, "param_kind", "gives a list to a single parameter"],
  ])("%j → %s", (params, code, text) => {
    app();
    const call = () => useLocalePath()({ name: "blog-slug", params } as never, "de");
    expect(call).toThrow(expect.objectContaining({ code }));
    expect(call).toThrow(text);
    expect(() => useLocaleRoute()({ name: "blog-slug", params } as never, "de")).toThrow(
      expect.objectContaining({ code }),
    );
  });
});
