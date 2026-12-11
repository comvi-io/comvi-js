// @vitest-environment node
/**
 * The server helpers with a domain's own `localePrefix`, and `getPathname({ forcePrefix })`.
 * next-intl 4: `applyPathnamePrefix` (`navigation/shared/utils.js`) lets the domain that lists
 * the locale override the mode, and `forcePrefix` (`createSharedNavigationFns.js`) forces the
 * prefix. Here the mode is the URL's DESTINATION's (this domain when it serves the locale, else
 * the locale's home), and `forcePrefix: true` is the named switch of `redirect({ forcePrefix })`
 * and `<Link locale>`: the prefix in every mode; `false` is the same as unset.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as unknown[][]);
vi.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => {
    calls.push(args);
    throw new Error("NEXT_REDIRECT");
  },
}));

const { createRedirect } = await import("../src/routing/redirect");
const { createGetPathname, defineRouting } = await import("../src/routing/defineRouting");
const { getAlternates } = await import("../src/routing/alternates");
const { domains } = await import("../src/routing/domains");

const routing = defineRouting({
  locales: ["en", "de", "fr", "it"],
  defaultLocale: "en",
  pathnames: { "/about": { de: "/ueber-uns", it: "/chi-siamo" } },
  domains: [
    { domain: "a.test", defaultLocale: "en", locales: ["en", "de"], localePrefix: "always" },
    { domain: "b.test", defaultLocale: "de", locales: ["de"] },
    { domain: "c.test", defaultLocale: "fr", locales: ["fr", "it"], localePrefix: "never" },
  ],
  use: [domains()],
});
const getPathname = createGetPathname(routing);

beforeEach(() => {
  calls.length = 0;
});

describe("getPathname with a domain's own mode", () => {
  it("on the host: a.test always (its default too), b.test as-needed, c.test never", () => {
    expect(getPathname({ href: "/about", locale: "en", domain: "a.test" })).toBe("/en/about");
    expect(getPathname({ href: "/about", locale: "de", domain: "a.test" })).toBe("/de/ueber-uns");
    expect(getPathname({ href: "/about", locale: "de", domain: "b.test" })).toBe("/ueber-uns");
    expect(getPathname({ href: "/about", locale: "it", domain: "c.test" })).toBe("/chi-siamo");
  });
  it("to another domain: its mode; a `never` domain gets the transit prefix", () => {
    expect(getPathname({ href: "/about", locale: "en", domain: "c.test" })).toBe(
      "https://a.test/en/about",
    );
    expect(getPathname({ href: "/about", locale: "it", domain: "a.test" })).toBe(
      "https://c.test/it/chi-siamo",
    );
  });
  it("without a domain: the locale's home in ITS mode", () => {
    expect(getPathname({ href: "/about", locale: "en" })).toBe("https://a.test/en/about");
    expect(getPathname({ href: "/about", locale: "it" })).toBe("https://c.test/it/chi-siamo");
  });
  it("forcePrefix on a `never` domain: the named switch, prefixed", () => {
    expect(getPathname({ href: "/about", locale: "it", domain: "c.test", forcePrefix: true })).toBe(
      "/it/chi-siamo",
    );
  });
  it("getAlternates: each locale on its home in its mode, one hreflang per `never` URL", () => {
    expect(getAlternates(routing, { locale: "en", href: "/about" }).languages).toEqual({
      en: "https://a.test/en/about",
      de: "https://b.test/ueber-uns",
      fr: "https://c.test/about",
      it: "https://c.test/chi-siamo",
      "x-default": "https://a.test/en/about",
    });
  });
});

describe("redirect with a domain's own mode", () => {
  const { redirect } = createRedirect(routing);
  it("the same URL as getPathname", () => {
    for (const [locale, domain] of [
      ["en", "a.test"],
      ["it", "c.test"],
      ["it", "a.test"],
      ["de", "c.test"],
    ] as const) {
      expect(() => redirect({ href: "/about", locale, domain })).toThrow("NEXT_REDIRECT");
      expect(calls.at(-1)![0]).toBe(getPathname({ href: "/about", locale, domain }));
    }
  });
});

describe("getPathname({ forcePrefix }) (F6)", () => {
  const plain = createGetPathname(
    defineRouting({
      locales: ["en", "de"],
      defaultLocale: "en",
      pathnames: { "/about": { de: "/ueber-uns" }, "/admin": false },
    }),
  );
  const never = createGetPathname(
    defineRouting({ locales: ["en", "de"], defaultLocale: "en", localePrefix: "never" }),
  );
  it("as-needed: the default locale's prefix too", () => {
    expect(plain({ href: "/about", locale: "en" })).toBe("/about");
    expect(plain({ href: "/about", locale: "en", forcePrefix: true })).toBe("/en/about");
    expect(plain({ href: "/about", locale: "de", forcePrefix: true })).toBe("/de/ueber-uns");
  });
  it("never: prefixed (the middleware records the locale and drops it)", () => {
    expect(never({ href: "/x", locale: "de" })).toBe("/x");
    expect(never({ href: "/x", locale: "de", forcePrefix: true })).toBe("/de/x");
  });
  it("false is unset", () => {
    expect(plain({ href: "/about", locale: "de", forcePrefix: false })).toBe("/de/ueber-uns");
    expect(plain({ href: "/about", locale: "en", forcePrefix: false })).toBe("/about");
  });
  it("a page outside i18n has no named-switch URL (`redirect({ forcePrefix })` throws no_url)", () => {
    expect(plain({ href: "/admin", locale: "de" })).toBe("/admin");
    expect(plain({ href: "/admin", locale: "de", forcePrefix: true })).toBe("");
  });
  it("is what redirect({ forcePrefix }) navigates to", () => {
    const { redirect } = createRedirect(
      defineRouting({ locales: ["en", "de"], defaultLocale: "en" }),
    );
    expect(() => redirect({ href: "/x", locale: "en", forcePrefix: true })).toThrow(
      "NEXT_REDIRECT",
    );
    expect(calls.at(-1)![0]).toBe("/en/x");
  });
});
