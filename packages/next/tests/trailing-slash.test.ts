// @vitest-environment node
/**
 * Routing contract 5.7 in `@comvi/next` (lot D2 A): `trailingSlash` shapes every URL the
 * adapter generates (links, `getPathname`, alternates) and every `Location` its middleware
 * writes, through the core's one `finishUrl`. The middleware never redirects merely because
 * of a slash, and its matcher reads a URL with one as the same page. Next's own
 * `trailingSlash` must agree (`slash_mismatch`): Next redirects first, before the
 * middleware, every URL that disagrees with it.
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";
import type { MiddlewareConfig } from "../src/middleware/types";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { getAlternates } from "../src/routing/alternates";
import { switchLocalePath } from "./helpers/table";

const ORIGIN = "https://example.com";
const BASE: MiddlewareConfig = {
  locales: ["en", "de"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  pathnames: {
    "/about": { de: "/ueber-uns" },
    "/news/[id]": { de: "/neu/[id]" },
    "/news/sale": false,
  },
};

function hit(
  config: MiddlewareConfig,
  path: string,
  cookie?: string,
  init: ConstructorParameters<typeof NextRequest>[1] = {},
) {
  const request = new NextRequest(`${ORIGIN}${path}`, init);
  if (cookie) request.cookies.set("comvi_locale", cookie);
  const response = createMiddleware(config)(request);
  const location = response.headers.get("location");
  const rewrite = response.headers.get("x-middleware-rewrite");
  const local = (h: string | null) => (h ? new URL(h).pathname + new URL(h).search : null);
  return {
    status: response.status,
    location: local(location),
    rewrite: local(rewrite),
    cookie: response.cookies.get("comvi_locale")?.value ?? null,
  };
}

describe("the middleware under trailingSlash: true", () => {
  const ON = { ...BASE, trailingSlash: true };

  it("a URL without the slash is answered where it stands: no redirect for a slash alone", () => {
    expect(hit(ON, "/de/ueber-uns", "de")).toMatchObject({
      status: 200,
      location: null,
      rewrite: "/de/about",
    });
    expect(hit(ON, "/de/ueber-uns/", "de")).toMatchObject({ status: 200, location: null });
  });

  it("every Location carries the policy: a pathname, the prefix of the default, the root, a query", () => {
    expect(hit(ON, "/de/about", "de")).toMatchObject({ status: 307, location: "/de/ueber-uns/" });
    expect(hit(ON, "/de/about?x=1", "de")).toMatchObject({ location: "/de/ueber-uns/?x=1" });
    expect(hit(ON, "/en/about", "en")).toMatchObject({ status: 307, location: "/about/" });
    expect(hit(ON, "/", "de")).toMatchObject({ status: 307, location: "/de/" });
  });

  it("the redirect to a page outside i18n carries it too", () => {
    // the German spelling of a page whose canonical owner is outside i18n (5.3)
    const all = { ...ON, localeDetection: { redirectOn: "all" as const } };
    expect(hit(all, "/neu/sale", "de")).toMatchObject({ status: 307, location: "/news/sale/" });
    expect(hit(ON, "/news/sale")).toMatchObject({ status: 200, location: null, rewrite: null });
  });

  it("a Location under a basePath: Next's basePath once, then the policy", () => {
    const init = { nextConfig: { basePath: "/base" } };
    expect(hit(ON, "/base/de/about", "de", init)).toMatchObject({
      status: 307,
      location: "/base/de/ueber-uns/",
    });
  });

  it("a generated URL requested again is not redirected", () => {
    for (const [path, cookie] of [
      ["/de/about", "de"],
      ["/en/about", "en"],
      ["/", "de"],
    ] as const) {
      const first = hit(ON, path, cookie);
      expect(first.status).toBe(307);
      expect(hit(ON, first.location!, first.cookie ?? cookie).status).toBe(200);
    }
  });
});

describe("the middleware under trailingSlash: false", () => {
  const OFF = { ...BASE, trailingSlash: false };

  it("a URL with the slash is answered where it stands; a Location has none", () => {
    expect(hit(OFF, "/de/ueber-uns/", "de")).toMatchObject({ status: 200, location: null });
    expect(hit(OFF, "/de/about/", "de")).toMatchObject({ status: 307, location: "/de/ueber-uns" });
    expect(hit(OFF, "/de/", "en")).toMatchObject({ status: 200, location: null });
  });
});

describe("navigation agrees with the middleware", () => {
  const routing = defineRouting({ ...BASE, trailingSlash: true } as never);

  it("getPathname, getAlternates and the switch path", () => {
    const getPathname = createGetPathname(routing);
    expect(getPathname({ locale: "de", href: "/about" })).toBe("/de/ueber-uns/");
    expect(getPathname({ locale: "de", href: "/" })).toBe("/de/");
    expect(getPathname({ locale: "en", href: "/files/a.pdf" })).toBe("/files/a.pdf");
    expect(getAlternates(routing, { locale: "de", href: "/about" })).toEqual({
      canonical: "/de/ueber-uns/",
      languages: { en: "/about/", de: "/de/ueber-uns/", "x-default": "/about/" },
    });
    expect(switchLocalePath(routing, "/de/ueber-uns/", "de", "en")).toBe("/en/about/");
  });
});

describe("getAlternates gives what getPathname gives for an href written with a slash", () => {
  // A concrete translated path and a template object, both written with one trailing slash
  for (const trailingSlash of [undefined, true, false]) {
    it(`trailingSlash: ${trailingSlash}`, () => {
      const routing = defineRouting({ ...BASE, trailingSlash } as never);
      const getPathname = createGetPathname(routing);
      for (const href of ["/about/", { pathname: "/news/[id]/", params: { id: "42" } }] as const) {
        const url = (locale: string) => getPathname({ locale, href } as never);
        expect(getAlternates(routing, { locale: "de", href } as never)).toEqual({
          canonical: url("de"),
          languages: { en: url("en"), de: url("de"), "x-default": url("en") },
        });
      }
    });
  }

  it("trailingSlash: true and a last segment with a dot: no slash, as getPathname gives", () => {
    const routing = defineRouting({
      ...BASE,
      pathnames: { ...BASE.pathnames, "/feed.xml": { de: "/feed-de.xml" } },
      trailingSlash: true,
    } as never);
    const getPathname = createGetPathname(routing);
    for (const [href, de] of [
      ["/feed.xml/", "/de/feed-de.xml"],
      [{ pathname: "/feed.xml/" }, "/de/feed-de.xml"],
      [{ pathname: "/news/[id]/", params: { id: "a.xml" } }, "/de/neu/a.xml"],
    ] as const) {
      expect(getPathname({ locale: "de", href } as never)).toBe(de);
      expect(getAlternates(routing, { locale: "de", href } as never).canonical).toBe(de);
    }
  });

  it("trailingSlash: false gives no slash; unset keeps the one written", () => {
    const off = defineRouting({ ...BASE, trailingSlash: false } as never);
    expect(getAlternates(off, { locale: "de", href: "/about/" }).canonical).toBe("/de/ueber-uns");
    const unset = defineRouting(BASE as never);
    expect(getAlternates(unset, { locale: "de", href: "/about/" }).canonical).toBe(
      "/de/ueber-uns/",
    );
  });
});

describe("Next's own trailingSlash must agree (slash_mismatch)", () => {
  it("throws where the two differ, naming both", () => {
    vi.stubEnv("__NEXT_TRAILING_SLASH", "false");
    expect(() => defineRouting({ ...BASE, trailingSlash: true } as never)).toThrow(
      "[@comvi/next] `trailingSlash` (true) differs from the framework's own trailing-slash setting, which redirects every URL that disagrees (next.config `trailingSlash`: false): set both to the same value.",
    );
    vi.stubEnv("__NEXT_TRAILING_SLASH", "true");
    expect(() => defineRouting({ ...BASE, trailingSlash: false } as never)).toThrow(
      "(next.config `trailingSlash`: true)",
    );
  });

  it("N3: next.config trailingSlash true with ours unset throws, naming what to set", () => {
    vi.stubEnv("__NEXT_TRAILING_SLASH", "true");
    expect(() => defineRouting(BASE as never)).toThrow("set `trailingSlash: true` in the routing");
  });

  it("N2: with skipTrailingSlashRedirect Next redirects nothing: no check", () => {
    vi.stubEnv("__NEXT_MANUAL_TRAILING_SLASH", "true");
    vi.stubEnv("__NEXT_TRAILING_SLASH", "false");
    expect(() => defineRouting({ ...BASE, trailingSlash: true } as never)).not.toThrow();
    vi.stubEnv("__NEXT_TRAILING_SLASH", "true");
    expect(() => defineRouting(BASE as never)).not.toThrow();
  });

  it("accepts equal settings, and ours unset (as written) with Next's default", () => {
    vi.stubEnv("__NEXT_TRAILING_SLASH", "true");
    expect(() => defineRouting({ ...BASE, trailingSlash: true } as never)).not.toThrow();
    vi.stubEnv("__NEXT_TRAILING_SLASH", "false");
    expect(() => defineRouting(BASE as never)).not.toThrow();
    expect(() => defineRouting({ ...BASE, trailingSlash: false } as never)).not.toThrow();
  });
});
