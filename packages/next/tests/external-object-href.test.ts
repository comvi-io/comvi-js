/**
 * An object href with an origin (`protocol`, `host` or `hostname`) is external: every URL
 * producer serializes it exactly as Next's own `formatUrl` does (the authority from `host`, else
 * `hostname` and `port`; a leading slash on the pathname), an empty pathname included, and
 * `getAlternates` gives it none, as it gives a protocol-relative string href. A protocol other
 * than `http` and `https` is no URL (`""`, a disabled link).
 */
import { describe, expect, it } from "vitest";
import { formatUrl } from "next/dist/shared/lib/router/utils/format-url.js";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { getAlternates } from "../src/routing/alternates";
import { urlOf } from "./helpers/table";
import type { HrefObject } from "../src/routing/types";

const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });
const ROWS: HrefObject[] = [
  { protocol: "https", host: "example.org", pathname: "docs" },
  { protocol: "https", host: "example.org", pathname: "" },
  { protocol: "https:", hostname: "example.org", port: "8443", pathname: "/docs" },
  { protocol: "https", hostname: "example.org", port: 8443, pathname: "docs", query: { q: "1" } },
  { protocol: "http", hostname: "::1", port: "3000", pathname: "/a" },
  { protocol: "https", host: "example.org", pathname: "/a?b#c", search: "x=1" },
  { protocol: "https", auth: "u:p", hostname: "example.org", pathname: "/a" },
  { protocol: "https", host: "example.org:9000", hostname: "ignored", port: "1", pathname: "/a" },
  { protocol: "HTTPS", hostname: "example.org", pathname: "/", query: { a: ["1", "2"], b: 3 } },
];

describe("an external object href is Next's own URL", () => {
  it.each(ROWS)("%j", (href) => {
    const want = formatUrl(href);
    expect(urlOf(routing, href, "de")).toBe(want);
    expect(createGetPathname(routing)({ locale: "de", href })).toBe(want);
  });
  it.each<HrefObject>([
    { protocol: "javascript", pathname: "alert(1)" },
    { protocol: "data:", pathname: "text/html,x" },
    { protocol: "mailto", pathname: "a@example.org" },
    // no protocol: protocol-relative, no explicit origin (the href rule)
    { host: "example.org", pathname: "/a", hash: "h" },
    { hostname: "example.org", pathname: "/a" },
    // a protocol without a host
    { protocol: "https", pathname: "/a" },
  ])("a protocol other than http(s), or no explicit origin, is no URL: %j", (href) => {
    expect(urlOf(routing, href, "de")).toBe("");
    expect(createGetPathname(routing)({ locale: "de", href })).toBe("");
  });
  it("getAlternates: none for an external object or a protocol-relative string", () => {
    expect(
      getAlternates(routing, {
        locale: "en",
        href: { protocol: "https", host: "example.org", pathname: "/docs" },
      }),
    ).toEqual({});
    expect(
      getAlternates(routing, { locale: "en", href: { host: "cdn.example", pathname: "/p" } }),
    ).toEqual({});
    expect(getAlternates(routing, { locale: "en", href: "//cdn.example/p" })).toEqual({});
  });
});
