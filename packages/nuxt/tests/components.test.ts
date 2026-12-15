import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, type Component } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { resetMocks, setRouterOverride } from "./mocks/nuxt-app";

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
        routes: ["", "/de", "/uk"].map((p) => ({
          path: `${p}/products`,
          name: p ? `products___${p.slice(1)}` : "products",
          component: {},
        })),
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

  it("warns that `to` is required when a caller omits it", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await renderLink({});

    const warnings = warnSpy.mock.calls.map((args) => String(args[0]));
    expect(warnings).toContainEqual(expect.stringContaining('Missing required prop: "to"'));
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
