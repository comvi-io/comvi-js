// @vitest-environment node
/**
 * Lot B-Next item 2: the middleware with `[param]` pathnames (design note D.1 steps 4–8).
 * One core call decodes the rest of the path in the prefix's locale and stabilizes the
 * page in the selected (render) locale; `want` is that page's public URL; one redirect
 * when it differs from the request ignoring one trailing slash; otherwise a rewrite to
 * `/<locale><canonical>` (or `next()` when equal), with the locale request header.
 *
 * Every redirect is followed once with the cookie it wrote: the second answer is never a
 * redirect (D.3: at most one pathname redirect).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";
import type { MiddlewareConfig } from "../src/middleware/types";

const ORIGIN = "https://example.com";

const PATHNAMES = {
  "/about": { de: "/ueber-uns", fr: "/a-propos" },
  "/blog/[slug]": { de: "/artikel/[slug]", fr: "/article/[slug]" },
  "/docs/[...path]": { de: "/doku/[...path]" },
  "/shop/[[...path]]": { de: "/laden/[[...path]]" },
  "/news/[id]": { de: "/neu/[id]" },
  "/news/sale": { de: "/rabatt" },
};
const CONFIG: MiddlewareConfig = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  pathnames: PATHNAMES,
};

interface Answer {
  status: number;
  /** pathname + search of a redirect, its origin checked */
  location: string | null;
  /** pathname of a rewrite, its origin checked */
  rewrite: string | null;
  locale: string | null;
  /** the locale request header the page reads */
  requestLocale: string | null;
  cookie: string | null;
}

function hit(
  middleware: ReturnType<typeof createMiddleware>,
  path: string,
  cookie?: string,
  headers: Record<string, string> = {},
): Answer {
  const request = new NextRequest(`${ORIGIN}${path}`, { headers });
  if (cookie) request.cookies.set("comvi_locale", cookie);
  const response = middleware(request);
  const local = (header: string | null) => {
    if (!header) return null;
    const url = new URL(header);
    // D.5 (1): same-origin, parsed against a known base, not compared as text.
    expect(url.origin).toBe(ORIGIN);
    return url.pathname + url.search;
  };
  return {
    status: response.status,
    location: local(response.headers.get("location")),
    rewrite: local(response.headers.get("x-middleware-rewrite")),
    locale: response.headers.get("x-comvi-locale"),
    requestLocale: response.headers.get("x-middleware-request-x-comvi-locale"),
    cookie: response.cookies.get("comvi_locale")?.value ?? null,
  };
}

/** The answer to `path`, and when it redirects, the answer to the redirect's target. */
function chain(
  middleware: ReturnType<typeof createMiddleware>,
  path: string,
  cookie?: string,
  headers?: Record<string, string>,
) {
  const first = hit(middleware, path, cookie, headers);
  if (!first.location) return { first };
  const then = hit(middleware, first.location, first.cookie ?? cookie, headers);
  // D.3: one pathname redirect; the redirect's target is answered without another.
  expect(then.status, `${path} -> ${first.location} redirected again`).toBe(200);
  return { first, then };
}

const page = (rewrite: string | null, locale: string) => ({
  status: 200,
  location: null,
  rewrite,
  locale,
  requestLocale: locale,
});

describe("D.1: a page found by its localized path is rewritten to its key", () => {
  const middleware = createMiddleware(CONFIG);

  it.each([
    ["a literal slug", "/de/ueber-uns", "/de/about"],
    ["[slug]", "/de/artikel/hello", "/de/blog/hello"],
    ["[...path]", "/de/doku/a/b", "/de/docs/a/b"],
    ["[[...path]] with segments", "/de/laden/x/y", "/de/shop/x/y"],
    ["[[...path]] without", "/de/laden", "/de/shop"],
    ["the dynamic page keeps ids no other page owns", "/de/neu/7", "/de/news/7"],
    ["the canonical owner's own slug", "/de/rabatt", "/de/news/sale"],
    ["a trailing slash is kept on the rewrite and is no redirect", "/de/artikel/x/", "/de/blog/x/"],
  ])("%s: %s -> rewrite %s", (_name, path, internal) => {
    expect(hit(middleware, path, "de")).toMatchObject(page(internal, "de"));
  });

  it("a key in a locale without a value is the page itself: next(), not a rewrite", () => {
    expect(hit(middleware, "/fr/docs/a", "fr")).toMatchObject(page(null, "fr"));
    expect(hit(middleware, "/fr/shop", "fr")).toMatchObject(page(null, "fr"));
  });

  it("the default locale's unprefixed key: lot A's rewrite to its prefixed internal path", () => {
    expect(hit(middleware, "/blog/hello", "en")).toMatchObject(page("/en/blog/hello", "en"));
  });
});

describe("D.1 step 7: one redirect to the public URL of the page's fixed point", () => {
  const middleware = createMiddleware(CONFIG);

  it.each([
    ["the [slug] key in German", "/de/blog/hello", "/de/artikel/hello"],
    ["the [...path] key in German", "/de/docs/a/b", "/de/doku/a/b"],
    ["another locale's template is not read on a prefixed request", "/fr/artikel/x", null],
    ["another locale's literal slug", "/de/a-propos", "/de/ueber-uns"],
    ["/de/neu/sale: the canonical owner", "/de/neu/sale", "/de/rabatt"],
    ["/de/news/sale: a displaced literal key", "/de/news/sale", "/de/rabatt"],
    [
      "/en/ueber-uns under as-needed: one redirect, the prefix and the slug at once",
      "/en/ueber-uns",
      "/about",
    ],
    ["/en/blog/x under as-needed", "/en/blog/x", "/blog/x"],
  ])("%s: %s -> %s", (_name, path, location) => {
    expect(chain(middleware, path, path.slice(1, 3)).first.location).toBe(location);
  });

  it("the query is kept on the redirect", () => {
    expect(hit(middleware, "/de/blog/x?a=1&b=2", "de").location).toBe("/de/artikel/x?a=1&b=2");
  });

  it("the redirect lands on a page that renders: rewrite to the canonical owner", () => {
    const { then } = chain(middleware, "/de/neu/sale", "de");
    expect(then).toMatchObject(page("/de/news/sale", "de"));
  });
});

describe("D.1: decode in the prefix's locale, answer in the selected one", () => {
  it("a detector that answers fr on /de/artikel/x: one redirect to /fr/article/x", () => {
    const middleware = createMiddleware({ ...CONFIG, detectLocale: () => "fr" });
    const { first, then } = chain(middleware, "/de/artikel/x");
    expect(first.location).toBe("/fr/article/x");
    expect(then).toMatchObject(page("/fr/blog/x", "fr"));
  });

  it("a detector that answers fr on the canonical owner's German slug", () => {
    const middleware = createMiddleware({ ...CONFIG, detectLocale: () => "fr" });
    expect(hit(middleware, "/de/rabatt").location).toBe("/fr/news/sale");
  });
});

describe("unmapped paths: lot A's behaviour, zero pathname redirects", () => {
  const middleware = createMiddleware(CONFIG);

  it.each([
    ["a page outside the map", "/de/help"],
    ["a path nested under a mapped page", "/de/ueber-uns/team"],
    ["a malformed percent-escape in a [slug] position", "/de/artikel/%ZZ"],
    ["a lone % in a [slug] position", "/de/artikel/%"],
  ])("%s: %s passes through", (_name, path) => {
    expect(hit(middleware, path, "de")).toMatchObject(page(null, "de"));
  });

  it("a malformed escape on an unprefixed path gets lot A's answer only (no pathname hop)", () => {
    expect(hit(middleware, "/artikel/%ZZ", "en")).toMatchObject(page("/en/artikel/%ZZ", "en"));
  });
});

describe("captured bytes are copied, never decoded or re-encoded (2.3, D.5)", () => {
  const middleware = createMiddleware(CONFIG);

  it.each([
    ["a%2Fb stays one segment", "/de/artikel/a%2Fb", "/de/blog/a%2Fb"],
    ["upper-case hex", "/de/artikel/%C3%BC", "/de/blog/%C3%BC"],
    ["lower-case hex", "/de/artikel/%c3%bc", "/de/blog/%c3%bc"],
  ])("%s: %s -> rewrite %s", (_name, path, internal) => {
    expect(hit(middleware, path, "de")).toMatchObject(page(internal, "de"));
  });

  it("a captured %2F on a redirect stays %2F", () => {
    expect(hit(middleware, "/de/blog/a%2Fb", "de").location).toBe("/de/artikel/a%2Fb");
  });

  it("a literal slug in either hex case is the same page", () => {
    const umlaut = createMiddleware({ ...CONFIG, pathnames: { "/about": { de: "/über-uns" } } });
    expect(hit(umlaut, "/de/%C3%BCber-uns", "de")).toMatchObject(page("/de/about", "de"));
    expect(hit(umlaut, "/de/%c3%bcber-uns", "de")).toMatchObject(page("/de/about", "de"));
  });
});

describe("never: the written rule of resolvePath (B1r item 3)", () => {
  const middleware = createMiddleware({
    ...CONFIG,
    localePrefix: "never",
    pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } },
  });

  it("/artikel/x with an en cookie: one redirect to /blog/x (another locale's template)", () => {
    const { first, then } = chain(middleware, "/artikel/x", "en");
    expect(first.location).toBe("/blog/x");
    expect(then).toMatchObject(page("/en/blog/x", "en"));
  });

  it("/en/artikel/x with an en cookie: one redirect to /blog/x (prefix and slug at once)", () => {
    expect(chain(middleware, "/en/artikel/x", "en").first.location).toBe("/blog/x");
  });

  it("/artikel/x with a de cookie is the German page", () => {
    expect(hit(middleware, "/artikel/x", "de")).toMatchObject(page("/de/blog/x", "de"));
  });

  it("/artikel/x with no cookie: the slug names de", () => {
    expect(hit(middleware, "/artikel/x")).toMatchObject(page("/de/blog/x", "de"));
  });

  it("named limit: /en/en/q is two redirects, one per leading locale code", () => {
    const first = hit(middleware, "/en/en/q", "en");
    expect(first.location).toBe("/en/q");
    const second = hit(middleware, "/en/q", "en");
    expect(second.location).toBe("/q");
    expect(hit(middleware, "/q", "en")).toMatchObject(page("/en/q", "en"));
  });
});
