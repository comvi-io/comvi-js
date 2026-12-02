/**
 * A nested layout keeps its index page in every mode that shares one unprefixed table between
 * several locales (`never`, domains) and under `prefix-and-default`: `pages/account.vue` +
 * `account/index.vue` + `account/settings.vue`. The table goes into a real vue-router; the
 * deepest matched record of `/account` must be the index page.
 */
import { PREFIX_AND_DEFAULT } from "./modes";
import { describe, expect, it } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import { generateRoutes, type GenerateState, type RouteOptions } from "../src/routes";
import type { DomainConfig, PathnamesMap } from "../src/runtime/_vendor/locale-routing";

const PAGES = (): NuxtPage[] => [
  { name: "index", path: "/" },
  {
    path: "/account",
    file: "account.vue",
    children: [
      { name: "account", path: "", file: "account/index.vue" },
      { name: "account-settings", path: "settings", file: "account/settings.vue" },
    ],
  },
  {
    path: "/ops",
    file: "ops.vue",
    children: [
      { name: "ops", path: "", file: "ops/index.vue" },
      { name: "ops-logs", path: "logs", file: "ops/logs.vue" },
    ],
  },
];

const MAP: PathnamesMap = {
  "/account": { de: "/konto" },
  "/account/settings": { de: "/konto/einstellungen" },
  "/ops/logs": { de: "/ops/protokolle" },
};

const DOMAINS: DomainConfig[] = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
  { domain: "b.test", defaultLocale: "de", locales: ["de", "en"] },
];

const records = (pages: NuxtPage[]): RouteRecordRaw[] =>
  pages.map(
    (p) =>
      ({
        path: p.path,
        name: p.name,
        component: { name: p.file ?? p.path },
        ...((p as { sensitive?: boolean }).sensitive ? { sensitive: true } : {}),
        ...(p.alias ? { alias: p.alias } : {}),
        ...(p.children?.length ? { children: records(p.children) } : {}),
      }) as RouteRecordRaw,
  );

const MODES: [string, Partial<RouteOptions>, string[]][] = [
  ["never", { localePrefix: "never" }, ["/account", "/konto", "/ops"]],
  [
    "domains (as-needed)",
    { localePrefix: "as-needed", domains: DOMAINS },
    ["/account", "/konto", "/ops"],
  ],
  [
    "domains (prefix-and-default)",
    { localePrefix: PREFIX_AND_DEFAULT, domains: DOMAINS },
    ["/account", "/konto", "/ops", "/de/konto", "/en/account", "/de/ops"],
  ],
  [
    "prefix-and-default",
    { localePrefix: PREFIX_AND_DEFAULT },
    ["/account", "/ops", "/de/konto", "/en/account", "/de/ops"],
  ],
  ["as-needed", { localePrefix: "as-needed" }, ["/account", "/ops", "/de/konto", "/de/ops"]],
];

function table(o: Partial<RouteOptions>, state: GenerateState = {}, pages = PAGES()) {
  const { tables } = generateRoutes(
    pages,
    { pathnames: MAP, locales: ["en", "de"], defaultLocale: "en", localePrefix: "as-needed", ...o },
    state,
  );
  return { pages, tables };
}

describe("a nested layout keeps its index page", () => {
  it.each(MODES)("%s", (_mode, o, urls) => {
    const { pages, tables } = table(o);
    const router = createRouter({ history: createMemoryHistory(), routes: records(pages) });
    for (const url of urls) {
      const matched = router.resolve(url).matched;
      const leaf = matched.at(-1)?.components?.default as { name: string } | undefined;
      expect([url, leaf?.name]).toEqual([
        url,
        url.includes("ops") ? "ops/index.vue" : "account/index.vue",
      ]);
    }
    // The index pages' names stay in the name table.
    const sources = new Set(tables.names.map(([, [s]]) => s));
    expect(sources.has("account")).toBe(true);
    expect(sources.has("ops")).toBe(true);
  });

  it("a child a development pass adds under a nested layout joins the layout, not its index page", () => {
    const state: GenerateState = {};
    const { pages } = table({ localePrefix: "never" }, state);
    for (const p of pages)
      if (p.meta?.comvi && (p.meta.comvi as { src: string }).src === "/account" && p.children)
        p.children.push({ name: "account-new", path: "new", file: "account/new.vue" });
    generateRoutes(
      pages,
      { pathnames: MAP, locales: ["en", "de"], defaultLocale: "en", localePrefix: "never" },
      state,
    );
    const router = createRouter({ history: createMemoryHistory(), routes: records(pages) });
    const matched = router.resolve("/account/new").matched;
    expect(matched.map((r) => (r.components?.default as { name: string }).name)).toEqual([
      "account.vue",
      "account/new.vue",
    ]);
    const index = pages
      .flatMap((p) => p.children ?? [])
      .filter((c) => c.file === "account/index.vue");
    expect(index.length).toBeGreaterThan(0);
    for (const c of index) expect(c.children ?? []).toEqual([]);
  });
});

describe("review R2d N5: no dead alias records in the shared unprefixed table", () => {
  it("a literal alias is registered once under never, not on every locale's clone", () => {
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      { name: "about", path: "/about", alias: "/info" },
    ];
    generateRoutes(
      pages,
      {
        pathnames: { "/about": { de: "/ueber-uns", fr: "/a-propos" } },
        locales: ["en", "de", "fr"],
        defaultLocale: "en",
        localePrefix: "never",
      },
      {},
    );
    const aliases = pages.flatMap((p) => [p.alias ?? []].flat());
    expect(aliases.filter((a) => a === "/info")).toEqual(["/info"]);
    const router = createRouter({ history: createMemoryHistory(), routes: records(pages) });
    expect(router.resolve("/info").name).toBe("about");
  });
});
