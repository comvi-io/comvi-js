/**
 * Fix round C2: the documented matcher skips a path with a dot in any segment, so the
 * middleware never sees such a `pathnames` URL. `defineRouting` warns in development, naming
 * the entry; a dot is not an error (a wider matcher serves it: README, smoke 12).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineRouting } from "../src/routing/defineRouting";

afterEach(() => vi.restoreAllMocks());

describe("a dot in the last segment of a key or a value warns in development", () => {
  it.each([
    [{ "/readme": { de: "/liesmich.json" } }, '`pathnames["/readme"]["de"]` ("/liesmich.json")'],
    [{ "/feed.xml": {} }, '`pathnames["/feed.xml"]` ("/feed.xml")'],
  ])("%j", (pathnames, where) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    defineRouting({ locales: ["en", "de"], defaultLocale: "en", pathnames });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain(where);
    expect(warn.mock.calls[0]![0]).toContain("matcher");
  });

  it("a dot in an earlier segment warns too (the matcher skips a dot in any segment)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    defineRouting({
      locales: ["en", "de"],
      defaultLocale: "en",
      pathnames: { "/v1.2/about": { de: "/v1.2/ueber-uns" } },
    });
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("no dot, or a dot only in a parameter's value: no warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    defineRouting({
      locales: ["en", "de"],
      defaultLocale: "en",
      pathnames: { "/about": { de: "/ueber-uns" }, "/blog/[slug]": {} },
    });
    expect(warn).not.toHaveBeenCalled();
  });
});

/**
 * Fix round C1 (named limit): a displaced key whose path is ANOTHER page's URL in that locale.
 * A prerendered page is rendered at its internal path (`/de` + the key), which Next's
 * `usePathname` gives on the server; that path is also the other page's German URL, so the
 * server reads the other page and hydration mismatches. `defineRouting` warns in development.
 */
describe("a displaced key that is another page's URL in that locale warns in development", () => {
  it("names both entries and the locale", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    defineRouting({
      locales: ["en", "de"],
      defaultLocale: "en",
      pathnames: { "/blog/old": { de: "/alt" }, "/archive/[id]": { de: "/blog/[id]" } },
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain(
      '`pathnames["/blog/old"]` is displaced in "de" by "/alt", and "/blog/old" is the "de" URL of `pathnames["/archive/[id]"]`',
    );
  });

  it("a displaced key no other page's record matches: no warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    defineRouting({
      locales: ["en", "de"],
      defaultLocale: "en",
      pathnames: { "/blog/old": { de: "/alt" }, "/archive/[id]": { de: "/archiv/[id]" } },
    });
    expect(warn).not.toHaveBeenCalled();
  });
});
