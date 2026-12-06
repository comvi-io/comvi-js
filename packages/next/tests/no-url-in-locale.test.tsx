/**
 * Core round 3, the contract rule: a page's URL in locale L exists only when that URL, read
 * in L, is the same page with the same parameters. With `/blog/[slug]` → de `/artikel/[slug]`
 * and `/news` → de `/artikel/neu`, the blog page with slug `neu` has no German URL
 * (`/artikel/neu` is `/news`): hreflang and canonical omit `de`, `getPathname` returns `""`,
 * a switch to `de` is inert (design note D.6: a plain `<a>` without `href`, `aria-disabled`,
 * no router call, no cookie), and a request for its German canonical path goes to `/news`.
 */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen } from "@testing-library/react";
import { NextRequest } from "next/server";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { createGetPathname, defineRouting, getAlternates } from "../src/index";
import { Link, useLocalizedRouter } from "../src/navigation";
import type { RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: react.forwardRef(function NextLinkStub(
      { href, children, ...rest }: { href: string; children?: React.ReactNode },
      ref: React.Ref<HTMLAnchorElement>,
    ) {
      return react.createElement("a", { "data-next-link": "", href, ...rest, ref }, children);
    }),
  };
});
const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/blog/neu", useRouter: () => router }));

const MAP: RoutingConfig = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" }, "/news": { de: "/artikel/neu" } },
};

beforeEach(() => {
  for (const f of Object.values(router)) f.mockClear();
  document.cookie = "comvi_locale=en; path=/";
});
afterEach(() => vi.restoreAllMocks());

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    {children}
  </I18nProvider>
);

describe("the blog page with slug neu has no German URL", () => {
  it("getAlternates omits de; canonical and the other locales stay", () => {
    expect(getAlternates(defineRouting(MAP), { locale: "en", href: "/blog/neu" })).toStrictEqual({
      canonical: "/blog/neu",
      languages: { en: "/blog/neu", fr: "/fr/blog/neu", "x-default": "/blog/neu" },
    });
  });

  it("getAlternates in de itself: no canonical, {}", () => {
    expect(getAlternates(defineRouting(MAP), { locale: "de", href: "/blog/neu" })).toStrictEqual(
      {},
    );
  });

  it('getPathname returns "" for de, the URL for the others', () => {
    const getPathname = createGetPathname(defineRouting(MAP));
    expect(getPathname({ locale: "de", href: "/blog/neu" })).toBe("");
    expect(getPathname({ locale: "de", href: "/blog/alt" })).toBe("/de/artikel/alt");
    expect(getPathname({ locale: "fr", href: "/blog/neu" })).toBe("/fr/blog/neu");
  });

  it("<Link locale='de'>: an inert plain <a> (no href, aria-disabled), a development warning once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onClick = vi.fn();
    const ui = (
      <Link href="/blog/neu" locale="de" className="c" data-testid="sw" onClick={onClick}>
        Deutsch
      </Link>
    );
    const { rerender } = render(ui, { wrapper });
    rerender(ui);
    const a = screen.getByTestId("sw");
    expect(a.tagName).toBe("A");
    expect(a.hasAttribute("href")).toBe(false);
    expect(a.hasAttribute("data-next-link")).toBe(false);
    expect(a.getAttribute("role")).toBe("link");
    expect(a.getAttribute("aria-disabled")).toBe("true");
    expect(a.hasAttribute("data-comvi-disabled")).toBe(true);
    expect(a.className).toBe("c");
    expect(a.textContent).toBe("Deutsch");
    act(() => a.click());
    expect(onClick).not.toHaveBeenCalled();
    expect(document.cookie).toContain("comvi_locale=en");
    expect(warn).toHaveBeenCalledTimes(1);
    // the page is named by its key in the map, never by the href (which may carry a query)
    expect(warn.mock.calls[0]![0]).toContain('has no URL in "de"');
    expect(warn.mock.calls[0]![0]).not.toContain("/blog/neu");
  });

  it("push, replace and prefetch to de: no router call, no cookie write", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = renderHook(() => useLocalizedRouter(), { wrapper }).result.current;
    r.push("/blog/neu", { locale: "de" });
    r.replace("/blog/neu", { locale: "de" });
    r.prefetch("/blog/neu", { locale: "de" });
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.prefetch).not.toHaveBeenCalled();
    expect(document.cookie).toContain("comvi_locale=en");
    r.push("/blog/neu", { locale: "fr" });
    expect(router.push).toHaveBeenCalledWith("/fr/blog/neu", {});
  });

  it("a request for its German canonical path goes to /news's German URL", () => {
    const response = createMiddleware(MAP)(new NextRequest("https://example.com/de/blog/neu"));
    expect(new URL(response.headers.get("location")!).pathname).toBe("/de/artikel/neu");
  });
});
