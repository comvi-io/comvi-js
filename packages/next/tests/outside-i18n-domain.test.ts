// @vitest-environment node
/**
 * A page outside i18n (`"/admin": false`) on another domain: its URL is the page's one URL on
 * the destination, never with a transit prefix (`/fr/admin`), whatever the routing's mode; the
 * destination's middleware answers that URL (a prefixed one is a 404 there).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { domains } from "../src/routing/domains";
import type { LocalePrefixMode } from "../src/routing/types";

const MODES: LocalePrefixMode[] = ["always", "as-needed", "never", "prefix-and-default"];

const routingIn = (localePrefix: LocalePrefixMode) =>
  defineRouting({
    locales: ["en", "fr"],
    defaultLocale: "en",
    localePrefix,
    pathnames: { "/admin": false, "/about": { fr: "/a-propos" } },
    domains: [
      { domain: "a.test", defaultLocale: "en", locales: ["en"] },
      { domain: "c.test", defaultLocale: "fr", locales: ["fr"] },
    ],
    use: [domains()],
  });

describe("a page outside i18n, linked from another domain", () => {
  it.each(MODES)("%s: getPathname → the page's URL on the destination, no prefix", (mode) => {
    const getPathname = createGetPathname(routingIn(mode));

    const url = getPathname({ href: "/admin", locale: "fr", domain: "a.test" });

    expect(url).toBe("https://c.test/admin");
  });

  it.each(MODES)(
    "%s: the destination's middleware answers that URL (the page, not a 404)",
    (mode) => {
      const routing = routingIn(mode);
      const url = createGetPathname(routing)({ href: "/admin", locale: "fr", domain: "a.test" });
      const request = new NextRequest(url, {
        headers: { host: "c.test", "sec-fetch-dest": "document" },
      } as never);

      const response = createMiddleware(routing)(request);

      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
      // a 404 is a rewrite to Next's not-found page; the page outside i18n is served as it is
      expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    },
  );
});
