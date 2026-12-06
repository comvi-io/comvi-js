/**
 * Routing contract 5.11 in `@comvi/next` (lot D1-Next A): `localePrefix: "prefix-and-default"`.
 * The default locale answers with and without its prefix: `/en/about` is 200 and records the
 * cookie, `/about` is its public URL. Links, canonical, hreflang and `x-default` are the
 * `as-needed` ones (unprefixed for the default), so a move from `as-needed` shifts no canonical;
 * the named switch to the default keeps its prefix and is answered without a redirect.
 */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { payloadFor } from "./helpers/payload";
import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { createMiddleware } from "../src/middleware/createMiddleware";
import type { MiddlewareConfig } from "../src/middleware/types";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { getAlternates } from "../src/routing/alternates";
import { Link } from "../src/routing/Link";
import { switchLocalePath } from "./helpers/table";
import type { RoutingConfig } from "../src/routing/types";
// O10: the canonical replace is opt-in: `<CanonicalPath/>` mounted for every test.
import { withCanonicalPath } from "./helpers/opt-ins";
withCanonicalPath();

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
const PAD: MiddlewareConfig = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  localePrefix: "prefix-and-default",
  pathnames: { "/about": { de: "/ueber-uns" } },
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
    cookie: response.cookies.get("comvi_locale")?.value ?? null,
  };
}

describe("5.11 prefix-and-default: the middleware", () => {
  it("is accepted by defineRouting and createMiddleware", () => {
    expect(() => defineRouting(PAD as RoutingConfig)).not.toThrow();
    expect(() => createMiddleware(PAD)).not.toThrow();
  });

  it("/en/about (the default WITH its prefix) is 200 where it stands and records the cookie", () => {
    expect(hit(PAD, "/en/about", "de")).toMatchObject({
      status: 200,
      location: null,
      locale: "en",
      cookie: "en",
    });
  });

  it("/en is the default's prefixed root: 200", () => {
    expect(hit(PAD, "/en", "de")).toMatchObject({ status: 200, location: null, cookie: "en" });
  });

  it("/about is the default's public URL (step 4: implied, no cookie)", () => {
    expect(hit(PAD, "/about", "de")).toMatchObject({ status: 200, locale: "en", cookie: null });
  });

  it("/ with a de cookie detects as under as-needed", () => {
    expect(hit(PAD, "/", "de")).toMatchObject({ status: 307, location: "/de", locale: "de" });
  });

  it("another locale is prefixed as under as-needed: /de/ueber-uns is 200", () => {
    expect(hit(PAD, "/de/ueber-uns", "de")).toMatchObject({ status: 200, rewrite: "/de/about" });
  });

  it("a wrong slug under /en keeps the prefix: the configured status (no cookie of its own)", () => {
    expect(hit({ ...PAD, redirectStatusCode: 308 }, "/en/ueber-uns")).toMatchObject({
      status: 308,
      location: "/en/about",
      cookie: null,
    });
  });

  it("the same request under as-needed drops the prefix: 307 (a named switch), as before", () => {
    expect(
      hit({ ...PAD, localePrefix: "as-needed", redirectStatusCode: 308 }, "/en/ueber-uns"),
    ).toMatchObject({ status: 307, location: "/about" });
  });
});

describe("5.11 prefix-and-default: every URL producer", () => {
  const routing = defineRouting(PAD as RoutingConfig);

  it("getPathname and the alternates are the as-needed ones (canonical unshifted)", () => {
    const getPathname = createGetPathname(routing);
    expect(getPathname({ locale: "en", href: "/about" })).toBe("/about");
    expect(getPathname({ locale: "de", href: "/about" })).toBe("/de/ueber-uns");
    expect(getAlternates(routing, { locale: "en", href: "/about" })).toEqual({
      canonical: "/about",
      languages: { en: "/about", de: "/de/ueber-uns", fr: "/fr/about", "x-default": "/about" },
    });
  });

  it("a link in the default is unprefixed; the named switch to it keeps its prefix", () => {
    const html = renderToStaticMarkup(
      <I18nProvider payload={payloadFor("de")} routing={routing}>
        <Link href="/about" locale="en" data-testid="switch">
          en
        </Link>
      </I18nProvider>,
    );
    expect(html).toContain('href="/en/about"');
    const plain = renderToStaticMarkup(
      <I18nProvider payload={payloadFor("en")} routing={routing}>
        <Link href="/about">about</Link>
      </I18nProvider>,
    );
    expect(plain).toContain('href="/about"');
    expect(switchLocalePath(routing, "/de/ueber-uns", "de", "en")).toBe("/en/about");
  });

  it("the routing provider leaves /en/about in the address bar (a 200 URL), unlike as-needed", () => {
    window.history.replaceState(null, "", "/en/about");
    const replaced = vi.spyOn(window.history, "replaceState");
    render(
      <I18nProvider payload={payloadFor("en")} routing={routing}>
        <p>page</p>
      </I18nProvider>,
    );
    expect(replaced).not.toHaveBeenCalled();
    replaced.mockRestore();
  });
});
