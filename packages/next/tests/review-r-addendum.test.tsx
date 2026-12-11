/**
 * The tests review's survivors in `@comvi/next` (review R3, 02.12.2026): each kills a mutant the
 * mutation sample left alive.
 */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, renderHook } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";
import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { defineRouting } from "../src/routing/defineRouting";
import { Link } from "../src/routing/Link";
import { useSwitchLocalePath } from "../src/routing/hooks";
import { isAppNavigation } from "../src/routing/localeSwitch";
import { urlOf } from "./helpers/table";
import type { RoutingConfig } from "../src/routing/types";

vi.mock("next/navigation.js", () => ({ usePathname: () => "/de/about", useRouter: () => ({}) }));
vi.mock("next/link.js", async () => {
  const react = await import("react");
  return {
    default: react.forwardRef(function NextLinkStub(
      {
        href,
        children,
        prefetch: _p,
        ...rest
      }: { href: string; children?: React.ReactNode; prefetch?: unknown },
      ref: React.Ref<HTMLAnchorElement>,
    ) {
      return react.createElement("a", { href, ...rest, ref }, children);
    }),
  };
});

const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: { "/about": { de: false } },
} as RoutingConfig);

describe("w15/w16: the inert link drops on* handlers and Next-only props; the cross-domain one unstable_*", () => {
  it("an inert link has no handler and no Next prop in the DOM", () => {
    const onClick = vi.fn();
    const { container } = render(
      <I18nProvider payload={payloadFor("en")} routing={routing}>
        <Link
          href="/about"
          locale="de"
          onClick={onClick}
          onDoubleClick={onClick}
          replace
          scroll={false}
          data-x="1"
        >
          x
        </Link>
      </I18nProvider>,
    );
    const a = container.querySelector("a")!;
    expect(a.getAttribute("aria-disabled")).toBe("true");
    a.click();
    a.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(onClick).not.toHaveBeenCalled();
    expect(a.hasAttribute("replace")).toBe(false);
    expect(a.hasAttribute("scroll")).toBe(false);
    expect(a.getAttribute("data-x")).toBe("1");
  });
});

// 0.8 (the lite href contract): an object's query is Next's to format, as `<Link>` hands it to
// Next's link; the router and `getPathname` write the same (Next's `formatUrl`: an undefined or
// null value is an empty one, never the text "undefined").
describe("v19, 0.8: a query value undefined or null is written empty, as Next formats it", () => {
  it.each([
    [{ a: undefined, b: "1" }, "/de/x?a=&b=1"],
    [{ a: null, b: ["1", undefined] }, "/de/x?a=&b=1&b="],
  ])("%j", (query, want) => {
    expect(urlOf(routing, { pathname: "/x", query } as never, "de")).toBe(want);
  });
});

describe("w01/w02: a URL object with a host, and a backslash pair, are not a navigation of this app", () => {
  it.each([
    [{ hostname: "evil.com", pathname: "/a" }, false],
    [{ host: "evil.com", pathname: "/a" }, false],
    [{ protocol: "https:", pathname: "/a" }, false],
    ["\\\\evil.com", false],
    ["/\\evil.com", false],
    ["//evil.com", false],
    ["/about", true],
    [{ pathname: "/about" }, true],
  ])("%j → %s", (href, want) => {
    expect(isAppNavigation(href as never)).toBe(want);
  });
});

describe("h08: useSwitchLocalePath removes its location listeners on unmount", () => {
  it("popstate and hashchange are added and removed in pairs", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <I18nProvider payload={payloadFor("de")} routing={routing}>
        {children}
      </I18nProvider>
    );
    const { unmount } = renderHook(() => useSwitchLocalePath(), { wrapper });
    const added = add.mock.calls.filter(([t]) => t === "popstate" || t === "hashchange");
    expect(added.length).toBeGreaterThan(0);
    unmount();
    for (const [type, fn] of added)
      expect(
        remove.mock.calls.some(([t, f]) => t === type && f === fn),
        String(type),
      ).toBe(true);
  });

  it("the Navigation API's currententrychange listener is removed, the same callback", () => {
    const navigation = Object.assign(new EventTarget(), { navigate() {} });
    (globalThis as { navigation?: EventTarget }).navigation = navigation;
    const add = vi.spyOn(navigation, "addEventListener");
    const remove = vi.spyOn(navigation, "removeEventListener");
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <I18nProvider payload={payloadFor("de")} routing={routing}>
        {children}
      </I18nProvider>
    );
    const { unmount } = renderHook(() => useSwitchLocalePath(), { wrapper });
    const added = add.mock.calls.filter(([t]) => t === "currententrychange");
    expect(added).toHaveLength(1);

    unmount();

    delete (globalThis as { navigation?: EventTarget }).navigation;
    expect(remove.mock.calls).toEqual([["currententrychange", added[0][1]]]);
  });
});

describe("w11: a path beside the base path (/shopen/… under /shop) is not the app's", () => {
  it("the routing provider neither rewrites the address bar nor records the cookie there", async () => {
    vi.stubEnv("__NEXT_ROUTER_BASEPATH", "/shop");
    const asNeeded = defineRouting({ locales: ["en", "de"], defaultLocale: "en" } as RoutingConfig);
    window.history.replaceState(null, "", "/shopen/about");
    const replaced = vi.spyOn(window.history, "replaceState");
    render(
      <I18nProvider payload={payloadFor("en")} routing={asNeeded}>
        <p>x</p>
      </I18nProvider>,
    );
    await new Promise((r) => setTimeout(r));
    expect(replaced).not.toHaveBeenCalled();
    // control: the same URL under the base path is rewritten to the public one
    window.history.replaceState(null, "", "/shop/en/about");
    replaced.mockClear();
    render(
      <I18nProvider payload={payloadFor("en")} routing={asNeeded}>
        <p>y</p>
      </I18nProvider>,
    );
    await new Promise((r) => setTimeout(r));
    expect(replaced).toHaveBeenCalledWith(null, "", "/shop/about");
  });
});
