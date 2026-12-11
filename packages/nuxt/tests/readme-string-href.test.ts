/**
 * The README names the limit of a string path with a written locale prefix, with the values the
 * helpers really give: the prefix is dropped and the rest is read as a path, so on
 * `/[section]/help` with section `de` (under `as-needed`) the link to `en` lands on the German
 * `/help`; the switch of the route on screen reads the route and has no URL there.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, it } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import { useLocalePath, useLocaleUrl } from "../src/runtime/composables/useLocalePath";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { generateRoutes } from "../src/routes";
import { mockRuntimeConfig, resetMocks, setMockRoute, setRouterOverride } from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { useState } from "#app";

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = ["en", "de"];
  mockRuntimeConfig.public.comvi.localeObjects = {};
});

it("a string href's written prefix is dropped: the README states what each helper gives", () => {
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
      localePrefix: "as-needed",
    },
    {},
  );
  setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
  mockRuntimeConfig.public.comvi.localePrefix = "as-needed";
  const router = createRouter({
    history: createMemoryHistory(),
    routes: pages.map((p) => ({ path: p.path, name: p.name, component: {} })) as RouteRecordRaw[],
  });
  setRouterOverride(router);
  const r = router.resolve("/de/de/help");
  setMockRoute({
    name: String(r.name),
    path: r.path,
    fullPath: r.fullPath,
    params: r.params as never,
    matched: r.matched as never,
  });
  useState("i18n-locale", () => "de").value = "de";
  const got = {
    localePath: useLocalePath()("/de/de/help", "en"),
    link: useLocaleUrl()("/de/de/help", "en", true),
    switch: useSwitchLocalePath()("en"),
  };
  expect(got).toEqual({ localePath: "/de/help", link: "/en/de/help", switch: "" });
  const readme = readFileSync(join(__dirname, "../REFERENCE.md"), "utf8").replace(/\s+/g, " ");
  expect(readme).toContain('`localePath("/de/de/help", "en")` is `/de/help`');
  expect(readme).toContain(
    '`<NuxtLinkLocale to="/de/de/help" locale="en">` links to `/en/de/help`',
  );
  expect(readme).toContain('`useSwitchLocalePath()("en")` is `""`');
});
