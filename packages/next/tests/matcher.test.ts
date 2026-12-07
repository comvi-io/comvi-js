/**
 * The middleware matcher the README documents, compiled by Next's own matcher compiler: it
 * leaves out `/api` and `/api/…`, Next's `/_next/…` and Vercel's `/_vercel/…`, and every path with a
 * dot in any segment (a file), and routes a page whose first segment only starts with those
 * names (`/apiary`, `/api-docs`, `/_nextgen`). Every matcher the repository shows (README, JSDoc,
 * the test apps, the example) opens with the same exclusions.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";

// Next's own compiler of `config.matcher` (its declaration file does not name it).
const { getMiddlewareMatchers } = createRequire(import.meta.url)(
  "next/dist/build/analysis/get-page-static-info",
) as { getMiddlewareMatchers: (m: string[], c: object) => { regexp: string }[] };

const ROOT = path.resolve(__dirname, "../../..");
const README = fs.readFileSync(path.resolve(__dirname, "../README.md"), "utf8");
const DOCUMENTED = '"/((?!api(?:/|$)|_next/|_vercel/|.*\\\\..*).*)"';
const OPENING = "/((?!api(?:/|$)|_next/|_vercel/|";

const compile = (source: string) => {
  const [m] = getMiddlewareMatchers([source], {});
  return new RegExp(m!.regexp);
};

describe("the documented matcher", () => {
  const matcher = compile(JSON.parse(DOCUMENTED));
  it.each([
    ["/apiary", true],
    ["/api-docs", true],
    ["/_nextgen", true],
    ["/de/about", true],
    ["/", true],
    ["/api", false],
    ["/api/x", false],
    ["/_next/x", false],
    ["/_vercel/x", false],
    ["/favicon.ico", false],
    ["/de/v1.2/docs", false],
  ] as const)("%s routed: %s", (p, routed) => {
    expect(matcher.test(p)).toBe(routed);
  });

  it("is the README's, and the README says a dot in any segment", () => {
    expect(README).toContain(`matcher: [${DOCUMENTED}]`);
    expect(README).not.toMatch(/last segment has a dot/);
  });
});

describe("every matcher the repository shows opens with the same exclusions", () => {
  const files = [
    "packages/next/README.md",
    "packages/next/REFERENCE.md",
    "packages/next/src/middleware/createMiddleware.ts",
    "test-apps/next/src/middleware.ts",
    "test-apps/next16/src/proxy.ts",
    "test-apps/next16-cc/src/proxy.ts",
    "examples/next/src/middleware.ts",
    "apps/chrome-extension/gate-e/frameworks/next/src/middleware.ts",
  ];
  it.each(files)("%s", (file) => {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\\\\/g, "\\");
    const shown = [...text.matchAll(/"(\/\(\(\?![^"]*)"/g)].map((m) => m[1]!);
    expect(shown.length).toBeGreaterThan(0);
    for (const source of shown) expect(source.startsWith(OPENING), source).toBe(true);
  });
});

describe("development: a pathnames entry the documented matcher skips warns", () => {
  it.each([
    ["/docs/node.js", true],
    ["/v1.2/docs", true],
    ["/docs/[slug]", false],
    ["/about", false],
  ] as const)("%s warns: %s", async (key, warns) => {
    const { warnDottedPaths } = await import("../src/routing/checkRouting");
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    warnDottedPaths({ pathnames: { [key]: {} } } as never);
    expect(spy.mock.calls.length > 0).toBe(warns);
    spy.mockRestore();
  });
});

describe("one exact-segment rule for _next: the matcher, the middleware and the validator", () => {
  it("/_nextgen reaches the routing: the middleware rewrites it into the default locale", async () => {
    const { NextRequest } = await import("next/server");
    const { createMiddleware } = await import("../src/middleware/createMiddleware");
    const response = createMiddleware({ locales: ["en", "de"], defaultLocale: "en" })(
      new NextRequest("https://example.com/_nextgen", {
        headers: { "sec-fetch-dest": "document" },
      }),
    );
    expect(new URL(response.headers.get("x-middleware-rewrite")!).pathname).toBe("/en/_nextgen");
  });
  it("/_next/x is skipped by the middleware", async () => {
    const { NextRequest } = await import("next/server");
    const { createMiddleware } = await import("../src/middleware/createMiddleware");
    const response = createMiddleware({ locales: ["en", "de"], defaultLocale: "en" })(
      new NextRequest("https://example.com/_next/x"),
    );
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
  });
  it("the validator refuses a first segment _next, not _nextgen", async () => {
    const { checkReserved } = await import("../src/routing/reserved");
    expect(() =>
      checkReserved({ pathnames: { "/_nextgen": { de: "/_nextgen-de" } } }),
    ).not.toThrow();
    expect(() => checkReserved({ pathnames: { "/_next/x": {} } })).toThrow(/reserved_segment/);
  });
});
