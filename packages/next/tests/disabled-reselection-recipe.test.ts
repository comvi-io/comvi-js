// @vitest-environment node
/**
 * Lot C1-Next fix round item 12: the one reselection keeps a candidate only where the page has
 * a URL in that locale (the core's `hasUrl` with the routing's locales, the URL-level identity
 * rule included). Asserted by behaviour: the locale the reselection lands on.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";

const answer = (path: string, cookie: string, acceptLanguage?: string) => {
  const middleware = createMiddleware({
    locales: ["en", "de", "fr"],
    defaultLocale: "en",
    localeDetection: { redirectOn: "all" },
    pathnames: {
      "/about": { de: false, fr: "/a-propos" },
      "/blog/[slug]": { de: false, fr: "/article/[slug]" },
      "/news": { fr: "/article/neu" },
    },
  });
  const request = new NextRequest(`https://example.com${path}`, {
    headers: acceptLanguage ? { "accept-language": acceptLanguage } : {},
  });
  request.cookies.set("comvi_locale", cookie);
  const response = middleware(request);
  return {
    locale: response.headers.get("x-comvi-locale"),
    location: response.headers.get("location"),
    rewrite: response.headers.get("x-middleware-rewrite"),
  };
};

describe("the reselection lands on a locale where the page has a URL", () => {
  it("cookie de (switched off) and Accept-Language fr: the French page", () => {
    expect(answer("/about", "de", "fr")).toMatchObject({
      locale: "fr",
      location: "https://example.com/fr/a-propos",
    });
  });

  it("fr skipped where the page's French URL is another page's: the default locale's page", () => {
    expect(answer("/blog/neu", "de", "fr")).toMatchObject({
      locale: "en",
      rewrite: "https://example.com/en/blog/neu",
    });
  });
});
