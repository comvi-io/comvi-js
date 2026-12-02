/**
 * The route table of `comvi.pathnames` (design note C.1–C.3, lot B-Nuxt items 1–3): the
 * generator against the REAL vue-router (5, the encoded record form, and 4, the readable
 * one: probe #4), rerun idempotence (F.2 #15), the name tables (C.2, F.2 #16), the module's
 * build errors (each code of its table has a fixture), the pages it lists itself (B.2,
 * F.2 #24) and the case rule (F.2 #23).
 */
import { afterAll, describe, expect, it } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import {
  createMemoryHistory as createMemoryHistory4,
  createRouter as createRouter4,
} from "vue-router-4";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  NUXT_ROUTE_ERRORS,
  checkExperimental,
  checkLayerOptions,
  checkPrefixHeads,
  checkTrust,
  checkStatic,
  pageRule,
  checkPageMeta,
  checkRequired,
  checkRouterSlash,
  generateRoutes,
  keyToRoutePath,
  parseRouteName,
  toTemplate,
  type GenerateState,
  type RouteOptions,
} from "../src/routes";
import type { PathnamesMap } from "../src/runtime/_vendor/locale-routing";

const LOCALES = ["en", "de", "uk"];

/** A page file with a `definePageMeta` route field (the `page_meta` fixture). */
const META_PAGE = join(__dirname, ".tmp-meta", "old.vue");
afterAll(() => rmSync(join(__dirname, ".tmp-meta"), { recursive: true, force: true }));
mkdirSync(join(__dirname, ".tmp-meta"), { recursive: true });
writeFileSync(
  META_PAGE,
  '<script setup>\ndefinePageMeta({ layout: "x", redirect: "/about" });\n</script>\n',
);

const MAP: PathnamesMap = {
  "/about": { de: "/ueber-uns", uk: "/про-нас" },
  "/blog/[slug]": { de: "/artikel/[slug]" },
  "/blog/new": { de: "/artikel/neu" },
  "/docs/[...path]": { de: "/doku/[...path]" },
  "/news/[id]": { de: "/neu/[id]" },
  "/news/sale": { de: "/rabatt" },
  "/team": { de: "/mannschaft" },
  "/team/[member]": { de: "/mannschaft/[member]" },
  "/shop/[...path]": { de: "/laden/[...path]" },
};

/** The pages as Nuxt's scan hands them to `extendPages` (probe #2 paths). */
const scan = (): NuxtPage[] => [
  { name: "index", path: "/", file: "/app/pages/index.vue" },
  { name: "about", path: "/about", file: "/app/pages/about.vue" },
  { name: "blog-slug", path: "/blog/:slug()", file: "/app/pages/blog/[slug].vue" },
  { name: "blog-new", path: "/blog/new", file: "/app/pages/blog/new.vue" },
  { name: "docs-path", path: "/docs/:path(.*)*", file: "/app/pages/docs/[...path].vue" },
  { name: "news-id", path: "/news/:id()", file: "/app/pages/news/[id].vue" },
  { name: "news-sale", path: "/news/sale", file: "/app/pages/news/sale.vue" },
  {
    name: "team",
    path: "/team",
    file: "/app/pages/team.vue",
    children: [{ name: "team-member", path: ":member()", file: "/app/pages/team/[member].vue" }],
  },
  { name: "shop-path", path: "/shop/:path(.*)*", file: "/app/pages/shop/[...path].vue" },
  { name: "shop-cart", path: "/shop/cart", file: "/app/pages/shop/cart.vue" },
  { name: "slug", path: "/:slug(.*)*", file: "/app/pages/[...slug].vue" },
  { name: "section-help", path: "/:section()/help", file: "/app/pages/[section]/help.vue" },
  { name: "help", path: "/help", file: "/app/pages/help.vue" },
];

const options = (o: Partial<RouteOptions> = {}): RouteOptions => ({
  pathnames: MAP,
  locales: LOCALES,
  defaultLocale: "en",
  localePrefix: "as-needed",
  ...o,
});

const generate = (o?: Partial<RouteOptions>, pages = scan(), state: GenerateState = {}) => {
  const result = generateRoutes(pages, options(o), state);
  return { pages, ...result, state };
};

/** The table as Nuxt hands it to vue-router, marked as the module's router options mark it. */
const records = (pages: NuxtPage[]): RouteRecordRaw[] =>
  pages.map(
    (p) =>
      ({
        path: p.path,
        name: p.name,
        component: {},
        meta: p.meta,
        ...(p.alias === undefined ? {} : { alias: p.alias }),
        ...(p.redirect === undefined ? {} : { redirect: p.redirect }),
        ...((p.meta?.comvi as { key?: string } | undefined)?.key ? { sensitive: true } : {}),
        ...(p.children ? { children: records(p.children) } : {}),
      }) as RouteRecordRaw,
  );

/** The matched page and its params, on vue-router 5 or 4. */
function routerOf(pages: NuxtPage[], major: 4 | 5 = 5) {
  const router: { resolve(url: string): ReturnType<ReturnType<typeof createRouter>["resolve"]> } =
    major === 5
      ? createRouter({ history: createMemoryHistory(), routes: records(pages) })
      : (createRouter4({
          history: createMemoryHistory4(),
          routes: records(pages) as never,
        }) as never);
  return (url: string) => {
    const r = router.resolve(url);
    return {
      name: r.name === undefined ? undefined : String(r.name),
      params: JSON.parse(JSON.stringify(r.params)),
      matched: r.matched.length,
    };
  };
}

describe("keyToRoutePath (the one translation into vue-router syntax)", () => {
  it.each([
    ["/blog/[slug]", false, "/blog/:slug()"],
    ["/blog/[[slug]]", false, "/blog/:slug?"],
    ["/docs/[...path]", false, "/docs/:path(.*)*"],
    ["/[...slug]", false, "/:slug([^/]+)+"],
    [
      "/[...slug]",
      true,
      "/:slug((?!(?:[eE][nN]|[dD][eE]|[uU][kK]\\)(?:/|$\\)\\)[^/]+(?:/[^/]+\\)*(?=/?$\\))+",
    ],
    ["/[[tab]]/x", true, "/:tab((?!(?:[eE][nN]|[dD][eE]|[uU][kK]\\)(?:/|$\\)\\)[^/]+)?/x"],
    ["/über-uns", false, "/%C3%BCber-uns"],
    [
      "/[section]/help",
      true,
      "/:section((?!(?:[eE][nN]|[dD][eE]|[uU][kK]\\)(?:/|$\\)\\)[^/]+)/help",
    ],
    ["/[section]/help", false, "/:section()/help"],
  ])("%s (unprefixed %s) → %s", (template, unprefixed, path) => {
    expect(keyToRoutePath(template, unprefixed, LOCALES, false)).toBe(path);
  });

  it("writes literals readable for the alias Nuxt 3.7's decoded path needs (probe #4)", () => {
    expect(keyToRoutePath("/über-uns", false, LOCALES, true)).toBe("/über-uns");
  });

  it("toTemplate reads Nuxt's paths back, and nothing it cannot read", () => {
    expect(toTemplate("/blog/:slug()")).toBe("/blog/[slug]");
    expect(toTemplate("/b/:x?")).toBe("/b/[[x]]");
    expect(toTemplate("/a/:x(.*)*")).toBe("/a/[...x]");
    expect(toTemplate("/%C3%BCber-uns")).toBe("/über-uns");
    expect(toTemplate("/users-:group()")).toBeUndefined();
    expect(toTemplate("/:id(\\d+)")).toBeUndefined();
  });
});

describe("the route table (C.1–C.3)", () => {
  it("as-needed: the default locale unprefixed, the others prefixed, every record marked", () => {
    const { pages } = generate();
    const byName = Object.fromEntries(pages.map((p) => [p.name, p]));
    expect(byName["about"]!.path).toBe("/about");
    expect(byName["about___de"]!.path).toBe("/de/ueber-uns");
    expect(byName["about___uk"]!.path).toBe("/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81");
    expect(byName["blog-slug___de"]!.path).toBe("/de/artikel/:slug()");
    expect(byName["docs-path___de"]!.path).toBe("/de/doku/:path(.*)*");
    // A root catch-all matches at least one segment (`rootTail`).
    expect(byName["slug"]!.path).toBe(
      "/:slug((?!(?:[eE][nN]|[dD][eE]|[uU][kK]\\)(?:/|$\\)\\)[^/]+(?:/[^/]+\\)*(?=/?$\\))+",
    );
    expect(byName["slug___de"]!.path).toBe("/de/:slug([^/]+)+");
    // The first parameter of an unprefixed record is never a locale code.
    expect(byName["section-help"]!.path).toBe(
      "/:section((?!(?:[eE][nN]|[dD][eE]|[uU][kK]\\)(?:/|$\\)\\)[^/]+)/help",
    );
    expect(byName["section-help___de"]!.path).toBe("/de/:section()/help");
    // Child paths are absolute; a nested page inherits nothing.
    expect(byName["team___de"]!.children!.map((c: NuxtPage) => c.path)).toEqual([
      "/de/mannschaft/:member()",
    ]);
    for (const page of pages)
      expect(page.meta?.comvi).toMatchObject({ locale: expect.any(String) });
    expect(byName["blog-slug___de"]!.meta!.comvi).toEqual({
      src: "/blog/:slug()",
      locale: "de",
      key: "/blog/[slug]",
    });
    expect(byName["index___de"]!.meta!.comvi).toEqual({ src: "/", locale: "de" });
  });

  it("always: every locale prefixed, no source record left", () => {
    const { pages } = generate({ localePrefix: "always" });
    expect(pages.filter((p) => !/^\/(en|de|uk)(\/|$)/.test(p.path))).toEqual([]);
    expect(pages.find((p) => p.name === "about___en")!.path).toBe("/en/about");
  });

  // Nuxt 3.10.1, 3.21.11, 4.6.2 and 4.7.1 serialize a page's path, props, name, meta, alias and
  // redirect only (`normalizeRoutes`): a page's own `sensitive` never reaches vue-router. The
  // router options file marks every record whose `meta.comvi.key` is set; the pages carry none.
  it("generated pages carry no `sensitive` key: the router options mark them by meta.comvi.key", () => {
    const { pages } = generate();
    const all = (list: NuxtPage[]): NuxtPage[] =>
      list.flatMap((p) => [p, ...all(p.children ?? [])]);
    expect(all(pages).filter((p) => "sensitive" in p)).toEqual([]);
  });

  it("registers the map's records and the pages it lists case-sensitive, and only those", () => {
    const { pages } = generate();
    const sensitive = (name: string) =>
      !!(pages.find((p) => p.name === name)!.meta?.comvi as { key?: string } | undefined)?.key;
    expect(sensitive("blog-new___de")).toBe(true);
    expect(sensitive("shop-cart___de")).toBe(true); // listed: overlaps /shop/[...path]
    expect(sensitive("slug___de")).toBe(true); // listed: the root catch-all overlaps all
    expect(sensitive("index___de")).toBe(false);
  });

  describe.each([5, 4] as const)("on vue-router %d", (major) => {
    const resolve = routerOf(generate().pages, major);

    it.each([
      ["/de/artikel/neu", "blog-new___de", {}],
      // F.2 #23: the map's records are case-sensitive.
      ["/de/artikel/NEU", "blog-slug___de", { slug: "NEU" }],
      ["/de/artikel/hello", "blog-slug___de", { slug: "hello" }],
      ["/de/ueber-uns", "about___de", {}],
      ["/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81", "about___uk", {}],
      // The decoded form, as Nuxt 3.7.0 hands it to vue-router: the readable alias. (A
      // lower-case escape is redirected by the middleware: middleware tests.)
      ["/uk/про-нас", "about___uk", {}],
      ["/de/doku/a/b", "docs-path___de", { path: ["a", "b"] }],
      ["/de/rabatt", "news-sale___de", {}],
      ["/de/neu/7", "news-id___de", { id: "7" }],
      // F.2 #24: the root catch-all outside the map beside translated routes.
      ["/de/x/y", "slug___de", { slug: ["x", "y"] }],
      ["/x/y", "slug", { slug: ["x", "y"] }],
      // only the FIRST segment of the unprefixed catch-all is kept off locale codes
      ["/x/de/y", "slug", { slug: ["x", "de", "y"] }],
      ["/x/y/", "slug", { slug: ["x", "y"] }],
      ["/de", "index___de", {}],
      // fix round A3: an empty tail is the index page's, with or without the slash
      ["/de/", "index___de", {}],
      ["/", "index", {}],
      ["/de/shop/cart", "shop-cart___de", {}],
      ["/de/laden/cart", "shop-path___de", { path: ["cart"] }],
      // The first parameter of an unprefixed record never takes a locale prefix.
      ["/de/help", "help___de", {}],
      ["/x/help", "section-help", { section: "x" }],
      ["/docs/help", "docs-path", { path: ["help"] }],
    ])("%s → %s", (url, name, params) => {
      const r = resolve(url);
      expect({ name: r.name, params: r.params }).toEqual({ name, params });
    });

    it("the first parameter of an unprefixed record does not take a locale prefix", () => {
      const only = routerOf(
        generate({ pathnames: { "/about": { de: "/ueber-uns" } } }, [
          { name: "index", path: "/" },
          { name: "about", path: "/about" },
          { name: "section-help", path: "/:section()/help" },
        ]).pages,
        major,
      );
      expect(only("/de/help").name).toBeUndefined();
      expect(only("/docs/help").name).toBe("section-help");
    });

    it("an empty catch-all tail: the page with no segments", () => {
      expect(resolve("/de/doku").name).toBe("docs-path___de");
    });

    it("a nested child keeps its parent and its own absolute record", () => {
      expect(resolve("/de/mannschaft/anna")).toEqual({
        name: "team-member___de",
        params: { member: "anna" },
        matched: 2,
      });
    });

    it("a page outside the map keeps vue-router's default case rule (named difference, C.6)", () => {
      // /help overlaps nothing literal-sensitive of its own: it is listed only through the
      // root catch-all, so it is case-sensitive here; an unlisted page is not.
      const plain = routerOf(
        generate({ pathnames: { "/about": { de: "/ueber-uns" } } }, [
          { name: "index", path: "/" },
          { name: "about", path: "/about" },
          { name: "help", path: "/help" },
        ]).pages,
        major,
      );
      expect(plain("/de/HELP").name).toBe("help___de");
      expect(plain("/de/UEBER-UNS").name).toBeUndefined();
    });
  });
});

describe("extendPages reruns (F.2 #15)", () => {
  const snapshot = (pages: NuxtPage[]) => JSON.parse(JSON.stringify(pages));

  it("a second pass over the generated table gives the same tree and the same names", () => {
    const state: GenerateState = {};
    const first = generate(undefined, scan(), state);
    const tree = snapshot(first.pages);
    const second = generateRoutes(first.pages, options(), state);
    expect(snapshot(first.pages)).toEqual(tree);
    expect(second.tables).toEqual(first.tables);
    expect(second.map).toEqual(first.map);
  });

  it("adding a page: a fresh scan and a pass over the generated table agree", () => {
    const extra: NuxtPage = { name: "imprint", path: "/imprint", file: "/app/pages/imprint.vue" };
    const fresh = generate(undefined, [...scan(), extra]);
    const state: GenerateState = {};
    const first = generate(undefined, scan(), state);
    first.pages.push({ ...extra });
    const rerun = generateRoutes(first.pages, options(), state);
    expect(snapshot(first.pages)).toEqual(snapshot(fresh.pages));
    expect(rerun.tables).toEqual(fresh.tables);
    const resolve = routerOf(first.pages);
    expect(resolve("/de/imprint").name).toBe("imprint___de");
    expect(resolve("/de/artikel/x").name).toBe("blog-slug___de");
  });

  it("never mutates a source record", () => {
    const pages = scan();
    const before = snapshot(pages);
    const sources = pages.slice();
    generate(undefined, pages);
    expect(snapshot(sources)).toEqual(before);
  });
});

describe("aliases and redirects", () => {
  it("clones each alias (string, array, relative) through the same function", () => {
    const { pages } = generate(undefined, [
      { name: "index", path: "/" },
      { name: "about", path: "/about", alias: ["/about-us", "/legacy-about"] },
      { name: "team-x", path: "/team/:member()" },
      {
        name: "team",
        path: "/team",
        children: [{ name: "team-member", path: ":member()", alias: "m/:member()" }],
      },
      { name: "blog-slug", path: "/blog/:slug()" },
      { name: "blog-new", path: "/blog/new" },
      { name: "docs-path", path: "/docs/:path(.*)*" },
      { name: "news-id", path: "/news/:id()" },
      { name: "news-sale", path: "/news/sale" },
      { name: "shop-path", path: "/shop/:path(.*)*" },
    ]);
    const byName = Object.fromEntries(pages.map((p) => [p.name, p]));
    expect(byName["about___de"]!.alias).toEqual(["/de/about-us", "/de/legacy-about"]);
    expect(byName["about"]!.alias).toEqual(["/about-us", "/legacy-about"]);
    expect(byName["team___de"]!.children![0]!.alias).toBe("/de/team/m/:member()");
    expect(byName["about___uk"]!.alias).toEqual([
      "/uk/про-нас",
      "/uk/about-us",
      "/uk/legacy-about",
    ]);
  });

  it("redirects by kind: a path through the map, a name to the clone, the rest unchanged", () => {
    // A function redirect (from `definePageMeta`) is not in NuxtPage's type.
    const fn = (() => "/x") as unknown as string;
    const { pages } = generate(undefined, [
      ...scan(),
      { name: "old-about", path: "/old-about", redirect: "/about?x=1#h" },
      { name: "old-blog", path: "/old-blog", redirect: { path: "/blog/hello", query: { a: "b" } } },
      { name: "old-team", path: "/old-team", redirect: { name: "team" } },
      { name: "old-ext", path: "/old-ext", redirect: "https://example.com/about" },
      { name: "old-fn", path: "/old-fn", redirect: fn },
      { name: "old-unknown", path: "/old-unknown", redirect: { name: "nope" } },
    ]);
    const byName = Object.fromEntries(pages.map((p) => [p.name, p]));
    expect(byName["old-about___de"]!.redirect).toBe("/de/ueber-uns?x=1#h");
    expect(byName["old-about"]!.redirect).toBe("/about?x=1#h");
    expect(byName["old-blog___de"]!.redirect).toEqual({
      path: "/de/artikel/hello",
      query: { a: "b" },
    });
    expect(byName["old-team___de"]!.redirect).toEqual({ name: "team___de" });
    expect(byName["old-team"]!.redirect).toEqual({ name: "team" });
    expect(byName["old-ext___de"]!.redirect).toBe("https://example.com/about");
    expect(byName["old-fn___de"]!.redirect).toBe(fn);
    expect(byName["old-unknown___de"]!.redirect).toEqual({ name: "nope" });
  });
});

describe("route names (C.2, F.2 #16)", () => {
  it("parseRouteName reads from the end: three forms and a source name containing ___", () => {
    expect(parseRouteName("about", LOCALES)).toEqual({ source: "about", unprefixed: false });
    expect(parseRouteName("about___de", LOCALES)).toEqual({
      source: "about",
      locale: "de",
      unprefixed: false,
    });
    expect(parseRouteName("about___de___default", LOCALES)).toEqual({
      source: "about",
      locale: "de",
      unprefixed: true,
    });
    expect(parseRouteName("a___b___de", LOCALES)).toEqual({
      source: "a___b",
      locale: "de",
      unprefixed: false,
    });
    expect(parseRouteName("a___b", LOCALES)).toEqual({ source: "a___b", unprefixed: false });
  });

  it("the table: route name → [source, key, locale] (one table: the inverse is derived)", () => {
    const names = new Map(generate().tables.names);
    expect(names.get("blog-slug___de")).toEqual(["blog-slug", "/blog/[slug]", "de"]);
    expect(names.get("blog-slug")).toEqual(["blog-slug", "/blog/[slug]", "en"]);
    expect(names.get("help___de")).toEqual(["help", "/help", "de"]);
    expect(names.get("index___de")).toEqual(["index", "", "de"]);
    expect(names.get("team-member___uk")).toEqual(["team-member", "/team/[member]", "uk"]);
  });
});

describe("the module's build errors: every code has a fixture", () => {
  const fixtures: Record<keyof typeof NUXT_ROUTE_ERRORS, () => unknown> = {
    missing_page: () => generate({ pathnames: { ...MAP, "/imprint": { de: "/impressum" } } }),
    name_suffix: () =>
      generate(undefined, [
        ...scan(),
        { name: "promo___de", path: "/promo", file: "/app/pages/promo.vue" },
      ]),
    duplicate_name: () =>
      generate(undefined, [
        ...scan(),
        { name: "p-id", path: "/p/:id()", file: "/app/pages/p/[id].vue" },
        { name: "p-id", path: "/p/:id?", file: "/app/pages/p/[[id]].vue" },
      ]),
    alias_overlap: () =>
      generate(undefined, [
        ...scan().filter((p) => p.name !== "slug"),
        { name: "info", path: "/info", alias: "/blog/sale", file: "/app/pages/info.vue" },
      ]),
    listed_page: () =>
      generate(undefined, [
        ...scan(),
        { name: "p-slug", path: "/blog/:other()", file: "/app/pages/blog/[other].vue" },
      ]),
    alias_locale: () =>
      generate(undefined, [...scan(), { name: "imp", path: "/imprint", alias: "/de/impressum" }]),
    unsupported_page: () =>
      generate(undefined, [
        ...scan(),
        { name: "blog-post-id", path: "/blog/post-:id()", file: "/app/pages/blog/post-[id].vue" },
      ]),
    root_optional: () =>
      generate(undefined, [
        ...scan().filter((p) => p.name !== "slug"),
        { name: "x", path: "/:x?", file: "/app/pages/[[x]].vue" },
      ]),
    page_meta: () => checkPageMeta([{ name: "old", path: "/old", file: META_PAGE }]),
    early404: () => checkExperimental({ early404: true }),
    // 5.3 (lot C1): the team page has a child; `false` cannot take the parent's record away.
    false_nested: () => generate({ pathnames: { ...MAP, "/team": false } }),
    // 5.7 (lot D2): a strict router matches no URL with a slash to a record without one.
    slash_strict: () => checkRouterSlash(true, { options: { strict: true } }),
    // 5.10 (lot D2): a list from two layers would be one neither layer wrote.
    // S2: a page whose path begins with a locale's prefix (a code here)
    prefix_page: () =>
      generate(undefined, [
        ...scan(),
        { name: "de-x", path: "/de/x", file: "/app/pages/de/x.vue" },
      ]),
    prefix_reserved: () => checkPrefixHeads([], ["en", "api"]),
    trust_without_domains: () => checkTrust(true, undefined),
    locale_page: () =>
      generate(undefined, [
        ...scan(),
        { name: "x", path: "/x/:locale()", file: "/app/pages/x/[locale].vue" },
      ]),
    domain_shared_render: () =>
      checkStatic(
        { routeRules: { "/about": { swr: 60 } } },
        [{ domain: "a.test", defaultLocale: "en", locales: ["en"] }],
        pageRule(["/about"], ["en"]),
      ),
    no_locales: () => checkRequired({ locales: [], defaultLocale: "en" }),
    no_default_locale: () => checkRequired({ locales: ["en"] }),
    layer_merge: () =>
      checkLayerOptions([
        { cwd: "/app", config: { comvi: { locales: ["en"] } } },
        { cwd: "/base", config: { comvi: { locales: ["de"] } } },
      ]),
  };

  it.each(Object.keys(NUXT_ROUTE_ERRORS) as (keyof typeof NUXT_ROUTE_ERRORS)[])("%s", (code) => {
    let thrown: (Error & { code?: string }) | undefined;
    try {
      fixtures[code]();
    } catch (error) {
      thrown = error as Error & { code?: string };
    }
    expect(thrown?.code).toBe(code);
    expect(thrown?.message).toMatch(/^\[@comvi\/nuxt\] /);
  });

  it("messages name the page and the fix", () => {
    expect(fixtures.missing_page).toThrow(
      '[@comvi/nuxt] `comvi.pathnames["/imprint"]` names no page of the app: add the page, or remove the key from `comvi.pathnames`.',
    );
    expect(fixtures.name_suffix).toThrow(
      '[@comvi/nuxt] The route name "promo___de" of `pages/promo.vue` ends in a locale suffix the module reserves for its own routes: rename it with `definePageMeta({ name })` so that it does not end in "___<locale>" or "___default".',
    );
    expect(fixtures.duplicate_name).toThrow(
      '[@comvi/nuxt] The route name "p-id" of `pages/p/[[id]].vue` has the same route name as another page (`pages/p/[id].vue`): give one of them its own name with `definePageMeta({ name })`.',
    );
    expect(fixtures.alias_overlap).toThrow(
      '[@comvi/nuxt] The alias "/blog/sale" of `pages/info.vue` is an alias that matches the URLs of `comvi.pathnames`: in some locale that URL is a page of `comvi.pathnames` (or another locale\'s path of one). Give the alias a path no page of the map answers.',
    );
    expect(fixtures.unsupported_page).toThrow(
      '[@comvi/nuxt] `pages/blog/post-[id].vue` ("/blog/post-:id()") has a path the module cannot read as a template, beside `comvi.pathnames` (`comvi.pathnames["/blog/[slug]"]` matches the same URLs): rename the page to whole-segment parameters (`[id].vue`), or give it a path the map does not match.',
    );
    expect(fixtures.root_optional).toThrow(
      '[@comvi/nuxt] `pages/[[x]].vue` ("/[[x]]") is a root optional segment beside `comvi.pathnames`: it would also answer the index page\'s URL. Write `[x].vue`.',
    );
    expect(fixtures.page_meta).toThrow("(`redirect`) sets a route field in `definePageMeta`");
    expect(fixtures.listed_page).toThrow(
      /^\[@comvi\/nuxt\] `pages\/blog\/\[other\]\.vue` \("\/blog\/\[other\]"\) is outside `comvi\.pathnames` and overlaps the map, so the module lists it, and the map then fails: `comvi\.pathnames\["\/blog\/\[other\]"\]` matches the same URLs as another page with the same rank/,
    );
  });

  it("a name suffix of a CHILD is found too", () => {
    expect(() =>
      generate(undefined, [
        ...scan(),
        { name: "x", path: "/x", children: [{ name: "x-y___default", path: "y" }] },
      ]),
    ).toThrow('The route name "x-y___default" of a page ends in a locale suffix');
  });
});
