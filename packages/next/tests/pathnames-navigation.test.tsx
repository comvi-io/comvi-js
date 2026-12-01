/**
 * Lot B-Next item 3: navigation with `[param]` pathnames. Table D.7 of the design note
 * (current locale `de`, default `en`, `as-needed`) is the list: `<Link>`, the router's
 * `push`/`replace`/`prefetch`, `getPathname` and `usePathname` all localize through one
 * helper; an object href keeps its `query` and `hash`; an external href is returned as it
 * is; a bracketed href (a template with `params`) is lot C1 and throws `later` until then.
 */
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";

import { I18nProvider } from "../src/client/I18nProvider";
import {
  createGetPathname,
  defineRouting,
  Link,
  useLocalizedRouter,
  usePathname,
} from "../src/index";
import type { RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: react.forwardRef(function NextLinkStub(
      {
        href,
        prefetch,
        children,
        ...rest
      }: { href: unknown; prefetch?: unknown; children?: React.ReactNode },
      ref: React.Ref<HTMLAnchorElement>,
    ) {
      return react.createElement(
        "a",
        {
          "data-testid": "next-link",
          "data-href": JSON.stringify(href),
          "data-prefetch": JSON.stringify(prefetch ?? null),
          ...rest,
          ref,
        },
        children,
      );
    }),
  };
});

const nav = vi.hoisted(() => ({
  pathname: "/" as string,
  router: {
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => nav.router,
}));

beforeEach(() => {
  for (const method of Object.values(nav.router)) method.mockClear();
  document.cookie = "comvi_locale=; max-age=0; path=/";
});

const ROUTING: RoutingConfig = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  pathnames: {
    "/about": { de: "/ueber-uns", fr: "/a-propos" },
    "/blog/[slug]": { de: "/artikel/[slug]", fr: "/article/[slug]" },
    "/docs/[...path]": { de: "/doku/[...path]" },
    "/news/[id]": { de: "/neu/[id]" },
    "/news/sale": { de: "/rabatt" },
    // `/info` is a de slug of one page and the fr slug of another (D.7 row 4).
    "/company": { de: "/info" },
    "/info-page": { fr: "/info" },
  },
};

const wrapper =
  (locale = "de") =>
  ({ children }: { children: React.ReactNode }) => (
    <I18nProvider payload={payloadFor(locale)} routing={ROUTING}>
      {children}
    </I18nProvider>
  );

const linkHref = (element: React.ReactElement, locale = "de") => {
  const { unmount } = render(element, { wrapper: wrapper(locale) });
  const anchor = screen.getByTestId("next-link");
  const result = {
    href: JSON.parse(anchor.dataset.href!) as unknown,
    prefetch: JSON.parse(anchor.dataset.prefetch!) as unknown,
    anchor,
  };
  return { ...result, unmount };
};

describe("D.7: <Link> (current locale de, default en, as-needed)", () => {
  it.each([
    ["/about", "/de/ueber-uns"],
    ["/blog/hello", "/de/artikel/hello"],
    ["/docs/a/b", "/de/doku/a/b"],
    ["/news/7", "/de/neu/7"],
    // The canonical owner: `/news/sale` is its own page, not the news item `sale`.
    ["/news/sale", "/de/rabatt"],
    // A literal slug of exactly one page, in any locale, is that page.
    ["/a-propos", "/de/ueber-uns"],
    // `/info` belongs to two pages in two locales: as written, only prefixed.
    ["/info", "/de/info"],
    // Off the map: as written.
    ["/contact", "/de/contact"],
    ["/blog/hello?tab=1#top", "/de/artikel/hello?tab=1#top"],
    ["/blog/a%2Fb", "/de/artikel/a%2Fb"],
    ["/blog/%C3%BC", "/de/artikel/%C3%BC"],
  ])("href %j -> %j", (href, expected) => {
    expect(linkHref(<Link href={href}>x</Link>).href).toBe(expected);
  });

  it("<Link href='/ueber-uns' locale='fr'>: /fr/a-propos, a switch: not prefetched, the click records fr", () => {
    const { href, prefetch, anchor } = linkHref(
      <Link href="/ueber-uns" locale="fr">
        x
      </Link>,
    );
    expect(href).toBe("/fr/a-propos");
    expect(prefetch).toBe(false);
    act(() => anchor.click());
    expect(document.cookie).toContain("comvi_locale=fr");
  });

  it("<Link href='/about' locale='en'>: /en/about (the middleware redirects to /about)", () => {
    expect(
      linkHref(
        <Link href="/about" locale="en">
          x
        </Link>,
      ).href,
    ).toBe("/en/about");
  });

  it("<Link href='/blog/hello' locale='en'>: the switch is prefixed, the key as the en path", () => {
    expect(
      linkHref(
        <Link href="/artikel/hello" locale="en">
          x
        </Link>,
      ).href,
    ).toBe("/en/artikel/hello");
  });

  it("an object href keeps its query and hash, the pathname localized", () => {
    const query = { a: "1" };
    expect(
      linkHref(<Link href={{ pathname: "/blog/hello", query, hash: "top" }}>x</Link>).href,
    ).toEqual({
      pathname: "/de/artikel/hello",
      query,
      hash: "top",
    });
  });

  it.each([
    "https://example.org/blog/hello",
    "//example.org/blog/hello",
    "mailto:a@b.c",
    "#top",
    "?q=1",
  ])("an external or fragment href %j is returned unchanged", (href) => {
    expect(linkHref(<Link href={href}>x</Link>).href).toBe(href);
  });

  it("SSR markup equals the client's href (one helper, no browser state)", async () => {
    const { renderToString } = await import("react-dom/server");
    const html = renderToString(
      <I18nProvider payload={payloadFor("de")} routing={ROUTING}>
        <Link href="/blog/hello">x</Link>
      </I18nProvider>,
    );
    expect(html).toContain(JSON.stringify("/de/artikel/hello").replace(/"/g, "&quot;"));
  });
});

describe("D.7: the router", () => {
  const router = () =>
    renderHook(() => useLocalizedRouter(), { wrapper: wrapper("de") }).result.current;

  it("push, replace and prefetch localize the pathnames", () => {
    const r = router();
    r.push("/blog/hello?x=1");
    r.replace("/news/sale");
    r.prefetch("/docs/a/b");
    expect(nav.router.push).toHaveBeenCalledWith("/de/artikel/hello?x=1", {});
    expect(nav.router.replace).toHaveBeenCalledWith("/de/rabatt", {});
    expect(nav.router.prefetch).toHaveBeenCalledWith("/de/doku/a/b", {});
  });

  it("push with another locale: the switch URL, prefixed, of that locale's slug", () => {
    router().push("/blog/hello", { locale: "fr" });
    expect(nav.router.push).toHaveBeenCalledWith("/fr/article/hello", {});
  });
});

describe("D.7: usePathname returns the canonical path with concrete values", () => {
  it.each([
    ["/de/artikel/hello", "/blog/hello"],
    ["/de/doku/a/b", "/docs/a/b"],
    ["/de/rabatt", "/news/sale"],
    ["/de/neu/7", "/news/7"],
    ["/de/ueber-uns", "/about"],
    ["/de/contact", "/contact"],
  ])("on %s: %s", (pathname, expected) => {
    nav.pathname = pathname;
    expect(renderHook(() => usePathname(), { wrapper: wrapper("de") }).result.current).toBe(
      expected,
    );
  });
});

describe("D.7: getPathname", () => {
  const getPathname = createGetPathname(defineRouting(ROUTING));

  it.each([
    ["de", "/blog/hello", "/de/artikel/hello"],
    ["en", "/blog/hello", "/blog/hello"],
    ["fr", "/blog/hello", "/fr/article/hello"],
    ["de", "/news/sale", "/de/rabatt"],
    ["de", "/about?x=1#y", "/de/ueber-uns?x=1#y"],
    ["de", "https://example.org/x", "https://example.org/x"],
  ])("{ locale: %j, href: %j } -> %j", (locale, href, expected) => {
    expect(getPathname({ locale, href })).toBe(expected);
  });
});

describe("a bracketed href is lot C1 (a template with params): it throws later until then", () => {
  it.each(["/blog/[slug]", "/docs/[...path]"])("%s", (href) => {
    const getPathname = createGetPathname(defineRouting(ROUTING));
    expect(() => getPathname({ locale: "de", href })).toThrow(
      "is not available yet: it arrives in a later 0.8 release",
    );
    expect(() => render(<Link href={href}>x</Link>, { wrapper: wrapper() })).toThrow(
      "is not available yet",
    );
    expect(() => render(<Link href={{ pathname: href }}>x</Link>, { wrapper: wrapper() })).toThrow(
      "is not available yet",
    );
  });
});
