/**
 * Routing contract 5.6 in `@comvi/next` (lot D1-Next B): `localePrefixes: { "en-GB": "/uk" }`.
 * Every public URL writes the PREFIX (links, the router, `getPathname`, alternates, the
 * middleware's `Location`); the internal rewrite segment, the `[locale]` param, the cookie,
 * hreflang and the locale request header keep the CODE. `usePathname` strips the prefix.
 * `/en-GB/…` (a code that has a custom prefix) is no locale: it goes as written. Under `never`
 * the map is accepted and inert.
 */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, renderHook } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { payloadFor } from "./helpers/payload";
import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { createMiddleware } from "../src/middleware/createMiddleware";
import type { MiddlewareConfig } from "../src/middleware/types";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { getAlternates } from "../src/routing/alternates";
import { Link } from "../src/routing/Link";
import { usePathname, useLocalizedRouter } from "../src/routing/hooks";
import { cookieAfterNavigation } from "../src/routing/context";
import { switchLocalePath } from "./helpers/table";
import type { RoutingConfig } from "../src/routing/types";
// O10: the canonical replace is opt-in: `<CanonicalPath/>` mounted for every test.
import { withCanonicalPath } from "./helpers/opt-ins";
withCanonicalPath();

const nav = vi.hoisted(() => ({
  pathname: "/",
  router: {
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  },
}));
vi.mock("next/navigation.js", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => nav.router,
}));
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

const ORIGIN = "https://example.com";
const UK: MiddlewareConfig = {
  locales: ["en", "en-GB", "de"],
  defaultLocale: "en",
  localePrefixes: { "en-GB": "/uk" },
  pathnames: { "/about": { "en-GB": "/about-us", de: "/ueber-uns" } },
};

function hit(config: MiddlewareConfig, path: string, cookie?: string) {
  const request = new NextRequest(`${ORIGIN}${path}`, {
    headers: { "sec-fetch-dest": "document" },
  });
  if (cookie) request.cookies.set("comvi_locale", cookie);
  const response = createMiddleware(config)(request);
  const local = (h: string | null) => (h ? new URL(h).pathname + new URL(h).search : null);
  return {
    status: response.status,
    location: local(response.headers.get("location")),
    rewrite: local(response.headers.get("x-middleware-rewrite")),
    locale: response.headers.get("x-comvi-locale"),
    requestLocale: response.headers.get("x-middleware-request-x-comvi-locale"),
    cookie: response.cookies.get("comvi_locale")?.value ?? null,
  };
}

describe("5.6 custom prefixes: the configuration", () => {
  it("is accepted by defineRouting and createMiddleware", () => {
    expect(() => defineRouting(UK as RoutingConfig)).not.toThrow();
    expect(() => createMiddleware(UK)).not.toThrow();
  });

  it.each([
    [{ "en-GB": "uk" }, "prefix_value"],
    [{ "en-GB": "/u/k" }, "prefix_value"],
    [{ "en-GB": "/DE" }, "prefix_taken"],
    [{ fr: "/fr" }, "unknown_locale"],
  ])("%j is rejected (%s) by both", (localePrefixes, code) => {
    const config = { ...UK, localePrefixes } as MiddlewareConfig;
    expect(() => defineRouting(config as RoutingConfig)).toThrow(expect.objectContaining({ code }));
    expect(() => createMiddleware(config)).toThrow(expect.objectContaining({ code }));
  });

  it("a pathnames path starting with a custom prefix is locale_segment", () => {
    const config = { ...UK, pathnames: { "/uk/x": { de: "/y" } } } as RoutingConfig;
    expect(() => defineRouting(config)).toThrow(
      expect.objectContaining({ code: "locale_segment" }),
    );
  });

  it("under never it is checked and inert", () => {
    const never = { ...UK, localePrefix: "never" } as RoutingConfig;
    expect(() => defineRouting(never)).not.toThrow();
    expect(() =>
      defineRouting({ ...never, localePrefixes: { "en-GB": "uk" } } as RoutingConfig),
    ).toThrow(expect.objectContaining({ code: "prefix_value" }));
    expect(hit(never as MiddlewareConfig, "/uk/about", "en-GB")).toMatchObject({
      status: 200,
      locale: "en-GB",
      rewrite: "/en-GB/uk/about",
    });
  });
});

describe("5.6 custom prefixes: the middleware", () => {
  it("/uk/about-us is en-GB: the rewrite segment, the locale header and the cookie keep the CODE", () => {
    expect(hit(UK, "/uk/about-us")).toMatchObject({
      status: 200,
      rewrite: "/en-GB/about",
      locale: "en-GB",
      requestLocale: "en-GB",
      cookie: "en-GB",
    });
  });

  it("/uk/about (the key, not en-GB's slug) redirects to the prefix, never the code", () => {
    expect(hit(UK, "/uk/about", "en-GB")).toMatchObject({
      status: 307,
      location: "/uk/about-us",
    });
  });

  it("/ with an en-GB cookie redirects to /uk", () => {
    expect(hit(UK, "/", "en-GB")).toMatchObject({ status: 307, location: "/uk", locale: "en-GB" });
  });

  it("/en-GB/about-us (the code of a locale with a custom prefix) goes as written", () => {
    expect(hit(UK, "/en-GB/about-us")).toMatchObject({
      status: 200,
      location: null,
      locale: "en",
      rewrite: "/en/en-GB/about-us",
      cookie: null,
    });
  });

  it("/UK/about-us (another case) is the prefix: one redirect to /uk/about-us", () => {
    expect(hit(UK, "/UK/about-us")).toMatchObject({ status: 307, location: "/uk/about-us" });
  });
});

describe("5.6 custom prefixes: every URL producer writes the prefix", () => {
  const routing = defineRouting(UK as RoutingConfig);

  it("getPathname and the alternates (hreflang keys keep the code)", () => {
    const getPathname = createGetPathname(routing);
    expect(getPathname({ locale: "en-GB", href: "/about" })).toBe("/uk/about-us");
    expect(getPathname({ locale: "en-GB", href: "/" })).toBe("/uk");
    expect(getAlternates(routing, { locale: "en-GB", href: "/about" })).toEqual({
      canonical: "/uk/about-us",
      languages: {
        en: "/about",
        "en-GB": "/uk/about-us",
        de: "/de/ueber-uns",
        "x-default": "/about",
      },
    });
  });

  it("<Link>, its named switch and the router", () => {
    const html = renderToStaticMarkup(
      <I18nProvider payload={payloadFor("en-GB")} routing={routing}>
        <Link href="/about">a</Link>
        <Link href="/about" locale="de">
          b
        </Link>
      </I18nProvider>,
    );
    expect(html).toContain('href="/uk/about-us"');
    expect(html).toContain('href="/de/ueber-uns"');
    const fromDe = renderToStaticMarkup(
      <I18nProvider payload={payloadFor("de")} routing={routing}>
        <Link href="/about" locale="en-GB">
          c
        </Link>
      </I18nProvider>,
    );
    expect(fromDe).toContain('href="/uk/about-us"');
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <I18nProvider payload={payloadFor("de")} routing={routing}>
        {children}
      </I18nProvider>
    );
    const { result } = renderHook(() => useLocalizedRouter(), { wrapper });
    result.current.push("/about", { locale: "en-GB" });
    expect(nav.router.push).toHaveBeenCalledWith("/uk/about-us", {});
  });

  it("a link written with the prefix is read in its locale", () => {
    const html = renderToStaticMarkup(
      <I18nProvider payload={payloadFor("de")} routing={routing}>
        <Link href="/uk/about-us" locale="en-GB">
          d
        </Link>
      </I18nProvider>,
    );
    expect(html).toContain('href="/uk/about-us"');
  });

  it("useSwitchLocalePath's helper, from the prefixed URL and to it", () => {
    expect(switchLocalePath(routing, "/uk/about-us", "en-GB", "de")).toBe("/de/ueber-uns");
    expect(switchLocalePath(routing, "/de/ueber-uns", "de", "en-GB")).toBe("/uk/about-us");
  });

  it("usePathname strips the prefix", () => {
    nav.pathname = "/uk/about-us";
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <I18nProvider payload={payloadFor("en-GB")} routing={routing}>
        {children}
      </I18nProvider>
    );
    const { result } = renderHook(() => usePathname(), { wrapper });
    expect(result.current).toBe("/about");
  });

  it("the routing provider records a landed navigation to /uk/… as en-GB", () => {
    expect(cookieAfterNavigation(routing, "de", "en-GB", "/uk/about-us")).toBe("en-GB");
    expect(cookieAfterNavigation(routing, "de", "en-GB", "/en-GB/about-us")).toBeUndefined();
  });

  it("the routing provider leaves another locale's prefixed URL in the address bar", () => {
    window.history.replaceState(null, "", "/uk/about-us");
    const replaced = vi.spyOn(window.history, "replaceState");
    render(
      <I18nProvider payload={payloadFor("en-GB")} routing={routing}>
        <p>x</p>
      </I18nProvider>,
    );
    expect(replaced).not.toHaveBeenCalled();
    replaced.mockRestore();
  });
});
