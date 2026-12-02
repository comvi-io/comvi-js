// @vitest-environment node
/**
 * A redirect whose target can depend on the visitor (the app's own detector, a cookie, a header)
 * is temporary and private: 307 with `Cache-Control: private, no-store`, whatever
 * `redirectStatusCode` says. The configured status applies only to a redirect the URL alone
 * decides, and that one sets no `Cache-Control`.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";

const base = {
  locales: ["en", "de"],
  defaultLocale: "en",
  redirectStatusCode: 308,
  pathnames: { "/about": { de: "/ueber" }, "/admin": false },
};

const hit = (config: object, path: string, headers: Record<string, string> = {}) => {
  const request = new NextRequest(`https://example.com${path}`, {
    headers: { host: "example.com", "sec-fetch-dest": "document", ...headers },
  });
  const response = createMiddleware(config as never)(request);
  return {
    status: response.status,
    location:
      response.headers.get("location") && new URL(response.headers.get("location")!).pathname,
    cache: response.headers.get("cache-control"),
  };
};

describe("a redirect the visitor can change is 307 and private", () => {
  const detector = {
    ...base,
    detectLocale: (request: NextRequest) => request.headers.get("x-test-locale") ?? undefined,
  };

  it("with the app's detector: both answers for /de/about are 307, private, no-store", () => {
    expect(hit(detector, "/de/about")).toEqual({
      status: 307,
      location: "/de/ueber",
      cache: "private, no-store",
    });
    expect(hit(detector, "/de/about", { "x-test-locale": "en" })).toEqual({
      status: 307,
      location: "/about",
      cache: "private, no-store",
    });
  });

  it("with the app's detector: the redirect to a page outside i18n is 307, private", () => {
    // Under `never`, `/k/admin` is the German record of `/c/[x]`, whose canonical path
    // `/c/admin` is its own page, outside i18n.
    const never = {
      ...detector,
      localePrefix: "never",
      pathnames: { "/c/[x]": { de: "/k/[x]" }, "/c/admin": false },
    };
    expect(hit(never, "/k/admin")).toEqual({
      status: 307,
      location: "/c/admin",
      cache: "private, no-store",
    });
  });

  it("a locale from the cookie: 307, private, no-store", () => {
    expect(hit(base, "/", { cookie: "comvi_locale=de" })).toEqual({
      status: 307,
      location: "/de",
      cache: "private, no-store",
    });
  });

  it("a locale from Accept-Language: 307, private, no-store", () => {
    expect(hit(base, "/", { "accept-language": "de" })).toMatchObject({
      status: 307,
      cache: "private, no-store",
    });
  });

  it("without a detector, a prefixed URL the path alone decides: the configured 308, no Cache-Control", () => {
    expect(hit(base, "/de/about")).toEqual({ status: 308, location: "/de/ueber", cache: null });
  });
});
