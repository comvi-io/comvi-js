// @vitest-environment node
/**
 * Lot C1-Next, core review round item 2: the one reselection keeps a candidate where the
 * page's URL in that locale is not `""` by the core's `pageUrl` with the routing's `locales`
 * (the URL-level identity rule included), the recipe the core's own matrix runner uses; not
 * `pathIn` alone.
 */
import { describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ locales: [] as unknown[] }));
vi.mock("@comvi/locale-routing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@comvi/locale-routing")>();
  return {
    ...actual,
    pageUrl: (...args: Parameters<typeof actual.pageUrl>) => {
      seen.locales.push((args[1] as { locales?: unknown }).locales);
      return actual.pageUrl(...args);
    },
  };
});

const { NextRequest } = await import("next/server");
const { createMiddleware } = await import("../src/middleware/createMiddleware");

describe("the reselection asks pageUrl with the locales", () => {
  it('/about under "all", cookie de (switched off): candidates checked by pageUrl, locales passed', () => {
    const middleware = createMiddleware({
      locales: ["en", "de", "fr"],
      defaultLocale: "en",
      localeDetection: { redirectOn: "all" },
      pathnames: { "/about": { de: false, fr: "/a-propos" } },
    });
    const request = new NextRequest("https://example.com/about");
    request.cookies.set("comvi_locale", "de");
    seen.locales.length = 0;
    const response = middleware(request);
    expect(response.headers.get("x-middleware-rewrite")).toBe("https://example.com/en/about");
    expect(seen.locales.length).toBeGreaterThan(0);
    for (const l of seen.locales) expect(l).toStrictEqual(["en", "de", "fr"]);
  });
});
