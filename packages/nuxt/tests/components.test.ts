import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, type Component } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { mockRuntimeConfig, resetMocks, setRouterOverride, useState } from "./mocks/nuxt-app";

// The link's URL is the module's own (`useLocaleUrl`, not a stand-in): a real router with the
// clones the module makes for `products` (review R3 finding 16).

/** Mounts a component into a detached host and returns the rendered anchor. */
async function renderLink(props: Record<string, unknown>): Promise<HTMLAnchorElement> {
  const component = (await import("../src/runtime/components/NuxtLinkLocale")).default as Component;
  const host = document.createElement("div");
  createApp(component, props).mount(host);

  const anchor = host.querySelector("a");
  expect(anchor).not.toBeNull();
  return anchor as HTMLAnchorElement;
}

describe("T component", () => {
  it("is @comvi/vue's own <T>, re-exported as it is: @comvi/vue's tests cover it (the contracts/icu-grammar.json row `a<br>b` included)", async () => {
    const mod = await import("../src/runtime/components/T");
    const { T: VueT } = await import("@comvi/vue");

    expect(mod.T).toBe(VueT);
    expect(mod.default).toBe(VueT);
  });
});

describe("NuxtLinkLocale component", () => {
  beforeEach(() => {
    resetMocks();
    setRouterOverride(
      createRouter({
        history: createMemoryHistory(),
        routes: [
          ...["", "/de", "/uk"].map((p) => ({
            path: `${p}/products`,
            name: p ? `products___${p.slice(1)}` : "products",
            component: {},
          })),
          { path: "/:slug(.*)*", name: "slug", component: {} },
        ],
      }),
    );
  });

  it("is a valid Vue component named NuxtLinkLocale", async () => {
    const mod = await import("../src/runtime/components/NuxtLinkLocale");
    const component = mod.default;

    expect(component.name).toBe("NuxtLinkLocale");
  });

  // Two rows of one behaviour: the `locale` prop is what picks the prefix.
  it("builds localized path and forwards attributes to NuxtLink", async () => {
    const german = await renderLink({
      to: "/about",
      locale: "de",
      target: "_blank",
      rel: "noreferrer",
    });
    const ukrainian = await renderLink({ to: "/about", locale: "uk", target: "_blank" });

    expect(german.getAttribute("href")).toBe("/de/about");
    expect(german.getAttribute("target")).toBe("_blank");
    expect(german.getAttribute("rel")).toBe("noreferrer");

    expect(ukrainian.getAttribute("href")).toBe("/uk/about");
  });

  it("uses current locale when no explicit locale prop is provided", async () => {
    const anchor = await renderLink({ to: "/contact", locale: undefined });

    expect(anchor.getAttribute("href")).toBe("/contact");
  });

  it("neither `to` nor `href` → an inert link and a warning in development", async () => {
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const anchor = await renderLink({});

    expect(anchor.hasAttribute("href")).toBe(false);
    expect(anchor.getAttribute("aria-disabled")).toBe("true");
    expect(warn.mock.calls.flat().join("\n")).toContain("needs a `to` (or `href`)");
    warn.mockClear();
    await renderLink({ to: "" }); // a helper's answer, not a mistake
    vi.stubGlobal("__COMVI_TEST_DEV__", false);
    await renderLink({});
    expect(warn).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("`href` is `to`: localized, a route object too; `to` wins over it", async () => {
    const hrefOf = async (props: Record<string, unknown>) =>
      (await renderLink({ locale: "de", ...props })).getAttribute("href");

    expect(await hrefOf({ href: "/about" })).toBe("/de/about");
    expect(await hrefOf({ href: { name: "products", query: { a: "1" } } })).toBe(
      "/de/products?a=1",
    );
    expect(await hrefOf({ to: "/about", href: "/contact" })).toBe("/de/about");
    expect(await hrefOf({ href: "" })).toBeNull();
    // as in NuxtLink: an empty `to` leaves the link to `href`
    expect(await hrefOf({ to: "", href: "/contact" })).toBe("/de/contact");
    expect(await hrefOf({ to: "" })).toBeNull();
    expect(await hrefOf({ to: { path: "" } })).toBeNull();
    expect(await hrefOf({ to: { path: "" }, external: true })).toBeNull();
    expect(await hrefOf({ href: null })).toBeNull();
  });

  it.each([[{ to: "/about", href: "/contact" }, "`href` is ignored"]])(
    "%o → a warning in development",
    async (props, text) => {
      vi.stubGlobal("__COMVI_TEST_DEV__", true);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      await renderLink(props);
      expect(warn.mock.calls.flat().join("\n")).toContain(text);
      warn.mockClear();
      vi.stubGlobal("__COMVI_TEST_DEV__", false);
      await renderLink(props);

      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
      vi.unstubAllGlobals();
    },
  );

  describe("`external`", () => {
    /** The props NuxtLink gets, and what the link renders, from a template. */
    async function template(source: string) {
      const { compile } = await import("@vue/compiler-dom");
      const Vue = await import("vue");
      const { NuxtLink } = await import("./mocks/nuxt-components");
      const component = (await import("../src/runtime/components/NuxtLinkLocale")).default;
      const setup = vi.spyOn(
        NuxtLink as { setup: (props: object, ctx: object) => unknown },
        "setup",
      );
      const render = new Function("Vue", compile(source, { mode: "function" }).code)(Vue);
      const host = document.createElement("div");
      const app = createApp({ render });
      app.component("NuxtLinkLocale", component);
      app.mount(host);
      const [props, ctx] = setup.mock.calls[0] ?? [];
      setup.mockRestore();
      return {
        href: host.querySelector("a")!.getAttribute("href"),
        given: { ...props, ...(ctx as { attrs?: object })?.attrs } as Record<string, unknown>,
      };
    }

    it.each([
      ['<NuxtLinkLocale to="/file.pdf" external />', "/file.pdf", true],
      ['<NuxtLinkLocale to="/file.pdf" :external="true" />', "/file.pdf", true],
      ['<NuxtLinkLocale href="/file.pdf" external />', "/file.pdf", true],
      // a language switch that loads the document
      ['<NuxtLinkLocale to="/about" locale="de" external />', "/de/about", true],
      ['<NuxtLinkLocale to="/file.pdf" locale="de" :external="false" />', "/de/file.pdf", false],
      ['<NuxtLinkLocale to="/file.pdf" locale="de" />', "/de/file.pdf", false],
      ['<NuxtLinkLocale to="https://x.test/a" locale="de" />', "https://x.test/a", true],
    ])("on a Ukrainian page %s → %s", async (source, href, external) => {
      useState("i18n-locale").value = "uk";
      const link = await template(source);

      expect(link.href).toBe(href);
      expect(link.given.to).toBe(href);
      expect(link.given.external).toBe(external);
    });

    it("a route named without its path is a page of the app: localized, loaded as a document", async () => {
      // as the module names them under `always`: no record has the page's own name
      setRouterOverride(
        createRouter({
          history: createMemoryHistory(),
          routes: ["en", "de"].map((l) => ({
            path: `/${l}/products`,
            name: `products___${l}`,
            component: {},
          })),
        }),
      );
      mockRuntimeConfig.public.comvi.localePrefix = "always";
      useState("i18n-locale").value = "de";

      const { given } = await template(
        `<NuxtLinkLocale :to="{ name: 'products', query: { a: '1' } }" external />`,
      );

      expect([given.to, given.external]).toEqual(["/de/products?a=1", true]);
    });

    it("a route whose parameters make another origin stays on this site", async () => {
      const to = (slug: string) => `{ name: 'slug', params: { slug: ['${slug}', 'evil.test'] } }`;
      const hrefs = [];
      for (const slug of ["", "a"])
        hrefs.push((await template(`<NuxtLinkLocale :to="${to(slug)}" external />`)).given.to);

      expect(hrefs).toEqual(["/evil.test", "/a/evil.test"]);
    });

    it.each([
      ["{ path: '/file.pdf', query: { a: '1' }, hash: '#p2' }", "/file.pdf?a=1#p2"],
      ["{ path: './/file.pdf' }", ".//file.pdf"],
      // a hash without its `#`, which NuxtLink would write into the path
      ["{ path: 'javascript', hash: ':alert(1)' }", "javascript#:alert(1)"],
      ["{ path: '/', hash: '/evil.test' }", "/#/evil.test"],
      ["{ path: '/?', hash: '/evil.test' }", "/?#/evil.test"],
      ["{ path: 'javascript?', hash: ':alert(1)' }", "javascript?#:alert(1)"],
    ])("a route object with a path is written as its checked URL: %s → %s", async (to, href) => {
      const link = await template(`<NuxtLinkLocale :to="${to}" external />`);
      expect([link.href, link.given.to]).toEqual([href, href]);
    });

    it.each(["'javascript:alert(1)'", "{ path: 'javascript:alert(1)' }", "' //evil.test'", "''"])(
      "a target with no URL stays an inert link: %s",
      async (to) => {
        expect((await template(`<NuxtLinkLocale :to="${to}" external />`)).href).toBeNull();
      },
    );
  });

  it("handles route object in the to prop", async () => {
    const routeObj = { name: "products", query: { sort: "asc" } };

    const anchor = await renderLink({ to: routeObj, locale: "uk", class: "nav-link" });

    expect(anchor.getAttribute("href")).toBe("/uk/products?sort=asc");
    expect(anchor.getAttribute("class")).toBe("nav-link");
  });

  it("renders the NuxtLink that #components resolves to, so an app's own NuxtLink override applies", async () => {
    vi.resetModules();
    vi.doMock("#components", async () => {
      const { defineComponent, h } = await import("vue");
      return {
        NuxtLink: defineComponent({
          props: { to: { type: [String, Object], required: true } },
          setup: (props) => () => h("a", { href: String(props.to), "data-app-link": "" }),
        }),
      };
    });

    try {
      const anchor = await renderLink({ to: "/products", locale: "de" });

      expect(anchor.hasAttribute("data-app-link")).toBe(true);
      expect(anchor.getAttribute("href")).toBe("/de/products");
    } finally {
      vi.doUnmock("#components");
      vi.resetModules();
    }
  });
});
