/**
 * Edges of the shared URL rules, both adapters through the core:
 * - only the end of the WHOLE href is trimmed, as a browser trims a URL; a space before
 *   `?` or `#` is in the pathname (`/a/.. ?x=1` is `/a/..%20?x=1` to a URL parser, an
 *   ordinary segment, never a parent step);
 * - a cross-domain switch under `never` whose path, once the destination drops the transit
 *   prefix, would start with a locale code names another page: no URL (`""`);
 * - a locale alone on its domain keeps its hreflang under `never` with translated values.
 */
import { describe, expect, it } from "vitest";
import {
  alternatesOf,
  compilePathnames,
  formatUrl,
  pageUrl,
  templateRef,
  type DestOf,
  type RoutingShape,
} from "../src/index";

const BASE = "https://x.test";
const parsed = (url: string) => {
  const u = new URL(url, BASE);
  return u.pathname + u.search + u.hash;
};

describe("only the end of the whole href is trimmed", () => {
  const routing: RoutingShape = { defaultLocale: "en", localePrefix: "as-needed" };
  it.each([
    ["/a/.. ?x=1", "/a/..%20?x=1"],
    ["/a/.. #h", "/a/..%20#h"],
    ["/a/b?x=1  ", "/a/b?x=1"],
    ["/a/b #h ", "/a/b%20#h"],
    ["/a/..  ", "/"],
  ])("%j reads as a URL parser reads it: %s", (href, want) => {
    expect(parsed(formatUrl(undefined, routing, href, "en"))).toBe(want);
    // the same href in a map's app: no page, the same path
    const c = compilePathnames({ "/about": { de: "/ueber" } }, false);
    expect(parsed(formatUrl(c, routing, href, "en"))).toBe(want);
  });
});

describe("never with domains: a switch whose path would name another page has no URL", () => {
  const routing: RoutingShape & { locales: readonly string[] } = {
    defaultLocale: "en",
    localePrefix: "never",
    locales: ["en", "de"],
  };
  const c = compilePathnames({ "/[section]/help": {} }, false)!;
  const dest = { d: "de", o: "https://b.test" };
  it("section de: /de/help at b.test reads as the German /help, so the switch is ''", () => {
    const ref = templateRef(c, "/[section]/help", { section: "en" });
    expect(pageUrl(c, routing, ref, "de", { op: 1, values: { de: { section: "de" } }, dest })).toBe(
      "",
    );
  });
  it("section hilfe: the switch goes to b.test with the transit prefix", () => {
    const ref = templateRef(c, "/[section]/help", { section: "en" });
    expect(
      pageUrl(c, routing, ref, "de", { op: 1, values: { de: { section: "hilfe" } }, dest }),
    ).toBe("https://b.test/de/hilfe/help");
  });
});

describe("never with domains: a locale alone on its domain keeps its hreflang", () => {
  const routing: RoutingShape & { locales: readonly string[] } = {
    defaultLocale: "en",
    localePrefix: "never",
    locales: ["en", "de"],
  };
  const c = compilePathnames({ "/[section]/help": {} }, false)!;
  const destOf: DestOf = (l) =>
    l === "de" ? { d: "de", o: "https://b.test" } : { d: "en", o: "https://a.test" };
  it("German hilfe for /[section]/help (section en): languages.de is the German URL", () => {
    const ref = templateRef(c, "/[section]/help", { section: "en" });
    const found = alternatesOf(c, routing, ref, "de", true, { de: { section: "hilfe" } }, destOf);
    expect(found.canonical).toBe("https://b.test/hilfe/help");
    expect(found.languages?.de).toBe("https://b.test/hilfe/help");
  });
});
