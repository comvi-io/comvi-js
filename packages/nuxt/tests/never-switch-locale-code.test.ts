/**
 * Under `never` a named switch goes through the transit prefix, which the middleware drops; the
 * page's public (unprefixed) URL is what must name it. `/[section]/help` with section `de`: its
 * public URL `/de/help` reads as the `de` prefix and the German `/help`, so a named switch to it
 * has no URL (`""`), as in Next (`packages/next/tests/never-switch-locale-code.test.ts`).
 */
import { afterEach, beforeEach, expect, it } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import { useLocaleUrl } from "../src/runtime/composables/useLocalePath";
import { generateRoutes } from "../src/routes";
import { mockRuntimeConfig, resetMocks, setMockRoute, setRouterOverride } from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { useState } from "#app";

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = ["en", "de"];
  mockRuntimeConfig.public.comvi.localeObjects = {};
});
afterEach(() => setRouterOverride(null));

it('never: a named switch to de of /[section]/help with section de is "", as in Next', () => {
  const pages: NuxtPage[] = [
    { name: "index", path: "/" },
    { name: "help", path: "/help" },
    { name: "section-help", path: "/:section()/help" },
  ];
  const { map, tables } = generateRoutes(
    pages,
    {
      pathnames: { "/[section]/help": {} },
      locales: ["en", "de"],
      defaultLocale: "en",
      localePrefix: "never",
    },
    {},
  );
  setPathnames(structuredClone(map), { unprefixed: ["en", "de"], names: tables.names });
  mockRuntimeConfig.public.comvi.localePrefix = "never";
  const router = createRouter({
    history: createMemoryHistory(),
    routes: pages.map((p) => ({ path: p.path, name: p.name, component: {} })) as RouteRecordRaw[],
  });
  setRouterOverride(router);
  const home = router.resolve("/");
  setMockRoute({ name: String(home.name), path: "/", fullPath: "/", params: {}, matched: [] });
  useState("i18n-locale", () => "en").value = "en";
  const target = { name: "section-help", params: { section: "de" } };
  expect(useLocaleUrl()(target, "de", true)).toBe("");
  // Not a switch: the same page in de has no URL either (its path reads as the prefix).
  expect(useLocaleUrl()(target, "de", false)).toBe("");
});
