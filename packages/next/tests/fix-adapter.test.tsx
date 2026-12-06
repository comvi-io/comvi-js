/**
 * Lot B-Next fix round: adapter tests.
 *
 * - core round 2: a locale prefix in any case is one redirect to the configured case; a
 *   malformed escape passes through untouched; `getPathname` with an empty, whitespace or dot
 *   locale gives an unprefixed URL;
 * - N9: the trailing slash and the locale query parameter on a pathnames redirect;
 * - S1: a page file at another locale's pattern path is listed with `{}` (prefixed modes) and
 *   renders; a LISTED root catch-all takes another locale's slug (do not list it);
 * - N3: a changed map changes the links (no stale map), and `RoutingProvider` stringifies a
 *   map at most once per new `routing` prop object.
 */
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextRequest } from "next/server";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { createGetPathname, defineRouting } from "../src/index";
import { Link } from "../src/navigation";
import type { MiddlewareConfig } from "../src/middleware/types";
import type { RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: ({ href, children }: { href: string; children?: React.ReactNode }) =>
      react.createElement("a", { "data-testid": "a", href }, children),
  };
});

afterEach(() => vi.restoreAllMocks());

const ORIGIN = "https://example.com";
const BLOG: MiddlewareConfig = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  pathnames: { "/about": { de: "/ueber-uns" }, "/blog/[slug]": { de: "/artikel/[slug]" } },
};

const hit = (config: MiddlewareConfig, path: string, cookie?: string) => {
  const request = new NextRequest(ORIGIN + path, { headers: { "sec-fetch-dest": "document" } });
  if (cookie) request.cookies.set("comvi_locale", cookie);
  const response = createMiddleware(config)(request);
  const at = (h: string) => {
    const v = response.headers.get(h);
    return v && new URL(v).pathname + new URL(v).search;
  };
  return { status: response.status, location: at("location"), rewrite: at("x-middleware-rewrite") };
};

describe("core round 2 in the adapter", () => {
  it.each([
    ["/DE/artikel/x", "/de/artikel/x"],
    ["/De/blog/x", "/de/artikel/x"],
    ["/EN/blog/x", "/blog/x"],
  ])("%s: one redirect to %s (the prefix in the configured case)", (path, location) => {
    expect(hit(BLOG, path, "de")).toMatchObject({ status: 307, location });
  });

  it.each(["/de/artikel/%ZZ", "/de/artikel/5%", "/de/%", "/de/artikel/%ZZ/"])(
    "%s passes through untouched: no redirect, no rewrite",
    (path) => {
      expect(hit(BLOG, path, "de")).toEqual({ status: 200, location: null, rewrite: null });
    },
  );

  it.each(["", " ", ".", ".."])("getPathname with the locale %j: an unprefixed URL", (locale) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const getPathname = createGetPathname(defineRouting(BLOG));
    expect(getPathname({ locale, href: "/docs" })).toBe("/docs");
  });
});

describe("N9: pathnames redirects keep the trailing slash and set the locale parameter", () => {
  it("a trailing slash", () => {
    expect(hit(BLOG, "/de/blog/hello/", "de").location).toBe("/de/artikel/hello/");
    expect(hit(BLOG, "/de/about/", "de").location).toBe("/de/ueber-uns/");
  });

  it("the locale query parameter is set to the locale the redirect goes to, others kept", () => {
    const config = { ...BLOG, localeDetection: { queryParam: "lang" } };
    expect(hit(config, "/de/blog/x?lang=fr&a=1", "de").location).toBe("/de/artikel/x?lang=de&a=1");
  });
});

describe("S1: what to list next to translated patterns (prefixed modes)", () => {
  const withFile = { ...BLOG, pathnames: { ...BLOG.pathnames, "/artikel/help": {} } };

  it("a page file at another locale's pattern path, listed with {}: its own URL renders it", () => {
    expect(hit(withFile, "/de/artikel/help", "de")).toEqual({
      status: 200,
      location: null,
      rewrite: null,
    });
  });

  it("the same file unlisted: the German blog page takes the URL", () => {
    expect(hit(BLOG, "/de/artikel/help", "de").rewrite).toBe("/de/blog/help");
  });

  it("a root catch-all unlisted: another locale's slug still redirects to the page", () => {
    expect(hit(BLOG, "/en/ueber-uns", "en").location).toBe("/about");
  });

  it("a root catch-all LISTED: it takes another locale's slug (why the README says not to list it)", () => {
    const listed = { ...BLOG, pathnames: { ...BLOG.pathnames, "/[...slug]": {} } };
    expect(hit(listed, "/en/ueber-uns", "en").location).toBe("/ueber-uns");
  });

  it("under never, the listed file and a root catch-all beside translated pages are rejected", () => {
    const code = (pathnames: RoutingConfig["pathnames"]) => {
      try {
        defineRouting({ ...BLOG, localePrefix: "never", pathnames } as RoutingConfig);
        return "accepted";
      } catch (error) {
        return (error as Error & { code?: string }).code;
      }
    };
    expect(code(withFile.pathnames)).toBe("unprefixed_shadow");
    expect(code({ ...BLOG.pathnames, "/[...slug]": {} })).toBe("unprefixed_overlap");
  });
});

describe("N3: the map in the provider", () => {
  const linkTo = (routing: RoutingConfig) =>
    render(
      <I18nProvider payload={payloadFor("de")} routing={routing}>
        <Link href="/about">a</Link>
      </I18nProvider>,
    );

  it("a changed map changes the links (no stale map)", () => {
    const base = { locales: ["en", "de"], defaultLocale: "en" } as RoutingConfig;
    const { rerender, unmount } = linkTo({
      ...base,
      pathnames: { "/about": { de: "/ueber-uns" } },
    });
    expect(screen.getByTestId("a").getAttribute("href")).toBe("/de/ueber-uns");
    rerender(
      <I18nProvider
        payload={payloadFor("de")}
        routing={{ ...base, pathnames: { "/about": { de: "/info" } } }}
      >
        <Link href="/about">a</Link>
      </I18nProvider>,
    );
    expect(screen.getByTestId("a").getAttribute("href")).toBe("/de/info");
    unmount();
  });

  it("at most one JSON.stringify of the map per new routing prop object", () => {
    const routing = (): RoutingConfig => ({
      locales: ["en", "de"],
      defaultLocale: "en",
      pathnames: { "/about": { de: "/n3" } },
    });
    const stringify = vi.spyOn(JSON, "stringify");
    const counted = () =>
      stringify.mock.calls.filter(([v]) => v && typeof v === "object" && "/about" in v).length;
    const first = routing();
    const { rerender, unmount } = linkTo(first);
    for (let i = 0; i < 5; i++)
      rerender(
        <I18nProvider payload={payloadFor("de")} routing={first}>
          <Link href="/about">a</Link>
        </I18nProvider>,
      );
    expect(counted()).toBe(1);
    for (let i = 0; i < 5; i++)
      rerender(
        <I18nProvider payload={payloadFor("de")} routing={routing()}>
          <Link href="/about">a</Link>
        </I18nProvider>,
      );
    expect(counted()).toBe(6);
    unmount();
  });
});
