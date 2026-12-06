/**
 * A dangerous protocol (`javascript:`, `vbscript:`, `data:`) in the URL an href would navigate
 * to is never rendered or dispatched: a string href, an object whose `pathname` alone makes that
 * URL (no protocol, no host: Next formats it as written), an object's `href` field, and an
 * object whose protocol is not http(s). `<Link>` renders the inert link; `push`, `replace` and
 * `prefetch` do nothing (no router call, no `location.assign`); `getPathname` returns `""`.
 */
import React from "react";
import { render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { payloadFor } from "./helpers/payload";
import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { Link, useLocalizedRouter } from "../src/navigation";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import type { Href, RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  const { formatUrl } = await import("next/dist/shared/lib/router/utils/format-url.js");
  return {
    default: ({
      href,
      children,
      prefetch: _prefetch,
      ...rest
    }: {
      href: unknown;
      prefetch?: unknown;
      children?: React.ReactNode;
    }) =>
      react.createElement(
        "a",
        { href: typeof href === "string" ? href : formatUrl(href as never), ...rest },
        children,
      ),
  };
});
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));

const MAP: RoutingConfig = { locales: ["en", "de"], defaultLocale: "en" };
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    {children}
  </I18nProvider>
);

const DANGEROUS: [string, Href][] = [
  ["a javascript: string", "javascript:alert(1)"],
  ["a javascript: string with a leading space and a tab inside", " java\tscript:alert(1)"],
  ["a vbscript: string", "VBScript:msgbox(1)"],
  ["a data: string", "data:text/html,<script>alert(1)</script>"],
  ["an object whose pathname is a javascript: URL", { pathname: "javascript:alert(1)" }],
  ["an object whose pathname is a spaced JavaScript: URL", { pathname: "  JavaScript:alert(1)" }],
  ["an object whose pathname is a data: URL", { pathname: "data:text/html,x" }],
  [
    "an object whose query follows a javascript: pathname",
    {
      pathname: "javascript:alert(1)",
      query: { a: "1" },
    },
  ],
  ["an object whose href field is a javascript: URL", { href: "javascript:alert(1)" } as Href],
  // `slashes` without an origin formats as `//javascript:…`, which hides the scheme until the
  // flag is dropped: the URL checked is the effective one, after every normalisation
  [
    "an object with slashes whose pathname is a javascript: URL",
    { pathname: "javascript:alert(1)", slashes: true } as Href,
  ],
  [
    "an object with slashes whose pathname is a spaced data: URL",
    { pathname: " data:text/html,x", slashes: true } as Href,
  ],
  [
    "an object with slashes whose pathname is a vbscript: URL and a query",
    { pathname: "vbscript:msgbox(1)", slashes: true, query: { a: "1" } } as Href,
  ],
];

describe("a dangerous protocol in the effective URL", () => {
  it.each(DANGEROUS)("<Link>: %s → the inert link", (_, href) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    render(
      <Link href={href} data-testid="l">
        x
      </Link>,
      { wrapper },
    );

    const a = screen.getByTestId("l");
    expect(a.hasAttribute("href")).toBe(false);
    expect(a.getAttribute("aria-disabled")).toBe("true");
  });

  it.each(DANGEROUS)("push, replace and prefetch: %s → nothing dispatched", (_, href) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const replace = vi.spyOn(window.location, "replace").mockImplementation(() => {});
    const { result } = renderHook(() => useLocalizedRouter(), { wrapper });

    result.current.push(href);
    result.current.replace(href);
    result.current.prefetch(href);
    result.current.push(href, { locale: "de" });

    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.prefetch).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it.each(DANGEROUS)('getPathname: %s → no URL ("")', (_, href) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const getPathname = createGetPathname(defineRouting(MAP));

    const url = getPathname({ href, locale: "de" });

    expect(url).toBe("");
  });

  it("a safe string with javascript: later in it is a path, prefixed", () => {
    const getPathname = createGetPathname(defineRouting(MAP));

    const url = getPathname({ href: "/search?q=javascript:x", locale: "de" });

    expect(url).toBe("/de/search?q=javascript:x");
  });
});

/**
 * An href without an origin that a browser reads as `//host` (protocol-relative): a URL parser
 * drops leading C0 controls and spaces, ignores tabs and newlines, and reads `\` as `/`. Such an
 * href is a path of this app, cleaned to one local path; only a string written `//host` is the
 * external URL of the contract. An object without `protocol`, `host` or `hostname` is never
 * external, whatever its `pathname` or `slashes`.
 */
const OFF_ORIGIN: [string, Href, string, string][] = [
  // name, href, URL in "en" (unprefixed), URL in "de"
  ["a string of two backslashes", "\\\\evil.com", "/evil.com", "/de/evil.com"],
  ["a string of a backslash and a slash", "\\/evil.com", "/evil.com", "/de/evil.com"],
  ["a string with a leading space", " //evil.com", "/evil.com", "/de/evil.com"],
  ["a string with a leading tab and backslashes", "\t\\\\evil.com", "/evil.com", "/de/evil.com"],
  // the tab and the later backslash are text after the first segment (`cleanPath`)
  [
    "a string with a tab between the backslashes",
    "\\\t\\evil.com",
    "/%09%5Cevil.com",
    "/de/%09%5Cevil.com",
  ],
  ["a string of two backslashes, a query", "\\\\evil.com?a=1", "/evil.com?a=1", "/de/evil.com?a=1"],
  ["an object whose pathname is //host", { pathname: "//evil.com" }, "/evil.com", "/de/evil.com"],
  [
    "an object whose pathname is \\\\host",
    { pathname: "\\\\evil.com" },
    "/evil.com",
    "/de/evil.com",
  ],
  [
    "an object whose pathname has a leading space",
    { pathname: " //evil.com" },
    "/evil.com",
    "/de/evil.com",
  ],
  [
    "an object whose pathname is //host, a query",
    { pathname: "//evil.com", query: { a: "1" } },
    "/evil.com?a=1",
    "/de/evil.com?a=1",
  ],
  [
    "an object with slashes and no origin",
    { pathname: "/about", slashes: true } as Href,
    "/about",
    "/de/about",
  ],
];

describe("an origin-less href a browser reads as //host → one local path", () => {
  it.each(OFF_ORIGIN)("<Link>: %s → the local path", (_, href, en) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    render(
      <Link href={href} data-testid="l">
        x
      </Link>,
      { wrapper },
    );

    expect(screen.getByTestId("l").getAttribute("href")).toBe(en);
  });

  it.each(OFF_ORIGIN)("push and replace: %s → the local path", (_, href, en) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    router.push.mockClear();
    router.replace.mockClear();
    const { result } = renderHook(() => useLocalizedRouter(), { wrapper });

    result.current.push(href);
    result.current.replace(href);

    expect(router.push.mock.calls.map((c) => c[0])).toEqual([en]);
    expect(router.replace.mock.calls.map((c) => c[0])).toEqual([en]);
  });

  it.each(OFF_ORIGIN)(
    'getPathname: %s, locale "de" → the prefixed local path',
    (_, href, _en, de) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const getPathname = createGetPathname(defineRouting(MAP));

      const url = getPathname({ href, locale: "de" });

      expect(url).toBe(de);
    },
  );

  it("a string written //host is the external URL of the contract, as written", () => {
    const getPathname = createGetPathname(defineRouting(MAP));

    const url = getPathname({ href: "//cdn.example.com/x", locale: "de" });

    expect(url).toBe("//cdn.example.com/x");
  });
});
