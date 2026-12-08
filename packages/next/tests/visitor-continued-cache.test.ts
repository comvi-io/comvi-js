// @vitest-environment node
/**
 * Cold pass 5, L3: a continued response (the page, rewritten or not) whose locale can depend on
 * the visitor is private, as the redirect and the routing's 404 are: `/` with no cookie is the
 * English page for one visitor and a redirect to `/uk` for the next, so a shared cache must not
 * keep it (Next serves a static page with `s-maxage`). One rule for all three: the app's
 * detector, a reselection, or a locale detection chose (not the path, not the unprefixed URL's
 * implied default). A URL that names its locale keeps Next's own caching.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";

const base = { locales: ["en", "uk"], defaultLocale: "en" };

const hit = (config: object, path: string, headers: Record<string, string> = {}) => {
  const request = new NextRequest(`https://example.com${path}`, {
    headers: { host: "example.com", "sec-fetch-dest": "document", ...headers },
  });
  const response = createMiddleware(config as never)(request);
  return {
    status: response.status,
    location: response.headers.get("location"),
    cache: response.headers.get("cache-control"),
  };
};
const PAGE = (cache: string | null) => ({ status: 200, location: null, cache });

describe("a continued response the visitor can change is private", () => {
  it("defaults: / with no cookie is the default locale's page, private, no-store", () => {
    expect(hit(base, "/")).toEqual(PAGE("private, no-store"));
  });

  it("defaults: a prefixed URL and an unprefixed non-root URL keep Next's caching", () => {
    expect(hit(base, "/products")).toEqual(PAGE(null));
    expect(hit(base, "/uk/products")).toEqual(PAGE(null));
    // A cookie does not change that: the URL alone decides these.
    expect(hit(base, "/products", { cookie: "comvi_locale=uk" })).toEqual(PAGE(null));
  });

  it("localePrefix never with detection: the page's locale is the visitor's, private", () => {
    const never = { ...base, localePrefix: "never" };
    expect(hit(never, "/products")).toEqual(PAGE("private, no-store"));
    expect(hit(never, "/products", { cookie: "comvi_locale=uk" })).toEqual(
      PAGE("private, no-store"),
    );
  });

  it("localeDetection false: / is the default locale for everyone, untouched", () => {
    expect(hit({ ...base, localeDetection: false }, "/")).toEqual(PAGE(null));
    const never = { ...base, localePrefix: "never", localeDetection: false };
    expect(hit(never, "/products")).toEqual(PAGE(null));
  });

  it("the app's detector: every answer is private, a prefixed URL's too", () => {
    const detector = { ...base, detectLocale: () => undefined };
    expect(hit(detector, "/uk/products")).toEqual(PAGE("private, no-store"));
    expect(hit(detector, "/products")).toEqual(PAGE("private, no-store"));
  });

  it("a reselected page (redirectOn all, no URL in the cookie's locale) is private", () => {
    const all = {
      ...base,
      pathnames: { "/only": { uk: false } },
      localeDetection: { redirectOn: "all" },
    };
    const request = new NextRequest("https://example.com/only", {
      headers: { host: "example.com", "sec-fetch-dest": "document", cookie: "comvi_locale=uk" },
    });
    const response = createMiddleware(all as never)(request);
    // The English page, not the routing's 404 (a rewrite to `/_not-found`, private too).
    expect(new URL(response.headers.get("x-middleware-rewrite")!).pathname).toBe("/en/only");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
