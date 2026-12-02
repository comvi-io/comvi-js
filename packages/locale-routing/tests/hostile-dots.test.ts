/**
 * The URL safety invariants of design note D.5 for paths with dot segments (`.`, `..`,
 * `%2e`, `%2E%2e`, …), backslashes and TAB/CR/LF, on every generator of the core: a URL
 * parser resolves dot segments (WHATWG reads `%2e` as a dot in a path segment), so a path
 * the helper emits as `/de/..//evil.com` is `//evil.com` to the browser, and a later
 * consumer that treats that pathname as a URL leaves the origin. The core resolves dot
 * segments FIRST, then collapses the leading run of `/` and `\`, then joins the prefix
 * (`finishUrl`), so no caller can get the order wrong. Every emitted URL is parsed, never
 * compared as text (`@comvi/test-utils/hostileHrefs`).
 */
import { describe, expect, it } from "vitest";
import { BASE, HOSTILE_HREFS, unsafe } from "@comvi/test-utils/hostileHrefs";
import {
  cleanPath,
  compilePathnames,
  domainRedirectUrl,
  finishUrl,
  formatUrl,
  type LocalePrefixMode,
  type RoutingShape,
  type UrlOp,
} from "../src/index";
import { prefixPath } from "./helpers/test-only";

const MODES: LocalePrefixMode[] = ["always", "as-needed", "never", "prefix-and-default"];
const MAP = compilePathnames(
  { "/about": { de: "/ueber-uns" }, "/blog/[slug]": { de: "/artikel/[slug]" } },
  false,
)!;
const OTHER = "https://b.test";

/** The prefix a URL of `locale` carries here, or `undefined` (the mode's table). */
function prefixOf(r: RoutingShape, locale: string, op: UrlOp, unprefixed: string) {
  if (r.localePrefix === "never") return undefined;
  const on =
    op === 1 ||
    r.localePrefix === "always" ||
    (locale !== unprefixed && r.localePrefix !== ("never" as string));
  if (!on) return undefined;
  return (r.localePrefixes && r.localePrefixes[locale]) || "/" + locale;
}

const ROUTINGS: RoutingShape[] = MODES.flatMap((localePrefix) =>
  [undefined, true, false].flatMap((trailingSlash) =>
    [undefined, { de: "/deutsch" }].map((localePrefixes) => ({
      defaultLocale: "en",
      locales: ["en", "de"],
      localePrefix,
      trailingSlash,
      localePrefixes,
    })),
  ),
);

describe("D.5 with dot segments: every core generator", () => {
  it("finishUrl, formatUrl (with and without a map), prefixPath: same origin, one slash, under the prefix", () => {
    const failures: string[] = [];
    for (const r of ROUTINGS)
      for (const href of HOSTILE_HREFS)
        for (const locale of ["en", "de"])
          for (const op of [0, 1, 2] as UrlOp[]) {
            const want = prefixOf(r, locale, op, "en");
            const where = `${r.localePrefix} ts=${r.trailingSlash} prefixes=${!!r.localePrefixes} ${locale} op=${op}`;
            const path = href.replace(/[?#].*$/, "");
            const emitted = [
              ["finishUrl", finishUrl(r, path, locale, { op })],
              ["formatUrl", formatUrl(undefined, r, href, locale, { op })],
              ["formatUrl+map", formatUrl(MAP, r, href, locale, { op })],
              [
                "prefixPath",
                op ? "" : prefixPath(path, locale, "en", r.localePrefix, r.localePrefixes),
              ],
            ] as const;
            for (const [api, url] of emitted) {
              if (!url) continue;
              const bad = unsafe(url, want);
              if (bad) failures.push(`${api} ${where}: ${bad}`);
            }
          }
    expect(failures.slice(0, 20)).toEqual([]);
  });

  it("with a destination (domains): absolute on it, one slash, under the prefix", () => {
    const failures: string[] = [];
    for (const r of ROUTINGS)
      for (const href of HOSTILE_HREFS)
        for (const op of [0, 1, 2] as UrlOp[]) {
          const dest = { d: "de", o: OTHER };
          const path = href.replace(/[?#].*$/, "");
          for (const [api, url, want] of [
            ["finishUrl", finishUrl(r, path, "de", { op, dest }), prefixOf(r, "de", op, "de")],
            ["formatUrl", formatUrl(MAP, r, href, "de", { op, dest }), prefixOf(r, "de", op, "de")],
            [
              "domainRedirectUrl",
              domainRedirectUrl(r, path, "de", dest),
              (r.localePrefixes && r.localePrefixes.de) || "/de",
            ],
          ] as const) {
            const bad = unsafe(url, want, [OTHER]);
            if (bad)
              failures.push(`${api} ${r.localePrefix} ts=${r.trailingSlash} op=${op}: ${bad}`);
          }
        }
    expect(failures.slice(0, 20)).toEqual([]);
  });

  it("resolves dot segments as a URL parser does, then collapses, then prefixes", () => {
    const r: RoutingShape = { defaultLocale: "en", localePrefix: "as-needed" };
    // the five forms of the review, each the same path a browser reaches
    for (const href of ["/..//evil.com", "/.//evil.com", "/a/..//evil.com", "/%2e%2e//evil.com"])
      expect(finishUrl(r, href, "de")).toBe("/de/evil.com");
    expect(finishUrl(r, "/a/b/../../..//x", "de")).toBe("/de/x");
    expect(finishUrl(r, "/a/./b/../c", "de")).toBe("/de/a/c");
    // a last dot segment leaves a directory, as in a URL: `/a/..` is `/`, `/a/.` is `/a/`
    expect(finishUrl(r, "/a/..", "de")).toBe("/de");
    expect(finishUrl(r, "/a/.", "de")).toBe("/de/a/");
    // three dots, a dot inside a segment, an encoded slash: ordinary text
    expect(finishUrl(r, "/.../v1.2/..%2Fx", "de")).toBe("/de/.../v1.2/..%2Fx");
    // a backslash after the leading run is text (`%5C`), never a separator
    expect(finishUrl(r, "/..\\evil.com", "de")).toBe("/de/..%5Cevil.com");
    // TAB/CR/LF are encoded before the dots are read: `.%09.` is no dot segment
    expect(finishUrl(r, "/.\t.//evil.com", "de")).toBe("/de/.%09.//evil.com");
    // the href's map lookup reads the resolved path
    expect(formatUrl(MAP, r, "/a/../about?x=1", "de")).toBe("/de/ueber-uns?x=1");
  });

  it("is checked against a known base, not as text", () => {
    expect(BASE).toBe("https://app.test");
    expect(unsafe("/de/../x", "/de")).toMatch(/leaves the prefix/);
    expect(unsafe("//evil.com")).toMatch(/leaves the origin/);
    expect(unsafe("/x/%2e%2e//evil.com")).toMatch(/does not start with one/);
  });
});

describe("a trailing run of spaces and C0 controls is trimmed, as a browser trims an href", () => {
  it.each([
    ["/about ", "/about"],
    ["/about \u0000\u001f", "/about"],
    ["/.. ", "/"],
    ["/a/..\u001f", "/"],
    ["/x/.%2E \u0000", "/"],
    ["/a b ", "/a b"],
  ])("cleanPath(%j) is %j", (path, want) => {
    expect(cleanPath(path)).toBe(want);
  });
  it("finishUrl keeps a typo's page and the prefix: /about  → /de/about", () => {
    expect(
      finishUrl(
        { defaultLocale: "en", locales: ["en", "de"], localePrefix: "always" },
        "/about ",
        "de",
      ),
    ).toBe("/de/about");
  });
});
