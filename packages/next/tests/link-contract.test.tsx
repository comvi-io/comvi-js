/**
 * The 0.8 href contract of `<Link>`, the router and `getPathname` (next-intl's): a key of
 * `pathnames` (or a path without a locale prefix), or `{ pathname, params, query, hash }`;
 * anything else goes to Next as written. Each change against 0.7 is written down here as the
 * intended behaviour (the production-only ones in `tests/prod/link-contract.test.ts`), and so
 * is the `javascript:` filter: React 19 renders such an href as its own blocking sentinel
 * (`javascript:throw new Error('React has blocked a javascript: URL …')`), an href all the
 * same, so `<Link>` renders the inert link instead.
 */
import React from "react";
import { act, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { formatUrl } from "next/dist/shared/lib/router/utils/format-url.js";
import type { BrowserTable } from "@comvi/locale-routing";
import { payloadFor } from "./helpers/payload";
import { switchLocalePath, urlOf } from "./helpers/table";
import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { Link, useLocalizedRouter } from "../src/navigation";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { formatUrlObject } from "../src/routing/utils";
import type { Table } from "../src/routing/core";
import type { RoutingConfig } from "../src/routing/types";

// Next's `<Link>` as it writes `href`: a string as given, an object through its `formatUrl`.
vi.mock("next/link", async () => {
  const react = await import("react");
  const { formatUrl: format } = await import("next/dist/shared/lib/router/utils/format-url.js");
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
        { href: typeof href === "string" ? href : format(href as never), ...rest },
        children,
      ),
  };
});
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));

const CONFIG: RoutingConfig = {
  locales: ["en", "de"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  pathnames: { "/about": { de: "/ueber-uns" }, "/blog/[slug]": { de: "/artikel/[slug]" } },
};
const routing = defineRouting(CONFIG);
const getPathname = createGetPathname(routing);
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("en")} routing={CONFIG}>
    {children}
  </I18nProvider>
);
const rendered = (href: unknown, locale?: string) => {
  const { unmount } = render(
    <Link href={href as never} locale={locale} data-testid="l">
      x
    </Link>,
    { wrapper },
  );
  const a = screen.getByTestId("l");
  const value = a.getAttribute("href");
  unmount();
  return value;
};

describe("the contract", () => {
  it("a key is the page's URL in the locale, its query and hash kept", () => {
    expect(urlOf(routing, "/about?x=1#h", "de")).toBe("/de/ueber-uns?x=1#h");
  });

  it("a template is the key with its params, the query and hash Next's", () => {
    const href = { pathname: "/blog/[slug]", params: { slug: "hallo welt" }, query: { a: "1" } };

    expect(rendered(href, "de")).toBe("/de/artikel/hallo%20welt?a=1");
  });

  it("a concrete path a key's pattern matches is that page", () => {
    expect(urlOf(routing, "/blog/hello", "de")).toBe("/de/artikel/hello");
  });
});

describe("0.8 changes against 0.7, each the intended behaviour", () => {
  it("1. a path written with a locale's prefix goes as written (0.7: the prefix stripped, the page read)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(urlOf(routing, "/de/ueber-uns", "en")).toBe("/de/ueber-uns");
    expect(urlOf(routing, "/de", "en")).toBe("/de");
    expect(warn.mock.calls[0]![0]).toContain('"/de/ueber-uns" starts with the prefix of "de"');
  });

  it("1. the prefix of the link's own locale: as written, no warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(urlOf(routing, "/de/ueber-uns", "de")).toBe("/de/ueber-uns");
    expect(warn).not.toHaveBeenCalled();
  });

  it("2. another locale's slug is no key: prefixed as written (0.7: read as its page)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(urlOf(routing, "/ueber-uns", "de")).toBe("/de/ueber-uns");
    expect(urlOf(routing, "/ueber-uns", "en")).toBe("/ueber-uns");
    expect(warn.mock.calls[0]![0]).toContain('"/ueber-uns" is the "de" path of the page "/about"');
  });

  it("5. an object's query is Next's: a space is +, an undefined value is empty (0.7: %20, left out)", () => {
    const href = { pathname: "/about", query: { q: "a b", u: undefined } };

    expect(urlOf(routing, href as never, "de")).toBe("/de/ueber-uns?q=a+b&u=");
    expect(rendered(href, "de")).toBe("/de/ueber-uns?q=a+b&u=");
  });

  it("6. a ? or # in an object's pathname is path text, encoded (0.7: a suffix)", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(urlOf(routing, { pathname: "/about?x=1#h" }, "de")).toBe("/de/about%3Fx=1%23h");
  });

  it("7. an href that does not start with / goes as written, a backslash first too (0.7: cleaned)", () => {
    expect(urlOf(routing, "\\about", "de")).toBe("\\about");
    expect(urlOf(null, "about", "de")).toBe("about");
  });

  it("7. a path that is not clean is cleaned and prefixed, never read as a key (0.7: then mapped)", () => {
    expect(urlOf(routing, "/x/../about", "de")).toBe("/de/about");
    expect(urlOf(routing, "/de/..//evil.com", "de")).toBe("/de/evil.com");
  });

  it("8. a javascript: href has no URL, a string as an object (0.7: a string went to Next)", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(urlOf(routing, "javascript:alert(1)", "de")).toBe("");
    expect(getPathname({ locale: "de", href: "javascript:alert(1)" })).toBe("");
    expect(urlOf(routing, { protocol: "javascript:", pathname: "alert(1)" }, "de")).toBe("");
  });

  it("9. a switch URL handed to <Link locale> goes as it is (0.7: read again, another URL or none)", () => {
    const de = switchLocalePath(routing, "/about", "en", "de");

    expect(de).toBe("/de/ueber-uns");
    expect(rendered(de, "de")).toBe("/de/ueber-uns");
  });
});

describe("a javascript: href never becomes a rendered href", () => {
  it.each([
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    " \u0000javascript:alert(1)",
    "java\tscript:alert(1)",
    "jav\nascript:alert(1)",
  ])("<Link href=%j>: the inert link, a development warning without the value", (href) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onClick = vi.fn();
    render(
      <Link href={href} data-testid="l" onClick={onClick}>
        x
      </Link>,
      { wrapper },
    );
    const a = screen.getByTestId("l");

    act(() => a.click());

    expect(a.hasAttribute("href")).toBe(false);
    expect(a.getAttribute("aria-disabled")).toBe("true");
    expect(onClick).not.toHaveBeenCalled();
    expect(warn.mock.calls.flat().join("\n")).not.toContain("alert");
  });

  it("an object whose protocol is javascript: is the inert link", () => {
    expect(rendered({ protocol: "javascript:", pathname: "alert(1)" })).toBeNull();
  });

  it("the router does not navigate to one", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    router.push.mockClear();
    const r = renderHook(() => useLocalizedRouter(), { wrapper }).result.current;

    r.push("javascript:alert(1)");

    expect(router.push).not.toHaveBeenCalled();
  });

  it("a data: URL is a dangerous scheme too: the inert link", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(rendered("data:text/html,x")).toBeNull();
  });

  it("a mailto: URL goes to Next as written", () => {
    expect(rendered("mailto:team@example.org")).toBe("mailto:team@example.org");
  });
});

describe("the producers that need a string write what Next's link writes", () => {
  it.each([
    { pathname: "/a", query: { q: "a b", list: ["1", "2"], n: 0, t: true, u: undefined } },
    { pathname: "/a?x#y", search: "?s=1", hash: "h" },
    { protocol: "https", hostname: "::1", port: 3000, pathname: "x", auth: "u:p" },
    { protocol: "mailto:", pathname: "a@b.c" },
    { host: "example.org", pathname: "/p", query: "a=1" },
    { hostname: "h", auth: ":a:b", pathname: "/" },
    { pathname: "/", search: "#a#b" },
    { pathname: "/", search: "?a#b#c" },
  ])("formatUrlObject(%j) is Next's formatUrl", (o) => {
    expect(formatUrlObject(o as never)).toBe(formatUrl(o as never));
  });
});

describe("the table the browser reads is the engine's", () => {
  it("the core's Table and the engine's BrowserTable are one type (both ways)", () => {
    const engine = { P: {}, B: 1 } as BrowserTable;
    const core: Table = engine;
    const back: BrowserTable = core;

    expect(back).toBe(engine);
  });
});
