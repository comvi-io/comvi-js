// @vitest-environment node
/**
 * Lot C1-Next item A: `false` in `pathnames` in the middleware (routing contract 5.3, the
 * critic's revision-10 bullets; the core's `t: 1` / `t: 2`).
 *
 * - `t: 2`, a page outside i18n (`"/admin": false`): with a locale prefix a 404; without one,
 *   at the page's own URL, i18n is bypassed ENTIRELY (no locale header, no cookie, no
 *   rewrite, no redirect); at another URL whose canonical owner is that page, ONE redirect to
 *   the page's URL, unprefixed, writing no cookie.
 * - `t: 1`, a page `false` in the selected locale: with the locale from the prefix or the
 *   app's own detector a 404; otherwise ONE reselection with the same sources in the same
 *   order, skipping a locale where the page has no URL; the page stays the same; no candidate
 *   left: a 404. A reselected answer writes no cookie.
 *
 * The 404 is a rewrite to `/_not-found` (probe 1 of this lot: the app's root not-found with
 * status 404 for document, RSC and prefetch requests on Next 15 and 16, a root catch-all
 * present). It writes no cookie; the locale header names the locale first selected.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";
import type { MiddlewareConfig } from "../src/middleware/types";

const ORIGIN = "https://example.com";
const BASE = { locales: ["en", "de", "fr"], defaultLocale: "en" } as const;

function hit(
  config: MiddlewareConfig,
  path: string,
  { cookie, headers = {} }: { cookie?: string; headers?: Record<string, string> } = {},
) {
  const request = new NextRequest(`${ORIGIN}${path}`, { headers });
  if (cookie) request.cookies.set("comvi_locale", cookie);
  const response = createMiddleware(config)(request);
  const local = (header: string | null) => {
    if (!header) return null;
    const url = new URL(header);
    expect(url.origin).toBe(ORIGIN);
    return url.pathname + url.search;
  };
  return {
    status: response.status,
    location: local(response.headers.get("location")),
    rewrite: local(response.headers.get("x-middleware-rewrite")),
    next: response.headers.get("x-middleware-next"),
    locale: response.headers.get("x-comvi-locale"),
    requestLocale: response.headers.get("x-middleware-request-x-comvi-locale"),
    cookie: response.cookies.get("comvi_locale")?.value ?? null,
  };
}

const NOT_FOUND = { status: 200, location: null, rewrite: "/_not-found", cookie: null };
const BYPASS = {
  status: 200,
  location: null,
  rewrite: null,
  next: "1",
  locale: null,
  requestLocale: null,
  cookie: null,
};

describe("t 2: a page outside i18n", () => {
  const ADMIN = { "/admin": false } as const;

  for (const localePrefix of ["as-needed", "always", "never"] as const) {
    it(`/admin under ${localePrefix}, cookie de, Accept-Language fr: bypassed entirely`, () => {
      const answer = hit({ ...BASE, localePrefix, pathnames: ADMIN }, "/admin", {
        cookie: "de",
        headers: { "accept-language": "fr" },
      });
      expect(answer).toStrictEqual(BYPASS);
    });
  }

  it("/admin/ (one trailing slash) and /admin?x=1 are its own URL too", () => {
    const config = { ...BASE, pathnames: ADMIN };
    expect(hit(config, "/admin/", { cookie: "de" })).toStrictEqual(BYPASS);
    expect(hit(config, "/admin?x=1", { headers: { "accept-language": "de" } })).toStrictEqual(
      BYPASS,
    );
  });

  it("no cookie yet and Accept-Language de: still nothing written", () => {
    const answer = hit({ ...BASE, pathnames: ADMIN }, "/admin", {
      headers: { "accept-language": "de" },
    });
    expect(answer).toStrictEqual(BYPASS);
  });

  for (const path of ["/de/admin", "/en/admin", "/fr/admin/"]) {
    it(`${path}: a locale prefix in front of a page outside i18n is a 404, nothing written`, () => {
      const answer = hit({ ...BASE, pathnames: ADMIN }, path, { cookie: "fr" });
      // Fix round item 7: the target is `/_not-found` exactly, a trailing slash or not (a
      // request may carry one under `skipTrailingSlashRedirect`).
      expect(answer).toMatchObject(NOT_FOUND);
    });
  }

  it("/de/admin under always and never: 404 too", () => {
    for (const localePrefix of ["always", "never"] as const)
      expect(
        hit({ ...BASE, localePrefix, pathnames: ADMIN }, "/de/admin", { cookie: "en" }),
      ).toMatchObject(NOT_FOUND);
  });

  it("a whole section: /admin/[...path] false bypasses /admin/users/7", () => {
    const answer = hit({ ...BASE, pathnames: { "/admin/[...path]": false } }, "/admin/users/7", {
      cookie: "de",
    });
    expect(answer).toStrictEqual(BYPASS);
  });

  it("deeper paths inherit nothing: /admin/users is the default locale's page", () => {
    const answer = hit({ ...BASE, pathnames: ADMIN }, "/admin/users", { cookie: "de" });
    expect(answer).toMatchObject({ status: 200, rewrite: "/en/admin/users", locale: "en" });
  });

  it("the canonical owner of what the request named is outside i18n: one unprefixed redirect, no cookie", () => {
    // Under `never`, `/k/admin` is the German record of `/c/[x]` with x = admin, whose
    // canonical path `/c/admin` is its own page, outside i18n.
    const config = {
      ...BASE,
      localePrefix: "never" as const,
      pathnames: { "/c/[x]": { de: "/k/[x]" }, "/c/admin": false as const },
    };
    const answer = hit(config, "/k/admin?q=1", { cookie: "en" });
    expect(answer).toMatchObject({ status: 307, location: "/c/admin?q=1", cookie: null });
    // And the redirect's target is the page's own URL: bypassed.
    expect(hit(config, "/c/admin?q=1", { cookie: "en" })).toStrictEqual(BYPASS);
  });
});

describe("t 1: a page false in the selected locale", () => {
  const ABOUT = { "/about": { de: false, fr: "/a-propos" } } as const;
  const ALL = { redirectOn: "all" } as const;

  it("/de/about: the locale is the prefix's: 404, the cookie (en) not moved to de", () => {
    const answer = hit({ ...BASE, pathnames: ABOUT }, "/de/about", { cookie: "en" });
    expect(answer).toMatchObject({ ...NOT_FOUND, locale: "de" });
  });

  it("/de/about/ (a trailing slash): the 404 target has none", () => {
    const answer = hit({ ...BASE, pathnames: ABOUT }, "/de/about/?x=1");
    expect(answer).toMatchObject({ ...NOT_FOUND, rewrite: "/_not-found?x=1", locale: "de" });
  });

  it("/de/about under always: 404", () => {
    const answer = hit({ ...BASE, localePrefix: "always", pathnames: ABOUT }, "/de/about");
    expect(answer).toMatchObject({ ...NOT_FOUND, locale: "de" });
  });

  it('/about under "all" with a de cookie: reselected to the default locale\'s page, no cookie', () => {
    const answer = hit({ ...BASE, localeDetection: ALL, pathnames: ABOUT }, "/about", {
      cookie: "de",
    });
    expect(answer).toMatchObject({
      status: 200,
      location: null,
      rewrite: "/en/about",
      locale: "en",
      requestLocale: "en",
      cookie: null,
    });
  });

  it('/about under "all", cookie de, Accept-Language fr: the next source in order, one redirect, no cookie', () => {
    const answer = hit({ ...BASE, localeDetection: ALL, pathnames: ABOUT }, "/about", {
      cookie: "de",
      headers: { "accept-language": "fr" },
    });
    expect(answer).toMatchObject({ status: 307, location: "/fr/a-propos", cookie: null });
  });

  it("the order is the configured one: accept-language before the cookie picks fr over a skipped de", () => {
    const answer = hit(
      {
        ...BASE,
        localeDetection: { ...ALL, order: ["accept-language", "cookie"] },
        pathnames: { "/about": { de: false, en: false, fr: "/a-propos" } },
      },
      "/about",
      { cookie: "fr", headers: { "accept-language": "de" } },
    );
    expect(answer).toMatchObject({ status: 307, location: "/fr/a-propos", cookie: null });
  });

  it('/about under "all", de and the default switched off, no other source: 404 in de', () => {
    const answer = hit(
      { ...BASE, localeDetection: ALL, pathnames: { "/about": { de: false, en: false } } },
      "/about",
      { cookie: "de" },
    );
    expect(answer).toMatchObject({ ...NOT_FOUND, locale: "de" });
  });

  it("the app's own detector chose de: 404, no reselection", () => {
    const answer = hit({ ...BASE, pathnames: ABOUT, detectLocale: () => "de" }, "/about", {
      headers: { "accept-language": "fr" },
    });
    expect(answer).toMatchObject({ ...NOT_FOUND, locale: "de" });
  });

  it("a locale whose URL of the page is another page's is skipped by the reselection too", () => {
    // fr has no URL of /blog/[slug] with slug `neu`: `/article/neu` is the `/news` page there.
    const answer = hit(
      {
        ...BASE,
        localeDetection: ALL,
        pathnames: {
          "/blog/[slug]": { de: false, fr: "/article/[slug]" },
          "/news": { fr: "/article/neu" },
        },
      },
      "/blog/neu",
      { cookie: "de", headers: { "accept-language": "fr" } },
    );
    expect(answer).toMatchObject({ status: 200, rewrite: "/en/blog/neu", locale: "en" });
  });

  it("a client-router fetch (Sec-Fetch-Dest: empty) of /de/about is the same 404", () => {
    const answer = hit({ ...BASE, pathnames: ABOUT }, "/de/about", {
      headers: { "sec-fetch-dest": "empty", rsc: "1" },
    });
    expect(answer).toMatchObject({ ...NOT_FOUND, locale: "de" });
  });

  it("an enabled locale is unchanged: /fr/a-propos renders, the cookie is recorded", () => {
    const answer = hit({ ...BASE, pathnames: ABOUT }, "/fr/a-propos", { cookie: "en" });
    expect(answer).toMatchObject({ status: 200, rewrite: "/fr/about", cookie: "fr" });
  });
});

describe("X1: the reselection matches Accept-Language against the locales the page has", () => {
  const ALWAYS = { ...BASE, localePrefix: "always" } as const;

  it('{ en: false } with "en,de;q=0.5": de, not a 404', () => {
    const config = { ...ALWAYS, pathnames: { "/only": { en: false as const } } };
    expect(hit(config, "/only", { headers: { "accept-language": "en,de;q=0.5" } })).toMatchObject({
      status: 307,
      location: "/de/only",
      cookie: null,
    });
  });

  it('{ de: false } with "de,fr;q=0.5": fr, not the default', () => {
    const config = { ...ALWAYS, pathnames: { "/only": { de: false as const } } };
    expect(hit(config, "/only", { headers: { "accept-language": "de,fr;q=0.5" } })).toMatchObject({
      status: 307,
      location: "/fr/only",
      cookie: null,
    });
  });
});
