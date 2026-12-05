// @vitest-environment node
/**
 * Production (`__DEV__` false): `alternateLinks({ origin })` takes an origin by the one rule the
 * development check uses (`isSiteOrigin`: a URL parser's own origin). A port that is not the
 * scheme's default is kept (`http://example.com:443`, `https://example.com:80`); a port `0`, a
 * malformed IPv6 host or a port with a leading zero is no origin: `link_origin`, as without one.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { alternateLinks, createMiddleware } from "../../src/middleware";
import type { MiddlewareConfig } from "../../src/middleware/types";

const BASE = { locales: ["en", "de"], defaultLocale: "en" } as unknown as MiddlewareConfig;
const middleware = (origin: string) =>
  createMiddleware({ ...BASE, use: [alternateLinks({ origin })] });

describe("alternateLinks' origin in production", () => {
  it.each(["http://example.com:443", "https://example.com:80"])("%s is accepted", (origin) => {
    const request = new NextRequest("https://example.com/about", {
      headers: { host: "example.com", "sec-fetch-dest": "document" },
    });
    expect(middleware(origin)(request).headers.get("link")).toBe(
      `<${origin}/about>; rel="alternate"; hreflang="en", <${origin}/de/about>; rel="alternate"; hreflang="de", <${origin}/about>; rel="alternate"; hreflang="x-default"`,
    );
  });

  it.each(["https://example.com:0", "https://[::::]", "https://example.com:08443"])(
    "%s is rejected (link_origin)",
    (origin) => {
      expect(() => middleware(origin)).toThrow(expect.objectContaining({ code: "link_origin" }));
    },
  );
});
