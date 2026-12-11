/**
 * The 0.8 href contract, production build: the parameter checks are development's (their codes
 * there); production encodes what it is given and writes a best-effort URL, never a throw
 * (0.7 threw the codes in production too). `""` stays "no URL" where the page has none.
 */
import { describe, expect, it } from "vitest";
import { getAlternates } from "../../src/routing/alternates";
import { createGetPathname, defineRouting } from "../../src/routing/defineRouting";
import { switchLocalePath } from "../helpers/table";

const routing = defineRouting({
  locales: ["en", "de", "uk"],
  defaultLocale: "en",
  pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } },
});
const getPathname = createGetPathname(routing);

describe("3. a template's invalid params: a best-effort URL, no throw", () => {
  it.each([
    [{ slug: ["a"] }, "/de/artikel/a"],
    [{ slug: "a", extra: "x" }, "/de/artikel/a"],
    [{ slug: ".." }, ""],
    [{ slug: "." }, ""],
    [{}, ""],
  ])("params %j -> %j", (params, want) => {
    const url = getPathname({ locale: "de", href: { pathname: "/blog/[slug]", params } as never });

    expect(url).toBe(want);
  });
});

describe("a dot segment in a parameter (development: param_value): left out, as a missing value", () => {
  const docs = defineRouting({
    locales: ["en", "de"],
    defaultLocale: "en",
    pathnames: {
      "/docs/[...slug]": { de: "/doku/[...slug]" },
      "/files/[[...path]]": { de: "/dateien/[[...path]]" },
    },
  });
  const docsPathname = createGetPathname(docs);

  it.each([
    ["/docs/[...slug]", "en", { slug: ["..", "admin"] }, ""],
    ["/docs/[...slug]", "de", { slug: ["a", "..", "..", "x"] }, ""],
    ["/docs/[...slug]", "en", { slug: [".", "x"] }, ""],
    ["/docs/[...slug]", "en", { slug: ["a", "", "b"] }, ""],
    ["/files/[[...path]]", "en", { path: ["..", "admin"] }, "/files"],
    ["/docs/[...slug]", "en", { slug: ["a", "b"] }, "/docs/a/b"],
  ])("%s in %s with %j -> %j", (pathname, locale, params, want) => {
    const url = docsPathname({ locale, href: { pathname, params } as never });

    expect(url).toBe(want);
  });

  // `getAlternates` reads the same rule: a link and `generateMetadata` agree on one href
  it.each([
    ["/files/[[...path]]", { path: ["."] }, "/de/dateien", "/files"],
    ["/files/[[...path]]", { path: ["a", ".."] }, "/de/dateien", "/files"],
    ["/files/[[...path]]", { path: [""] }, "/de/dateien", "/files"],
    ["/docs/[...slug]", { slug: ["."] }, "", undefined],
    ["/docs/[...slug]", { slug: ["a", "", "b"] }, "", undefined],
    ["/docs/[...slug]", {}, "", undefined],
  ])("%s with %j: getPathname %j, getAlternates en %j", (pathname, params, de, en) => {
    const href = { pathname, params } as never;

    expect(docsPathname({ locale: "de", href })).toBe(de);
    const alternates = getAlternates(docs, { locale: "de", href });
    expect(alternates.canonical).toBe(de || undefined);
    expect(alternates.languages?.en).toBe(en);
  });
});

describe("4. <LocaleParams> values that development rejects: the switch writes a URL with them", () => {
  it.each([
    [{ uk: { nope: "x" } }, "/uk/blog/hello"],
    [{ uk: { slug: ["a"] } }, "/uk/blog/a"],
    [{ uk: { slug: "" } }, ""],
  ])("values %j -> %j", (values, want) => {
    const url = switchLocalePath(routing, "/blog/hello", "en", "uk", values as never);

    expect(url).toBe(want);
  });
});

describe("an origin-less href that leaves the site: no URL (production)", () => {
  it.each([
    ["\\\\evil.com"],
    [" //evil.com"],
    ["//evil.com"],
    [{ pathname: "//evil.com" }],
    [{ pathname: "\\\\evil.com", query: { a: "1" } }],
    [{ pathname: "https:\\\\evil.com" }],
    [{ pathname: "https:/\\evil.com", query: { a: "1" } }],
    [{ pathname: "http:evil.com" }],
    [{ pathname: "ftp:evil.com" }],
    [{ pathname: "file:///etc/passwd" }],
    [{ pathname: ["//evil.com"] }],
  ])('href %j -> ""', (href) => {
    const url = getPathname({ locale: "de", href: href as never });

    expect(url).toBe("");
  });

  it("an object with slashes and no origin: slashes dropped, the template filled", () => {
    const url = getPathname({
      locale: "de",
      href: { pathname: "/blog/[slug]", params: { slug: "x" }, slashes: true } as never,
    });

    expect(url).toBe("/de/artikel/x");
  });
});

describe("a template's parameters that a browser would read off the site: one local URL (production)", () => {
  it.each([[{ slug: ".." }], [{ slug: "//evil.com" }], [{ slug: "\\evil.com" }]])(
    "params %j -> a URL on this site",
    (params) => {
      const url = getPathname({
        locale: "de",
        href: { pathname: "/blog/[slug]", params } as never,
      });

      expect(new URL(url, "http://page.test/fr").origin).toBe("http://page.test");
    },
  );
});

describe("a blocked scheme behind `slashes` without an origin: no URL (production)", () => {
  it.each([
    [{ pathname: "javascript:alert(1)", slashes: true }],
    [{ pathname: "\tjavascript:alert(1)", slashes: true }],
    [{ pathname: "vbscript:msgbox(1)", slashes: true, query: { a: "1" } }],
  ])('href %j -> ""', (href) => {
    const url = getPathname({ locale: "de", href: href as never });

    expect(url).toBe("");
  });
});
