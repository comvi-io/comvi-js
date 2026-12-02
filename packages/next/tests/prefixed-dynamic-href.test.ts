/**
 * The row Nuxt's `useLocalePath` shares (`nuxt/tests/c1-locale-params.test.ts`): a path written
 * with a locale's prefix is read in THAT locale, as the middleware reads it.
 */
import { describe, expect, it } from "vitest";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";

const routing = defineRouting({
  locales: ["en", "de", "uk"],
  defaultLocale: "en",
  pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } },
});

describe("a prefixed dynamic href is read in its prefix's locale", () => {
  it("/de/artikel/hello in en is /blog/hello", () => {
    const getPathname = createGetPathname(routing);
    expect(getPathname({ locale: "en", href: "/de/artikel/hello" })).toBe("/blog/hello");
    expect(getPathname({ locale: "uk", href: "/de/artikel/hello?x=1#h" })).toBe(
      "/uk/blog/hello?x=1#h",
    );
  });
});
