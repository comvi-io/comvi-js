// @vitest-environment node
/**
 * Fix round BLOCKER: the request header that names the request's domain (`x-comvi-domain`) is
 * never parsed for a scheme or an authority. It carries a token the server maps to a CONFIGURED
 * domain (its configured host); any other value is the unknown host, and the protocol is the
 * server's own. A client's value can reach a Server Component on a path the middleware does not
 * run (a matcher-excluded path), so this alone must hold: for EVERY header value the hrefs the
 * provider renders are relative or on a configured domain. And the middleware replaces or removes
 * the header on every response it continues (the skip, the bypass, the 404 rewrite, a page).
 */
import React, { Fragment } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { NextRequest } from "next/server";
import { createI18n } from "@comvi/core";
import type { ServerInstance } from "../src/server/getI18n";
import type { RoutedBoundaryProps } from "../src/routing/Boundary";

const reads = vi.hoisted(() => ({ value: null as string | null }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(reads.value === null ? {} : { "x-comvi-domain": reads.value }),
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

const { I18nProvider } = await import("../src/server/RoutedProvider");
const { RoutedBoundary: Boundary, RoutedProvider } = await import("../src/routing/Boundary");
const { destProps } = await import("../src/server/destProps");
const { defineRouting } = await import("../src/routing/defineRouting");
const { domains } = await import("../src/routing/domains");
const { Link } = await import("../src/routing/Link");
const { createMiddleware } = await import("../src/middleware/createMiddleware");

/** de on both domains: the provider must read the request's domain (no fast path). */
const DOMAINS = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
  { domain: "b.test:8080", defaultLocale: "de", locales: ["de", "fr"] },
] as const;
const routing = defineRouting({
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  domains: DOMAINS,
  use: [domains()],
});
const ORIGINS = new Set(["https://a.test", "https://b.test:8080"]);

const HOSTILE = [
  "https:/\\evil.com/x//a.localhost:45871",
  "https://evil.com",
  "javascript:alert(1)//a.test",
  "data:text/html,x//a.test",
  "http://a.test",
  "https://a.test",
  "//evil.com",
  "a.test@evil.com",
  "a.test/../evil.com",
  "evil.com",
  "A.TEST",
  "a.test ",
  "",
  "b.test",
  "b.test:8080",
  "a.test, b.test:8080",
];

type El = React.ReactElement<Record<string, unknown>>;
async function render(value: string | null, locale: string) {
  reads.value = value;
  const i18n = createI18n({ locale, timeZone: "UTC" }) as ServerInstance;
  let el = I18nProvider({
    i18n,
    routing,
    children: ["en", "de", "fr"].map((l) => (
      <Link key={l} href="/about" locale={l === locale ? undefined : l}>
        {l}
      </Link>
    )),
  }) as El;
  // With a map the provider renders the cookie rule's client reference beside the boundary.
  if (el.type === Fragment) el = ([] as El[]).concat(el.props.children as El[]).at(-1)!;
  if (el.type !== Boundary) el = (await (el.type as (p: unknown) => Promise<El>)(el.props)) as El;
  // The browser's routing is the generated module's: the routing as data (what `withComvi()`
  // writes for this file), here given directly.
  return renderToString(
    <RoutedProvider
      {...(el.props as object as RoutedBoundaryProps)}
      routing={destProps(routing, undefined).routing}
    />,
  );
}

describe("the domain header: only a configured domain, whatever a client sends", () => {
  it.each(HOSTILE.flatMap((v) => ["en", "de", "fr"].map((l) => [v, l] as const)))(
    "%j in %s: every href is relative or on a configured domain over https",
    async (value, locale) => {
      const html = await render(value, locale);
      const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]!);
      expect(hrefs.length).toBeGreaterThan(0);
      for (const href of hrefs) {
        if (href.startsWith("/") && !href.startsWith("//")) continue;
        const url = new URL(href);
        expect(ORIGINS.has(url.origin), `${value} → ${href}`).toBe(true);
      }
    },
  );

  it("a configured domain's token is honoured; another value is the unknown host", async () => {
    // on a.test German is served: relative; on b.test German is the default: /about
    expect(await render("a.test", "en")).toContain('href="/de/about"');
    const b = await render("b.test:8080", "fr");
    expect(b).toContain('href="/de/about"');
    expect(b).toContain('href="https://a.test/en/about"');
    // unknown: as without domains (relative, top default's rules)
    expect(await render("https://b.test:8080", "en")).toContain('href="/fr/about"');
  });
});

describe("the middleware replaces or removes a client's header on every continued response", () => {
  const D = { ...routing, use: [domains()], pathnames: { "/admin": false, "/x": { fr: false } } };
  const mw = createMiddleware(D as never);
  const sent = "https:/\\evil.com/x//a.test";
  it.each([
    ["the /_next skip", "/_next/static/x.js"],
    ["the /api skip", "/api/x"],
    ["a page outside i18n (bypassed)", "/admin"],
    ["the routing's own 404", "/fr/x"],
    ["a page", "/about"],
    ["a page on an unknown host", "/about", "evil.test"],
  ])("%s", (_why, path, host = "a.test") => {
    const response = mw(
      new NextRequest(`https://${host}${path}`, { headers: { host, "x-comvi-domain": sent } }),
    );
    // the request headers Next forwards are the middleware's own list
    expect(response.headers.has("x-middleware-override-headers"), "overridden").toBe(true);
    const forwarded = response.headers.get("x-middleware-request-x-comvi-domain");
    expect(forwarded === null || forwarded === "a.test" || forwarded === "").toBe(true);
    expect(forwarded).not.toBe(sent);
  });
});
