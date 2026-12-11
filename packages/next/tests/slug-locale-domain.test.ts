// @vitest-environment node
/**
 * Under `never` a localized slug that belongs to one locale names it. With domains, "one
 * locale" is counted among the request domain's locales: a slug that another domain's locale
 * also uses (EN's `/en/info` on a.test, `always`) still names the locale of this domain (IT's
 * `/info` on c.test, `never`).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware";
import { defineRouting } from "../src/routing/defineRouting";
import { domains } from "../src/routing/domains";

const routing = defineRouting({
  locales: ["en", "fr", "it"],
  defaultLocale: "en",
  localePrefix: "always",
  pathnames: {
    "/contact": { en: "/info", fr: "/contact", it: "/contatto" },
    "/about": { fr: "/a-propos", it: "/info" },
  },
  domains: [
    { domain: "a.test", defaultLocale: "en", locales: ["en"] },
    { domain: "c.test", defaultLocale: "fr", locales: ["fr", "it"], localePrefix: "never" },
  ],
  use: [domains()],
});

const hit = (path: string, host: string) => {
  const request = new NextRequest(`https://${host}${path}`, {
    headers: { host, "sec-fetch-dest": "document" },
  } as never);
  const response = createMiddleware(routing)(request);
  const rewrite = response.headers.get("x-middleware-rewrite");
  return {
    status: response.status,
    location: response.headers.get("location"),
    rewrite: rewrite ? new URL(rewrite).pathname : null,
    locale: response.headers.get("x-comvi-locale"),
  };
};

describe("a slug's locale under a domain's `never`, among the domain's locales", () => {
  it("c.test /info (IT's slug; EN's on a.test) → the IT page, in IT", () => {
    const out = hit("/info", "c.test");

    expect(out).toEqual({ status: 200, location: null, rewrite: "/it/about", locale: "it" });
  });

  it("c.test /a-propos (FR's only) → the FR page, in FR", () => {
    const out = hit("/a-propos", "c.test");

    expect(out).toEqual({ status: 200, location: null, rewrite: "/fr/about", locale: "fr" });
  });
});
