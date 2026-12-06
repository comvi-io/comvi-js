/**
 * Lot C1-Next fix round item 6: ONE normalization of an object href for `<Link>`,
 * `useLocalizedRouter()`, `getPathname()` and `getAlternates()`: the pathname's own `?`/`#`
 * part is split off, `query` (or `search`) is joined to it with `&`, `hash` wins over the
 * pathname's own, one trailing slash is kept as written (by `getAlternates` too), for a
 * template and a concrete path alike. The four APIs give one URL (SEO: without the suffix).
 */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, renderHook, screen } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { createGetPathname, defineRouting, getAlternates } from "../src/index";
import { Link, useLocalizedRouter } from "../src/navigation";
import type { RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: ({ href, children }: { href: unknown; children?: React.ReactNode }) =>
      react.createElement("a", { "data-testid": "a", "data-href": JSON.stringify(href) }, children),
  };
});
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));

const MAP: RoutingConfig = {
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: { "/about": { de: "/ueber-uns" }, "/blog/[slug]": { de: "/artikel/[slug]" } },
};
const routing = defineRouting(MAP);
const getPathname = createGetPathname(routing);

/** What Next makes of the object `<Link>` hands it, as Next formats a URL object. */
const nextFormats = (v: unknown): string => {
  if (typeof v === "string") return v;
  const o = v as {
    pathname: string;
    query?: Record<string, string>;
    search?: string;
    hash?: string;
  };
  const query = o.query
    ? Object.entries(o.query)
        .map(([k, x]) => `${encodeURIComponent(k)}=${encodeURIComponent(x)}`)
        .join("&")
    : "";
  const search = o.search ?? (query ? `?${query}` : "");
  const hash = o.hash ? (o.hash[0] === "#" ? o.hash : `#${o.hash}`) : "";
  return o.pathname + search + hash;
};

const T = { pathname: "/blog/[slug]", params: { slug: "x" } } as const;
const CASES: [string, Record<string, unknown>, string][] = [
  [
    "a suffix in the template pathname",
    { ...T, pathname: "/blog/[slug]?a=1#h" },
    "/de/artikel/x?a=1#h",
  ],
  [
    "a suffix in the pathname plus query",
    { ...T, pathname: "/blog/[slug]?a=1", query: { b: "2" } },
    "/de/artikel/x?a=1&b=2",
  ],
  ["search on a concrete path", { pathname: "/about", search: "?s=1" }, "/de/ueber-uns?s=1"],
  ["a trailing slash on a template", { ...T, pathname: "/blog/[slug]/" }, "/de/artikel/x/"],
  [
    "a trailing slash, query and hash on a concrete path",
    { pathname: "/about/", query: { q: "1" }, hash: "h" },
    "/de/ueber-uns/?q=1#h",
  ],
  [
    "hash wins over the pathname's own",
    { ...T, pathname: "/blog/[slug]#a", hash: "b" },
    "/de/artikel/x#b",
  ],
];

describe("one normalization of an object href in four APIs", () => {
  it.each(CASES)("%s", (_name, href, want) => {
    expect(getPathname({ locale: "de", href: href as never })).toBe(want);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <I18nProvider payload={payloadFor("de")} routing={MAP}>
        {children}
      </I18nProvider>
    );
    router.push.mockClear();
    renderHook(() => useLocalizedRouter(), { wrapper }).result.current.push(href as never);
    expect(router.push.mock.calls[0]![0]).toBe(want);
    const { unmount } = render(<Link href={href as never}>x</Link>, { wrapper });
    expect(nextFormats(JSON.parse(screen.getByTestId("a").dataset.href!))).toBe(want);
    unmount();
    expect(getAlternates(routing, { locale: "de", href: href as never }).canonical).toBe(
      want.replace(/[?#].*$/, ""),
    );
  });
});
