/**
 * Review R1/CRITIC: the README's `useLocaleParams` example, run as written (the test reads the
 * README's code block, not a copy). On the German page the English switch must carry the English
 * slug: by the README's own rule a locale the values do not give keeps the slug on screen.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, expect, it } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import { useLocaleParams } from "../src/runtime/composables/useLocaleParams";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { generateRoutes } from "../src/routes";
import { mockRuntimeConfig, resetMocks, setMockRoute, setRouterOverride } from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { useState } from "#app";

const README = readFileSync(resolve(__dirname, "../REFERENCE.md"), "utf8");
const block = /```vue title="app\/pages\/blog\/\[slug\]\.vue"\n([\s\S]*?)```/.exec(README)![1]!;
const script = /<script setup lang="ts">([\s\S]*?)<\/script>/.exec(block)![1]!;

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = ["en", "de", "uk"];
  mockRuntimeConfig.public.comvi.localeObjects = {};
});

it("the README's example: every locale's switch names that locale's slug", () => {
  const pages: NuxtPage[] = [
    { name: "index", path: "/" },
    { name: "blog-slug", path: "/blog/:slug()" },
  ];
  const { map, tables } = generateRoutes(
    pages,
    { pathnames: {}, locales: ["en", "de", "uk"], defaultLocale: "en", localePrefix: "as-needed" },
    {},
  );
  setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: pages.map((p) => ({ path: p.path, name: p.name, component: {} })) as RouteRecordRaw[],
  });
  setRouterOverride(router);
  let given: Record<string, { slug: string }> = {};
  // The README's script, run with the module's composable (its `slugs` are what the CMS returns).
  new Function("useLocaleParams", script)((v: typeof given) => {
    given = v;
  });
  // The German page, in German.
  const de = router.resolve(`/de/blog/${given.de!.slug}`);
  setMockRoute({
    name: String(de.name),
    path: de.path,
    fullPath: de.fullPath,
    params: de.params as never,
  });
  useState("i18n-locale", () => "de").value = "de";
  useLocaleParams(given);
  for (const locale of ["en", "uk"]) {
    expect(given[locale], `the example gives ${locale}`).toBeDefined();
    const url = useSwitchLocalePath()(locale);
    expect(url).toContain(given[locale]!.slug);
    expect(url).not.toContain(given.de!.slug);
  }
});
