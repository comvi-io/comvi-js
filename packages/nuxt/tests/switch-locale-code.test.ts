/**
 * A named switch keeps the locale-code rule where the public URL drops the prefix: on
 * `/de/de/help` (`/[section]/help` with section `de`, German) the switch to the default locale
 * would be `/en/de/help`, which the middleware redirects to `/de/help`, the German `/help`. The
 * route's switch has no URL there; its own locale's URL stays.
 */
import { expect, it } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import { generateRoutes } from "../src/routes";
import { setPathnames } from "./mocks/comvi-pathnames";
import { routeUrl } from "../src/runtime/routing/with-map";

it('the switch to en of /de/de/help is "" (and so is its plain URL in en); de keeps /de/de/help', () => {
  const pages: NuxtPage[] = [
    { name: "index", path: "/" },
    { name: "help", path: "/help" },
    { name: "section-help", path: "/:section()/help" },
  ];
  const o = {
    pathnames: { "/[section]/help": {} },
    locales: ["en", "de"],
    defaultLocale: "en",
    localePrefix: "as-needed" as const,
  };
  const { map, tables } = generateRoutes(pages, o, {});
  setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: pages.map(
      (p) =>
        ({
          path: p.path,
          name: p.name,
          component: {},
          ...((p.meta?.comvi as { key?: string } | undefined)?.key ? { sensitive: true } : {}),
        }) as RouteRecordRaw,
    ),
  });
  const r = router.resolve("/de/de/help");
  const config = { locales: o.locales, defaultLocale: "en", localePrefix: "as-needed" as const };
  const url = (locale: string, sw: boolean) =>
    routeUrl(r as never, r.path, locale, config as never, sw);
  expect([String(r.name), r.params, url("en", true), url("en", false), url("de", false)]).toEqual([
    "section-help___de",
    { section: "de" },
    "",
    "",
    "/de/de/help",
  ]);
});
