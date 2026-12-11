/**
 * The row Nuxt's `useLocalePath` keeps (`nuxt/tests/c1-locale-params.test.ts`): Nuxt reads a
 * path written with a locale's prefix in THAT locale. 0.8: Next's helpers take a key (or a path
 * without the prefix) and hand a localized URL over as written, as next-intl does
 * (`docs/design/next-nuxt-parity.md`).
 */
import { describe, expect, it, vi } from "vitest";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";

const routing = defineRouting({
  locales: ["en", "de", "uk"],
  defaultLocale: "en",
  pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } },
});

describe("a prefixed dynamic href goes as written", () => {
  it("/de/artikel/hello in en is /de/artikel/hello, with a development warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const getPathname = createGetPathname(routing);

    expect(getPathname({ locale: "en", href: "/de/artikel/hello" })).toBe("/de/artikel/hello");
    expect(warn.mock.calls[0]![0]).toContain('"/de/artikel/hello" starts with the prefix of "de"');
  });

  it("the key is the page in every locale", () => {
    const getPathname = createGetPathname(routing);

    expect(getPathname({ locale: "uk", href: "/blog/hello?x=1#h" })).toBe("/uk/blog/hello?x=1#h");
  });
});
