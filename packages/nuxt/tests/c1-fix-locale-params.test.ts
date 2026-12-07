/**
 * Fix round S1 and S2 of lot C1-Nuxt: `useLocaleParams` belongs to the component that calls it
 * (no router hook: an aborted navigation, a `<KeepAlive>` re-activation and a persistent parent
 * keep it), and works for any page — a page off `comvi.pathnames` and an app without a map
 * merge the locale's values over the route's params and resolve through the router.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter, RouterView, type RouteRecordRaw } from "vue-router";
import { defineComponent, h, KeepAlive, nextTick, ref } from "vue";
import { mount } from "@vue/test-utils";
import { useLocaleParams } from "../src/runtime/composables/useLocaleParams";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { useLocaleHead } from "../src/runtime/composables/useLocaleHead";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import NuxtLinkLocale from "../src/runtime/components/NuxtLinkLocale";
import { mockRuntimeConfig, resetMocks, setMockRoute, setRouterOverride } from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { useState } from "#app";

const LOCALES = ["en", "de", "uk"];
/** Lot A's table without a map: `post-slug` unprefixed (en), `post-slug___de` and `___uk`. */
const ROUTES: RouteRecordRaw[] = [
  { path: "/", name: "index", component: {} },
  { path: "/post/:slug()", name: "post-slug", component: {} },
  { path: "/de/post/:slug()", name: "post-slug___de", component: {} },
  { path: "/uk/post/:slug()", name: "post-slug___uk", component: {} },
];

function at(url: string) {
  const router = createRouter({ history: createMemoryHistory(), routes: ROUTES });
  setRouterOverride(router);
  const r = router.resolve(url);
  setMockRoute({
    name: String(r.name),
    path: r.path,
    fullPath: url,
    params: r.params as never,
    matched: r.matched as never,
  });
  return router;
}

beforeEach(() => {
  resetMocks();
  setPathnames(undefined);
  mockRuntimeConfig.public.comvi.locales = LOCALES;
  mockRuntimeConfig.public.comvi.localeObjects = {};
  useState("i18n-locale", () => "en").value = "en";
});
afterEach(() => setRouterOverride(null));

describe("S2: an app without comvi.pathnames", () => {
  it("the switch, a <NuxtLinkLocale> switch link and hreflang use the locale's value", () => {
    at("/post/hello");
    useLocaleParams({ de: { slug: "hallo" } });
    expect(useSwitchLocalePath()("de")).toBe("/de/post/hallo");
    expect(useSwitchLocalePath()("uk")).toBe("/uk/post/hello");
    expect(
      mount(NuxtLinkLocale, { props: { to: "/post/hello", locale: "de" } })
        .find("a")
        .attributes("href"),
    ).toBe("/de/post/hallo");
    const head = useLocaleHead({ origin: "https://x.test" }).value as {
      link: Array<Record<string, string>>;
    };
    expect(head.link.filter((l) => l.hreflang).map((l) => [l.hreflang, l.href])).toEqual([
      ["en", "https://x.test/post/hello"],
      ["de", "https://x.test/de/post/hallo"],
      ["uk", "https://x.test/uk/post/hello"],
      ["x-default", "https://x.test/post/hello"],
    ]);
  });

  it("a <NuxtLinkLocale> switch link keeps the query and fragment of its target", () => {
    at("/post/hello?tab=reviews#last");
    useLocaleParams({ de: { slug: "hallo" } });
    const href = (to: string | Record<string, unknown>) =>
      mount(NuxtLinkLocale, { props: { to, locale: "de" } })
        .find("a")
        .attributes("href");
    expect(useSwitchLocalePath()("de")).toBe("/de/post/hallo?tab=reviews#last");
    expect(href("/post/hello?tab=reviews#last")).toBe("/de/post/hallo?tab=reviews#last");
    expect(
      href({
        name: "post-slug",
        params: { slug: "hello" },
        query: { tab: "reviews" },
        hash: "#last",
      }),
    ).toBe("/de/post/hallo?tab=reviews#last");
    expect(href({ name: "post-slug", params: { slug: "hello" } })).toBe("/de/post/hallo");
    expect(href("/post/hello")).toBe("/de/post/hallo");
    // not a switch: the path names its own page
    expect(useLocalePath()("/post/hello?tab=reviews#last", "de")).toBe(
      "/de/post/hello?tab=reviews#last",
    );
  });

  it("a switch link: a hash written without `#` is the fragment", () => {
    at("/post/hello");
    useLocaleParams({ de: { slug: "hallo" } });
    const href = (to: Record<string, unknown>) =>
      mount(NuxtLinkLocale, { props: { to, locale: "de" } })
        .find("a")
        .attributes("href");
    const post = { name: "post-slug", params: { slug: "hello" } };
    expect(href({ ...post, hash: "last" })).toBe("/de/post/hallo#last");
    expect(href({ ...post, query: { t: "1" }, hash: "last" })).toBe("/de/post/hallo?t=1#last");
  });

  it("a named switch link to a page with no route in that locale is the inert link", () => {
    at("/post/hello");
    useLocaleParams({ de: { slug: "hallo" } });
    const post = { name: "post-slug", params: { slug: "hello" } };
    // a route another module added after comvi: no `post-slug___de`
    const router = createRouter({
      history: createMemoryHistory(),
      routes: ROUTES.filter((r) => r.name !== "post-slug___de"),
    });
    setRouterOverride(router);
    const link = mount(NuxtLinkLocale, { props: { to: { ...post, hash: "last" }, locale: "de" } });
    expect(link.find("a").attributes("href")).toBeUndefined();
    expect(link.find("a").attributes("aria-disabled")).toBe("true");
  });

  it("a value the page cannot use: that locale has no URL (production)", () => {
    at("/post/hello");
    useLocaleParams({ de: { slug: ".." }, uk: { slug: "pryvit" } });
    expect(useSwitchLocalePath()("de")).toBe("");
    expect(useSwitchLocalePath()("uk")).toBe("/uk/post/pryvit");
  });
});

describe("S1: the values belong to the component that set them", () => {
  it("an aborted navigation leaves them in place", async () => {
    const router = at("/post/hello");
    await router.push("/post/hello");
    useLocaleParams({ de: { slug: "hallo" } });
    router.beforeEach((to) => (to.path === "/post/other" ? false : undefined));
    await router.push("/post/other");
    expect(router.currentRoute.value.path).toBe("/post/hello");
    expect(useSwitchLocalePath()("de")).toBe("/de/post/hallo");
  });

  it("<KeepAlive>: gone while deactivated, back when activated again", async () => {
    at("/post/hello");
    const Page = defineComponent({
      setup() {
        useLocaleParams({ de: { slug: "hallo" } });
        return () => h("div");
      },
    });
    const show = ref(true);
    mount(
      defineComponent({
        setup: () => () => h(KeepAlive, null, [show.value ? h(Page) : h("span")]),
      }),
    );
    expect(useSwitchLocalePath()("de")).toBe("/de/post/hallo");
    show.value = false;
    await nextTick();
    expect(useSwitchLocalePath()("de")).toBe("/de/post/hello");
    show.value = true;
    await nextTick();
    expect(useSwitchLocalePath()("de")).toBe("/de/post/hallo");
  });

  it("a parent or a layout: a name the page on screen does not have is ignored", () => {
    at("/post/hello");
    const Layout = defineComponent({
      setup() {
        useLocaleParams({ de: { slug: "hallo", section: "x" } } as never);
        return () => h("div");
      },
    });
    mount(Layout);
    expect(useSwitchLocalePath()("de")).toBe("/de/post/hallo");
  });

  it("a layout and a page: the layout's values apply again once the page is gone", async () => {
    at("/post/hello");
    const Page = defineComponent({
      setup() {
        useLocaleParams({ de: { slug: "seite" } });
        return () => h("p");
      },
    });
    const show = ref(false);
    const Layout = defineComponent({
      setup() {
        useLocaleParams(() => ({ de: { slug: "hallo" } }));
        return () => h("div", [show.value ? h(Page) : null]);
      },
    });
    mount(Layout);
    expect(useSwitchLocalePath()("de")).toBe("/de/post/hallo");
    show.value = true;
    await nextTick();
    expect(useSwitchLocalePath()("de")).toBe("/de/post/seite");
    show.value = false;
    await nextTick();
    expect(useSwitchLocalePath()("de")).toBe("/de/post/hallo");
  });
});

describe("several callers: the page's own values win, whatever the order they were set in", () => {
  const Child = defineComponent({
    setup() {
      useLocaleParams(() => ({ de: { slug: "child" } }));
      return () => h("i");
    },
  });
  const Parent = defineComponent({
    setup() {
      useLocaleParams(() => ({ de: { slug: "parent" } }));
      return () => h("div", [h(Child)]);
    },
  });
  /** `/post/:slug` as a nested page: `Parent` the route's parent, `Child` the page itself. */
  function nested() {
    const routes: RouteRecordRaw[] = ["", "/de"].map((head) => ({
      path: `${head}/post`,
      component: Parent,
      children: [{ path: ":slug()", name: `post-slug${head && "___de"}`, component: Child }],
    }));
    const router = createRouter({ history: createMemoryHistory(), routes });
    setRouterOverride(router);
    const r = router.resolve("/post/hello");
    setMockRoute({
      name: String(r.name),
      path: r.path,
      fullPath: "/post/hello",
      params: r.params as never,
      matched: r.matched as never,
    });
  }

  it("<KeepAlive> activates the page before its parent: the page's values stay", async () => {
    nested();
    const show = ref(true);
    mount(
      defineComponent({
        setup: () => () => h(KeepAlive, null, [show.value ? h(Parent) : h("span")]),
      }),
    );
    await nextTick();
    expect(useSwitchLocalePath()("de")).toBe("/de/post/child");
    show.value = false;
    await nextTick();
    expect(useSwitchLocalePath()("de")).toBe("/de/post/hello");
    show.value = true;
    await nextTick();
    expect(useSwitchLocalePath()("de")).toBe("/de/post/child");
  });

  it("a layout part mounted after the page does not override it", async () => {
    nested();
    const late = ref(false);
    const LayoutPart = defineComponent({
      setup() {
        useLocaleParams(() => ({ de: { slug: "layout" } }));
        return () => h("b");
      },
    });
    mount(
      defineComponent({
        setup: () => () => h("div", [h(Child), late.value ? h(LayoutPart) : null]),
      }),
    );
    expect(useSwitchLocalePath()("de")).toBe("/de/post/child");
    late.value = true;
    await nextTick();
    expect(useSwitchLocalePath()("de")).toBe("/de/post/child");
  });

  it("values set outside a component rank below a layout once the page is gone", async () => {
    nested();
    // a plugin or a route middleware: no component, never released
    useLocaleParams(() => ({ de: { slug: "outside" } }));
    const show = ref(true);
    const Layout = defineComponent({
      setup() {
        useLocaleParams(() => ({ de: { slug: "layout" } }));
        return () => h("div", [show.value ? h(Child) : null]);
      },
    });
    mount(Layout);
    expect(useSwitchLocalePath()("de")).toBe("/de/post/child");
    show.value = false;
    await nextTick();
    expect(useSwitchLocalePath()("de")).toBe("/de/post/layout");
  });
});

describe("S2 in an app WITH a map: a page off the map", () => {
  it("merges over its params through the router", () => {
    at("/post/hello");
    setPathnames(
      { "/about": { de: "/ueber" } },
      {
        unprefixed: [],
        names: [
          ["post-slug", ["post-slug", "", "en"]],
          ["post-slug___de", ["post-slug", "", "de"]],
          ["post-slug___uk", ["post-slug", "", "uk"]],
        ],
      },
    );
    useLocaleParams({ de: { slug: "hallo" } });
    expect(useSwitchLocalePath()("de")).toBe("/de/post/hallo");
  });
});

describe("N4: development re-checks a ref or a getter whenever it gives new values", () => {
  it("a later misspelt name is the core's param_unknown, reported where it was given", async () => {
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    const values = ref<Record<string, Record<string, string>>>({ de: { slug: "hallo" } });
    const errors: unknown[] = [];
    const Page = defineComponent({
      setup() {
        useLocaleParams(values);
        return () => h("div");
      },
    });
    // The page itself: the route's own component (a misspelt name is its error).
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/post/:slug()", name: "post-slug", component: Page }],
    });
    setRouterOverride(router);
    const r = router.resolve("/post/hello");
    setMockRoute({
      name: "post-slug",
      path: r.path,
      fullPath: r.path,
      params: r.params as never,
      matched: r.matched as never,
    });
    // Rendered by vue-router's RouterView, as Nuxt renders a page.
    await router.push("/post/hello");
    mount(defineComponent({ setup: () => () => h(RouterView) }), {
      global: { plugins: [router], config: { errorHandler: (e) => void errors.push(e) } },
    });
    await nextTick();
    expect(errors).toEqual([]);
    values.value = { de: { slugg: "hallo" } };
    await nextTick();
    expect(errors).toEqual([expect.objectContaining({ code: "param_unknown" })]);
  });
});

describe("S1 (c): a persistent parent gives one answer per URL, whatever the way there", () => {
  it("set at /post/b, then on /post/a: the same values as set at /post/a", async () => {
    const Parent = defineComponent({
      setup() {
        useLocaleParams({ de: { slug: "teil" } });
        return () => h("div");
      },
    });
    for (const start of ["/post/a", "/post/b"]) {
      resetMocks();
      setPathnames(undefined);
      mockRuntimeConfig.public.comvi.locales = LOCALES;
      useState("i18n-locale", () => "en").value = "en";
      at(start);
      const wrapper = mount(Parent);
      at("/post/a");
      expect([start, useSwitchLocalePath()("de")]).toEqual([start, "/de/post/teil"]);
      wrapper.unmount();
    }
  });
});
