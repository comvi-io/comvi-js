/**
 * Lot B-Next fix round: the navigation helper.
 *
 * - B1: a string href is concrete text, never a template: brackets in it are literal
 *   characters (the switcher on `/de/files/[x]`, an IPv6 URL), with and without a map.
 * - N4: `<Link>` and `getPathname` normalize an href in ONE place and agree: a leading
 *   configured locale code is stripped (documented in 0.7's CHANGELOG for link
 *   localization), dot segments are resolved before the prefix, a relative href is left to
 *   the browser (next-intl `isLocalizableHref`, next-intl@4.16.2 `src/shared/utils.tsx`).
 * - S4: another locale's PATTERN path is not read as its page (used as written) and warns in
 *   development; another locale's parameter-less slug of one page is that page.
 * - N5/N6: a query-only object href keeps the current page; an object with a host is
 *   external (its URL as Next writes it); `getAlternates` with an external or `#` href warns
 *   and returns `{}`.
 */
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { formatUrl } from "next/dist/shared/lib/router/utils/format-url.js";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { createGetPathname, defineRouting, getAlternates } from "../src/index";
import { Link, usePathname } from "../src/navigation";
import { localizeHref } from "../src/routing/utils";
import type { RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: ({ href, children }: { href: unknown; children?: React.ReactNode }) =>
      react.createElement("a", { "data-testid": "a", "data-href": JSON.stringify(href) }, children),
  };
});
const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({}),
}));

const MAP: RoutingConfig = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  pathnames: {
    "/about": { de: "/ueber-uns", fr: "/a-propos" },
    "/blog/[slug]": { de: "/artikel/[slug]", fr: "/article/[slug]" },
  },
};
const NO_MAP: RoutingConfig = { locales: ["en", "de", "fr"], defaultLocale: "en" };

const linkHref = (href: unknown, routing: RoutingConfig, locale?: string) => {
  const { unmount } = render(
    <I18nProvider payload={payloadFor("de")} routing={routing}>
      <Link href={href as string} locale={locale}>
        x
      </Link>
    </I18nProvider>,
  );
  const value = JSON.parse(screen.getByTestId("a").dataset.href!) as unknown;
  unmount();
  return value;
};

afterEach(() => vi.restoreAllMocks());

describe("B1: a string href is never a template", () => {
  it.each([
    ["with a map", MAP],
    ["without a map", NO_MAP],
  ])("%s: the switcher on /de/files/[x] renders the en link", (_name, routing) => {
    nav.pathname = "/de/files/[x]";
    function Switcher() {
      const pathname = usePathname();
      return (
        <Link href={pathname} locale="en">
          en
        </Link>
      );
    }
    render(
      <I18nProvider payload={payloadFor("de")} routing={routing}>
        <Switcher />
      </I18nProvider>,
    );
    expect(JSON.parse(screen.getByTestId("a").dataset.href!)).toBe("/en/files/[x]");
  });

  it.each([MAP, NO_MAP])(
    "getPathname: brackets are literal text, an IPv6 URL is external",
    (routing) => {
      const getPathname = createGetPathname(defineRouting(routing));
      expect(getPathname({ locale: "de", href: "/files/[x]" })).toBe("/de/files/[x]");
      expect(getPathname({ locale: "de", href: "http://[::1]:3000/x" })).toBe(
        "http://[::1]:3000/x",
      );
      expect(localizeHref("http://[::1]:3000/x", "de", defineRouting(routing))).toBe(
        "http://[::1]:3000/x",
      );
    },
  );
});

describe("C1 fix BLOCKER: an OBJECT href is a template only for a bracketed key of the map", () => {
  /** The URL a Link was given, an object or a string, as one string. */
  const asUrl = (v: unknown) =>
    typeof v === "string"
      ? v
      : (v as { pathname: string }).pathname +
        ((v as { query?: Record<string, string> }).query
          ? "?" + new URLSearchParams((v as { query: Record<string, string> }).query)
          : "");

  it.each([
    ["with a map", MAP],
    ["without a map", NO_MAP],
  ])(
    "%s: the switcher on /de/files/[x] with { pathname: usePathname(), query } renders the en link",
    (_name, routing) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      nav.pathname = "/de/files/[x]";
      function Switcher() {
        const pathname = usePathname();
        return (
          <Link href={{ pathname, query: { a: "1" } }} locale="en">
            en
          </Link>
        );
      }
      render(
        <I18nProvider payload={payloadFor("de")} routing={routing}>
          <Switcher />
        </I18nProvider>,
      );
      expect(asUrl(JSON.parse(screen.getByTestId("a").dataset.href!))).toBe("/en/files/[x]?a=1");
    },
  );

  it.each([
    [MAP, "/files/[q]"],
    [NO_MAP, "/files/[r]"],
  ] as const)(
    "getPathname and getAlternates: a bracketed pathname that is not a key is literal text, never a throw",
    (routing, path) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const r = defineRouting(routing);
      const getPathname = createGetPathname(r);
      expect(getPathname({ locale: "de", href: { pathname: path } })).toBe(`/de${path}`);
      expect(getAlternates(r, { locale: "de", href: { pathname: path } }).canonical).toBe(
        `/de${path}`,
      );
      expect(warn.mock.calls.flat().join("\n")).toContain(
        `\`pathname\` "${path}" is not a key of \`pathnames\`: treated as a literal path.`,
      );
    },
  );

  it('an app without pathnames: { pathname: "/blog/[slug]", params } is the literal path', () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const getPathname = createGetPathname(defineRouting(NO_MAP));
    expect(
      getPathname({ locale: "de", href: { pathname: "/blog/[slug]", params: { slug: "x" } } }),
    ).toBe("/de/blog/[slug]");
  });
});

describe("N4: <Link> and getPathname agree on every href", () => {
  const routing = defineRouting(MAP);
  const getPathname = createGetPathname(routing);
  it.each([
    ["/about", "/de/ueber-uns"],
    ["/en/about", "/de/ueber-uns"],
    ["/EN/about", "/de/ueber-uns"],
    ["/fr/a-propos", "/de/ueber-uns"],
    ["/a/../about", "/de/ueber-uns"],
    ["/../../x", "/de/x"],
    ["/de/%2e%2e/x", "/de/x"],
    ["/x/./y", "/de/x/y"],
    ["\\evil.com", "/de/evil.com"],
    ["/en//evil.com", "/de/evil.com"],
    ["about", "about"],
    ["./x", "./x"],
    ["../x", "../x"],
  ])("%j -> %j", (href, expected) => {
    expect(getPathname({ locale: "de", href })).toBe(expected);
    expect(linkHref(href, MAP)).toBe(expected);
  });

  it('"": getPathname gives "" (S5); <Link href=""> is the inert link (X2), never rendered by Next', () => {
    expect(getPathname({ locale: "de", href: "" })).toBe("");
    render(
      <I18nProvider payload={payloadFor("de")} routing={MAP}>
        <Link href="" data-testid="empty">
          x
        </Link>
      </I18nProvider>,
    );
    expect(screen.getByTestId("empty").getAttribute("aria-disabled")).toBe("true");
    expect(screen.queryByTestId("a")).toBeNull();
  });
});

describe("S4: another locale's pattern path is not its page", () => {
  it("<Link href='/artikel/hello' locale='en'>: used as written, and a development warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(linkHref("/artikel/hello", MAP, "en")).toBe("/en/artikel/hello");
    expect(linkHref("/artikel/hello", MAP, "en")).toBe("/en/artikel/hello");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain(
      '"/artikel/hello" is the "de" path of the page "/blog/[slug]"',
    );
  });

  it("the canonical path switches correctly, without a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(linkHref("/blog/hello", MAP, "en")).toBe("/en/blog/hello");
    expect(linkHref("/blog/hello", MAP, "fr")).toBe("/fr/article/hello");
    expect(warn).not.toHaveBeenCalled();
  });

  it("another locale's parameter-less slug of one page is that page", () => {
    expect(linkHref("/ueber-uns", MAP, "fr")).toBe("/fr/a-propos");
  });
});

describe("N5/N6: object hrefs", () => {
  it("a query-only object keeps the current page", () => {
    expect(linkHref({ query: { a: "1" } }, MAP)).toEqual({ query: { a: "1" } });
  });

  it.each([
    { host: "example.org", pathname: "/about" },
    { protocol: "https:", pathname: "/about" },
  ])("an object with %j is external: its URL as Next writes it, never localized", (href) => {
    expect(linkHref(href, MAP)).toBe(formatUrl(href));
  });

  it("an object with only a hostname is external as one with a host: Next's <Link> gets its URL", () => {
    render(
      <I18nProvider payload={payloadFor("de")} routing={MAP}>
        <Link href={{ hostname: "example.org", pathname: "/about" }}>x</Link>
      </I18nProvider>,
    );
    expect(screen.getByTestId("a").getAttribute("data-href")).toBe('"//example.org/about"');
  });

  it.each(["https://example.org/about", "#top", "?x=1"])(
    "getAlternates(%j) warns and returns {}",
    (href) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(getAlternates(defineRouting(MAP), { locale: "de", href })).toStrictEqual({});
      expect(warn).toHaveBeenCalledTimes(1);
    },
  );
});
