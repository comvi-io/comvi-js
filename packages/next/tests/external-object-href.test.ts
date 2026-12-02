/**
 * An object href with an origin (`protocol`, `host` or `hostname`) is external: every URL
 * producer serializes it exactly as Next's own `formatUrl` does (the authority from `host`, else
 * `hostname` and `port`; a leading slash on the pathname), and `getAlternates` gives it none.
 */
import { describe, expect, it } from "vitest";
import { formatUrl } from "next/dist/shared/lib/router/utils/format-url.js";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { getAlternates } from "../src/routing/alternates";
import { urlOf } from "../src/routing/utils";

const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });
const ROWS = [
  { protocol: "https", host: "example.org", pathname: "docs" },
  { protocol: "https:", hostname: "example.org", port: "8443", pathname: "/docs" },
  { protocol: "https", hostname: "example.org", port: 8443, pathname: "docs", query: { q: "1" } },
  { protocol: "http", hostname: "::1", port: "3000", pathname: "/a" },
  { host: "example.org", pathname: "/a", hash: "h" },
  { protocol: "https", host: "example.org", pathname: "/a?b#c", search: "x=1" },
  { protocol: "https", auth: "u:p", hostname: "example.org", pathname: "/a" },
  { protocol: "https", host: "example.org:9000", hostname: "ignored", port: "1", pathname: "/a" },
  { protocol: "https", hostname: "example.org", query: { a: ["1", "2"], b: 3 } },
];

describe("an external object href is Next's own URL", () => {
  it.each(ROWS)("%j", (href) => {
    const want = formatUrl(href as never);
    expect(urlOf(routing, href as never, "de")).toBe(want);
    expect(createGetPathname(routing)({ locale: "de", href: href as never })).toBe(want);
  });
  it("getAlternates: none for an external object", () => {
    expect(
      getAlternates(routing, {
        locale: "en",
        href: { protocol: "https", host: "example.org", pathname: "/docs" } as never,
      }),
    ).toEqual({});
  });
});
