// @vitest-environment node
/**
 * Routing contract 5.1 (lot D2 C): `createRedirect(routing)` from the `@comvi/next` root's
 * server build gives `redirect({ href, locale, forcePrefix? }, type?)`, Next's `redirect`
 * after the ONE URL helper (`urlOf`, what `<Link>` and `getPathname` use). `locale` is
 * required (no implicit locale on the Next server); `forcePrefix` is the named-switch rule;
 * the base path is Next's to add. An href with no URL in the locale is a bug, not a redirect
 * to nowhere: `no_url`, naming the locale (never the href, which may carry a token).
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
const { defineRouting } = await import("../src/routing/defineRouting");

const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: {
    "/about": { de: "/ueber-uns" },
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/only-en": { de: false },
    "/admin": false,
  },
});

const target = (run: () => unknown) => {
  expect(run).toThrow("NEXT_REDIRECT");
  return calls.at(-1);
};

beforeEach(() => {
  calls.length = 0;
});

describe("createRedirect with domains (5.4)", () => {
  it("domain: a locale of another domain is an absolute URL on its home; unset: the home, absolute", async () => {
    const { domains } = await import("../src/routing/domains");
    const { redirect } = createRedirect(
      defineRouting({
        locales: ["en", "de"],
        defaultLocale: "en",
        domains: [
          { domain: "a.test", defaultLocale: "en", locales: ["en"] },
          { domain: "b.test", defaultLocale: "de", locales: ["de"] },
        ],
        use: [domains()],
      }),
    );
    expect(target(() => redirect({ href: "/about", locale: "de", domain: "a.test" }))![0]).toBe(
      "https://b.test/about",
    );
    expect(
      target(() =>
        redirect({ href: "/about", locale: "de", domain: "a.test", forcePrefix: true }),
      )![0],
    ).toBe("https://b.test/de/about");
    expect(target(() => redirect({ href: "/about", locale: "de", domain: "b.test" }))![0]).toBe(
      "/about",
    );
    // without a domain: the locale's home, absolute
    expect(target(() => redirect({ href: "/about", locale: "de" }))![0]).toBe(
      "https://b.test/about",
    );
  });
});

describe("createRedirect", () => {
  const { redirect } = createRedirect(routing);

  it("returns redirect only (permanentRedirect: Next's own with getPathname)", () => {
    expect(Object.keys(createRedirect(routing))).toEqual(["redirect"]);
  });

  it("a string href, localized; Next's type passes through", () => {
    expect(target(() => redirect({ href: "/about", locale: "de" }))).toEqual([
      "/de/ueber-uns",
      undefined,
    ]);
    expect(
      target(() => redirect({ href: "/about?x=1#h", locale: "en" }, "replace" as never)),
    ).toEqual(["/about?x=1#h", "replace"]);
  });

  it("a template href with params", () => {
    expect(
      target(() =>
        redirect({ href: { pathname: "/blog/[slug]", params: { slug: "a b" } }, locale: "de" }),
      ),
    ).toEqual(["/de/artikel/a%20b", undefined]);
  });

  it("forcePrefix is the named switch: the prefix for the default locale too", () => {
    expect(target(() => redirect({ href: "/about", locale: "en", forcePrefix: true }))).toEqual([
      "/en/about",
      undefined,
    ]);
    const never = defineRouting({
      locales: ["en", "de"],
      defaultLocale: "en",
      localePrefix: "never",
    });
    expect(
      target(() => createRedirect(never).redirect({ href: "/x", locale: "de", forcePrefix: true })),
    ).toEqual(["/de/x", undefined]);
    expect(target(() => createRedirect(never).redirect({ href: "/x", locale: "de" }))).toEqual([
      "/x",
      undefined,
    ]);
  });

  it("trailingSlash applies; the base path is never added (Next adds it)", () => {
    const slash = defineRouting({
      locales: ["en", "de"],
      defaultLocale: "en",
      trailingSlash: true,
    });
    expect(target(() => createRedirect(slash).redirect({ href: "/", locale: "de" }))).toEqual([
      "/de/",
      undefined,
    ]);
  });

  it("no URL in the locale throws no_url, naming the locale", () => {
    for (const [href, locale] of [
      ["", "de"],
      ["/only-en", "de"],
    ] as const)
      expect(() => redirect({ href, locale })).toThrow(
        expect.objectContaining({
          code: "no_url",
          message: `[@comvi/next] \`redirect\` href in "${locale}" has no URL in that locale: the page is \`false\` there, or its URL there is another page's, or the href is "".`,
        }),
      );
    expect(() => redirect({ href: "/admin", locale: "de", forcePrefix: true })).toThrow(
      expect.objectContaining({ code: "no_url" }),
    );
    expect(calls).toEqual([]);
  });

  it("a page outside i18n is its one URL", () => {
    expect(target(() => redirect({ href: "/admin", locale: "de" }))).toEqual(["/admin", undefined]);
  });

  it("a locale outside the routing throws unknown_locale", () => {
    expect(() => redirect({ href: "/about", locale: "fr" as "de" })).toThrow(
      expect.objectContaining({
        code: "unknown_locale",
        message: '[@comvi/next] `redirect` locale ("fr") names a locale that is not in `locales`.',
      }),
    );
  });
});

describe("createRedirect: an origin-less href that leaves the site (the href rule)", () => {
  it.each([
    ["\\\\evil.com"],
    ["//evil.com"],
    [{ pathname: "//evil.com" }],
    [{ pathname: "https:\\\\evil.com" }],
    [{ pathname: "https:/\\evil.com", query: { a: "1" } }],
    [{ pathname: "http:evil.com" }],
    [{ pathname: "ftp:evil.com" }],
    [{ host: "evil.com", pathname: "/x" }],
  ])("href %j → no URL: throws no_url, no Location", (href) => {
    calls.length = 0;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { redirect } = createRedirect(routing);

    expect(() => redirect({ href: href as never, locale: "de" })).toThrow(
      expect.objectContaining({ code: "no_url" }),
    );
    expect(calls).toEqual([]);
  });
});

describe("createRedirect: the Location is percent-encoded (B4: no 500 from a Route Handler)", () => {
  it.each([
    ["/∕x", "/de/%E2%88%95x"],
    ["/／／evil.com", "/de/%EF%BC%8F%EF%BC%8Fevil.com"],
    ["/über?q=ä#ö", "/de/%C3%BCber?q=%C3%A4#%C3%B6"],
    ["/a\ud800b", "/de/a%EF%BF%BDb"],
  ])("href %j → %j", (href, want) => {
    const { redirect } = createRedirect(routing);

    const call = target(() => redirect({ href, locale: "de" }));

    expect(call![0]).toBe(want);
    // every character a header value takes
    expect(call![0]).toMatch(/^[\x21-\x7e]*$/);
  });
});

describe("createRedirect: a blocked scheme behind `slashes` without an origin", () => {
  it.each([
    [{ pathname: "javascript:alert(1)", slashes: true }],
    [{ pathname: " data:text/html,x", slashes: true }],
  ])("href %j → no URL: throws no_url, redirects nowhere", (href) => {
    calls.length = 0;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { redirect } = createRedirect(routing);

    expect(() => redirect({ href: href as never, locale: "de" })).toThrow(
      expect.objectContaining({ code: "no_url" }),
    );
    expect(calls).toEqual([]);
  });
});
