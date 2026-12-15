/**
 * `useLocaleParams(value)` (routing contract 5.2, lot C1): a page sets its parameter values per
 * locale (`{ de: { slug: "hallo" } }`); the switch (`useSwitchLocalePath()`), a
 * `<NuxtLinkLocale locale>` switch link to the page and `useLocaleHead` read them through the
 * core's `pageUrl` / `alternatesOf` with `values`. Bound to the page that set them: never
 * applied to another page, gone once the app navigates away; kept on the Nuxt app, which is one
 * per request on the server.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import { mount } from "@vue/test-utils";
import { effectScope, h, nextTick, ref } from "vue";
import { useLocaleParams } from "../src/runtime/composables/useLocaleParams";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import { useLocaleHead } from "../src/runtime/composables/useLocaleHead";
import NuxtLinkLocale from "../src/runtime/components/NuxtLinkLocale";
import { generateRoutes } from "../src/routes";
import type { PathnamesMap } from "../src/runtime/_vendor/locale-routing";
import {
  mockRuntimeConfig,
  resetMocks,
  setMockRoute,
  setRouterOverride,
  useNuxtApp,
  callNuxtHook,
} from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { useState } from "#app";

const LOCALES = ["en", "de", "uk"];
const MAP: PathnamesMap = {
  "/blog/[slug]": { de: "/artikel/[slug]" },
  "/shop/[section]/[item]": { de: "/laden/[section]/[item]" },
};
const PAGES = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "blog-slug", path: "/blog/:slug()" },
  { name: "shop-section-item", path: "/shop/:section()/:item()" },
];

function on(url: string) {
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
  const r = router.resolve(url);
  setMockRoute({ name: String(r.name), path: r.path, fullPath: url, params: r.params as never });
  return router;
}

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = LOCALES;
  mockRuntimeConfig.public.comvi.localeObjects = {};
  useState("i18n-locale", () => "en").value = "en";
});
afterEach(() => setRouterOverride(null));

describe("useLocaleParams", () => {
  it("the switch goes to the translated slug; the locale on screen keeps its own", () => {
    on("/blog/hello");
    useLocaleParams({ de: { slug: "hallo" } });
    expect(useSwitchLocalePath()("de")).toBe("/de/artikel/hallo");
    expect(useSwitchLocalePath()("uk")).toBe("/uk/blog/hello");
    expect(useSwitchLocalePath()("en")).toBe("/blog/hello");
  });

  it("merged by name: a parameter the locale does not give keeps its value", () => {
    on("/shop/tools/hammer");
    useLocaleParams({ de: { item: "hammer-de" } });
    expect(useSwitchLocalePath()("de")).toBe("/de/laden/tools/hammer-de");
  });

  it("a ref or a getter: read when the link is made", () => {
    on("/blog/hello");
    const slug = ref("hallo");
    useLocaleParams(() => ({ de: { slug: slug.value } }));
    expect(useSwitchLocalePath()("de")).toBe("/de/artikel/hallo");
    slug.value = "servus";
    expect(useSwitchLocalePath()("de")).toBe("/de/artikel/servus");
  });

  it("hreflang and canonical name each locale's own slug", () => {
    on("/blog/hello");
    useLocaleParams({ de: { slug: "hallo" } });
    const head = useLocaleHead({ origin: "https://x.test" }).value as {
      link: Array<Record<string, string>>;
    };
    expect(head.link.filter((l) => l.hreflang).map((l) => [l.hreflang, l.href])).toEqual([
      ["en", "https://x.test/blog/hello"],
      ["de", "https://x.test/de/artikel/hallo"],
      ["uk", "https://x.test/uk/blog/hello"],
      ["x-default", "https://x.test/blog/hello"],
    ]);
  });

  it("<NuxtLinkLocale locale> to the page on screen uses them; a link to another page does not", () => {
    on("/blog/hello");
    useLocaleParams({ de: { slug: "hallo" } });
    const href = (to: unknown) =>
      mount(NuxtLinkLocale, { props: { to: to as string, locale: "de" } })
        .find("a")
        .attributes("href");
    expect(href({ name: "blog-slug", params: { slug: "hello" } })).toBe("/de/artikel/hallo");
    expect(href("/blog/hello")).toBe("/de/artikel/hallo");
    expect(href("/blog/other")).toBe("/de/artikel/other");
    // A plain path in the locale on screen is not a switch and is not the values' business.
    expect(useLocalePath()("/blog/hello")).toBe("/blog/hello");
  });

  it("bound to the page that set them: another page never gets them", () => {
    on("/blog/hello");
    useLocaleParams({ de: { slug: "hallo" } });
    on("/blog/other");
    expect(useSwitchLocalePath()("de")).toBe("/de/artikel/other");
  });

  it("gone with the component that set them (fix S1): a plain value is not brought back by its URL", () => {
    on("/blog/hello");
    const scope = effectScope();
    scope.run(() => useLocaleParams({ de: { slug: "hallo" } }));
    expect(useSwitchLocalePath()("de")).toBe("/de/artikel/hallo");
    scope.stop();
    expect(useSwitchLocalePath()("de")).toBe("/de/artikel/hello");
  });
  it("kept on the Nuxt app (one per request on the server), not in the module", () => {
    on("/blog/hello");
    useLocaleParams({ de: { slug: "hallo" } });
    expect(Object.keys(useNuxtApp())).toContain("_comviLocaleParams");
    resetMocks();
    on("/blog/hello");
    useState("i18n-locale", () => "en").value = "en";
    expect(useSwitchLocalePath()("de")).toBe("/de/artikel/hello");
  });

  it("development: a bad value throws where it is given, with the core's code", () => {
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    on("/blog/hello");
    expect(() => useLocaleParams({ de: { slugg: "hallo" } } as never)).toThrow(
      expect.objectContaining({ code: "param_unknown" }),
    );
    expect(() => useLocaleParams({ de: { slug: ".." } })).toThrow(
      expect.objectContaining({ code: "param_value" }),
    );
    expect(() => useLocaleParams({ de: { slug: "" } })).toThrow(
      expect.objectContaining({ code: "param_missing" }),
    );
    // undefined keeps the value on screen
    useLocaleParams({ de: { slug: undefined } });
    expect(useSwitchLocalePath()("de")).toBe("/de/artikel/hello");
  });

  it("production: a locale whose values are unusable has no URL; the others keep theirs, nothing throws", () => {
    on("/blog/hello");
    useLocaleParams({ de: { slug: ".." }, uk: { slug: "pryvit" } });
    expect(useSwitchLocalePath()("de")).toBe("");
    expect(useSwitchLocalePath()("uk")).toBe("/uk/blog/pryvit");
    const head = useLocaleHead({ origin: "https://x.test" }).value as {
      link: Array<Record<string, string>>;
    };
    expect(head.link.filter((l) => l.hreflang).map((l) => l.hreflang)).toEqual([
      "en",
      "uk",
      "x-default",
    ]);
    useLocaleParams({ de: { slugg: "x" } } as never);
    expect(useSwitchLocalePath()("de")).toBe("");
  });

  it("post → another post by client navigation: the first post's values never reach the second", async () => {
    const router = on("/blog/hello");
    await router.push("/blog/hello");
    delete (useNuxtApp() as { _comviLocaleParams?: unknown })._comviLocaleParams;
    useLocaleParams({ de: { slug: "hallo" } });
    await router.push("/blog/other");
    setMockRoute({
      name: "blog-slug",
      path: "/blog/other",
      fullPath: "/blog/other",
      params: { slug: "other" },
    });
    expect(useSwitchLocalePath()("de")).toBe("/de/artikel/other");
  });
});

/**
 * COMVI-12: a switch in `app.vue` or a layout renders before the page's setup gives the values.
 * Once the app has rendered, the server rewrites the anchor's `href` (a `<NuxtLinkLocale>` by
 * its marker, a `useSwitchLocalePath()` URL by value) and hands the links it rewrote to the
 * browser, whose hydration makes the same link and then goes live.
 */
describe("a switch rendered before the page sets its values", () => {
  type App = { payload?: Record<string, unknown>; isHydrating?: boolean };
  const app = () => useNuxtApp() as App;
  /** On the server, at `url`. */
  function server(url: string) {
    vi.stubGlobal("__COMVI_TEST_SERVER__", true);
    on(url);
  }
  /** A server render of `html`, made before the page sets `{ de: { slug: "hallo" } }`. */
  async function render(html: () => string, teleports?: Record<string, string>) {
    app().payload = {};
    const renderResult = { html: html() };
    useLocaleParams({ de: { slug: "hallo" } });
    await callNuxtHook("app:rendered", { renderResult, ssrContext: { teleports } });
    return renderResult.html;
  }

  it("server: the layout's useSwitchLocalePath href names the translated slug; the payload carries the link", async () => {
    server("/blog/hello");
    const s = useSwitchLocalePath();

    const html = await render(
      () => `<nav><a href="${s("de")}">de</a><a href="${s("uk")}">uk</a></nav>`,
    );

    expect(html).toBe(
      '<nav><a href="/de/artikel/hallo">de</a><a href="/uk/blog/hello">uk</a></nav>',
    );
    expect(app().payload).toEqual({ comviLinks: { "/de/artikel/hello": "/de/artikel/hallo" } });
  });

  it("server: a <NuxtLinkLocale locale> is rewritten by its marker, which is removed", async () => {
    server("/blog/hello");
    const html = await render(() =>
      mount(NuxtLinkLocale, { props: { to: "/blog/hello", locale: "de" } }).html(),
    );

    expect(html).toBe('<a href="/de/artikel/hallo"></a>');
  });

  it("server: a query with & and a hash keep their place, escaped as Vue writes them", async () => {
    server("/blog/hello?a=1&b=2#top");
    const s = useSwitchLocalePath();

    const html = await render(() => `<a href="${s("de").replace("&", "&amp;")}">de</a>`);

    expect(html).toBe('<a href="/de/artikel/hallo?a=1&amp;b=2#top">de</a>');
  });

  it("server: an anchor in a teleport is rewritten too", async () => {
    server("/blog/hello");
    const teleports: Record<string, string> = {};
    const s = useSwitchLocalePath();

    await render(() => ((teleports["#modal"] = `<a href="${s("de")}">de</a>`), ""), teleports);

    expect(teleports).toEqual({ "#modal": '<a href="/de/artikel/hallo">de</a>' });
  });

  it("server: NuxtLink's trailing-slash form is rewritten in the same form", async () => {
    server("/blog/hello");
    const s = useSwitchLocalePath();

    const html = await render(() => `<a href="${s("de")}/">de</a>`);

    expect(html).toBe('<a href="/de/artikel/hallo/">de</a>');
  });

  it("server: what does not name the link as an anchor's href is left alone", async () => {
    server("/blog/hello");
    const s = useSwitchLocalePath();
    const kept = () =>
      `<span>${s("de")}</span><a data-href="${s("de")}">x</a><a href="${s("de")}-2">y</a>` +
      `<link rel="alternate" href="${s("de")}">`;

    const html = await render(kept);

    expect([html, app().payload]).toEqual([
      '<span>/de/artikel/hello</span><a data-href="/de/artikel/hello">x</a><a href="/de/artikel/hello-2">y</a>' +
        '<link rel="alternate" href="/de/artikel/hello">',
      {},
    ]);
  });

  it("server: a marked anchor matches its own link only; a hand-written anchor with the same href is left alone", async () => {
    server("/blog/hello");
    const html = await render(
      () =>
        mount(NuxtLinkLocale, { props: { to: "/blog/hello", locale: "de" } }).html() +
        '<a href="/de/artikel/hello">hand</a>',
    );

    expect(html).toBe('<a href="/de/artikel/hallo"></a><a href="/de/artikel/hello">hand</a>');
  });

  it("server: a link with no URL in the final values loses its href", async () => {
    server("/blog/hello");
    app().payload = {};
    const s = useSwitchLocalePath();
    const renderResult = {
      html:
        `<a href="${s("de")}">de</a>` +
        mount(NuxtLinkLocale, { props: { to: "/blog/hello", locale: "de" } }).html(),
    };
    useLocaleParams({ de: { slug: ".." } });

    await callNuxtHook("app:rendered", { renderResult });

    expect(renderResult.html).toBe(
      '<a>de</a><a role="link" aria-disabled="true" data-comvi-disabled=""></a>',
    );
  });

  it("server: no values, the HTML and the payload untouched", async () => {
    server("/blog/hello");
    app().payload = {};
    const renderResult = { html: `<a href="${useSwitchLocalePath()("de")}">de</a>` };

    await callNuxtHook("app:rendered", { renderResult });

    expect([renderResult.html, app().payload]).toEqual(['<a href="/de/artikel/hello">de</a>', {}]);
  });

  it("hydration: a link the server rewrote is the server's", () => {
    on("/blog/hello");
    Object.assign(useNuxtApp(), {
      isHydrating: true,
      payload: { comviLinks: { "/de/artikel/hello": "/de/artikel/hallo" } },
    });

    const href = useSwitchLocalePath()("de");

    expect(href).toBe("/de/artikel/hallo");
  });

  it("after hydration: a rendered link goes live and follows a nested value of a ref", async () => {
    on("/blog/hello");
    Object.assign(useNuxtApp(), {
      isHydrating: true,
      payload: { comviLinks: { "/de/artikel/hello": "/de/artikel/hallo" } },
    });
    const values = ref({ de: { slug: "hallo" } });
    const link = mount(NuxtLinkLocale, { props: { to: "/blog/hello", locale: "de" } });
    useLocaleParams(values);
    await callNuxtHook("app:suspense:resolve");

    // The value the server's link was made from: live now, not the server's rewrite.
    values.value.de.slug = "hello";
    await nextTick();

    expect(link.find("a").attributes("href")).toBe("/de/artikel/hello");
  });

  it("hydration of a link the server did not rewrite: as made, then the page's values (self-healing)", async () => {
    on("/blog/hello");
    Object.assign(useNuxtApp(), { isHydrating: true, payload: { comviLinks: {} } });
    const s = useSwitchLocalePath();
    const link = mount({ render: () => h("a", { href: `${s("de")}?from=layout` }) });
    const before = link.find("a").attributes("href");

    useLocaleParams({ de: { slug: "hallo" } });
    await nextTick();

    expect([before, link.find("a").attributes("href")]).toEqual([
      "/de/artikel/hello?from=layout",
      "/de/artikel/hallo?from=layout",
    ]);
  });
});

/**
 * The row Next's `getPathname` shares (`next/tests/prefixed-dynamic-href.test.ts`): a path
 * written with a locale's prefix is read in THAT locale, as the middleware reads it.
 */
describe("a prefixed dynamic href is read in its prefix's locale", () => {
  it("/de/artikel/hello in en is /blog/hello", () => {
    on("/");
    expect(useLocalePath()("/de/artikel/hello", "en")).toBe("/blog/hello");
    expect(useLocalePath()("/de/artikel/hello?x=1#h", "uk")).toBe("/uk/blog/hello?x=1#h");
  });
});
