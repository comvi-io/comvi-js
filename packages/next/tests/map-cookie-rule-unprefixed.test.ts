/**
 * With domains the map's cookie rule reads the page being left with the shared unprefixed
 * locales (the domain defaults), as the middleware reads it: `/artikel/hello` read in English is
 * the blog post through German's record. Read without them it is no page, and a switch from it
 * to the German post would not record German.
 */
import { describe, expect, it } from "vitest";
// O10: the map's cookie rule is opt-in: `<MapCookieRule/>` mounted for every test.
import { withMapCookieRule } from "./helpers/opt-ins";
withMapCookieRule();
import { cookieAfterNavigation } from "../src/routing/context";
import { defineRouting } from "../src/routing/defineRouting";
import { domains } from "../src/routing/domains";
import { withTable } from "./helpers/table";

describe("the cookie rule reads the page left with the domains' unprefixed locales", () => {
  // as the routing provider holds it: with the map's table
  const routing = withTable(
    defineRouting({
      locales: ["en", "de", "uk"],
      defaultLocale: "en",
      localePrefix: "as-needed",
      domains: [
        { domain: "a.test", defaultLocale: "en", locales: ["en", "de", "uk"] },
        { domain: "b.test", defaultLocale: "de", locales: ["de", "en", "uk"] },
      ],
      use: [domains()],
      pathnames: { "/blog/[slug]": { de: "/artikel/[slug]", uk: false } },
    } as never) as never,
  );
  // a.test: every locale here, English unprefixed; the table shared with b.test's German
  const dest = { destOf: () => ({ d: "en" }), unprefixed: ["en", "de"] };

  it("/artikel/hello (en) → /de/artikel/hello is a switch of the same post: de, over a uk cookie", () => {
    expect(
      cookieAfterNavigation(routing, "en", "de", "/de/artikel/hello", "/artikel/hello", "uk", dest),
    ).toBe("de");
  });

  it("another post keeps the cookie", () => {
    expect(
      cookieAfterNavigation(routing, "en", "de", "/de/artikel/other", "/artikel/hello", "uk", dest),
    ).toBeUndefined();
  });
});
