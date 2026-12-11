/**
 * The prefix-only core against the full core and the engine, development build (the codes,
 * messages and warnings compared too). The production build's run is
 * `tests/prod/core-prefix-oracle.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextPath, prefixOracle } from "./helpers/prefix-oracle";

const locale = vi.hoisted(() => ({ current: "en" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nextPath.current,
  useRouter: () => ({}),
}));
vi.mock("next/navigation.js", () => ({
  usePathname: () => nextPath.current,
  useRouter: () => ({}),
}));
vi.mock("@comvi/react", async (actual) => ({
  ...(await actual<object>()),
  useLocale: () => locale.current,
}));

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

const CATEGORIES = [
  "MapCookieRule",
  "a path",
  "a path <Link>",
  "a path = engine",
  "cookie (click)",
  "other hrefs",
  "other hrefs <Link>",
  "provider + hooks (rendered)",
  "switchLocalePath",
  "switchLocalePath = engine",
  "usePathname",
  "usePathname = engine",
  "warnNoUrl",
  "{ pathname, params }",
  "{ pathname, params } <Link>",
  "{ pathname, query, hash }",
  "{ pathname, query, hash } <Link>",
];

describe("the prefix-only core answers as the full core and the engine (development)", () => {
  it("every prefix-only input", async () => {
    const t = await prefixOracle(31, false, undefined, locale);

    expect(t.differ).toEqual({});
    // every answer compared: the count is the inputs the seed draws, so a lost loop shows here
    expect(Object.values(t.equal).reduce((a, b) => a + b, 0)).toBe(3_165_848);
    expect(Object.keys(t.equal).sort()).toEqual(CATEGORIES);
    for (const r of [
      "cookie recorded",
      "rendered twice",
      "switch:none",
      "switch:absolute",
      "switch:url",
    ])
      expect([...t.reach]).toContain(r);
  }, 600_000);

  it("a seeded bug in the prefix-only core (usePathname drops the trailing slash) turns it red", async () => {
    const t = await prefixOracle(
      31,
      false,
      { toCanonical: (_c, p) => (p.length > 1 ? p.replace(/\/$/, "") : p) },
      locale,
    );

    expect(Object.keys(t.differ)).toEqual(
      expect.arrayContaining([
        "usePathname",
        "usePathname = engine",
        "provider + hooks (rendered)",
      ]),
    );
  }, 600_000);

  it("a seeded bug (the switch reads a page where there is none) turns it red", async () => {
    const t = await prefixOracle(
      31,
      false,
      {
        pageAt: () => ({
          compiled: undefined,
          ref: { key: "/", captures: {} },
        }),
      },
      locale,
    );

    expect(Object.keys(t.differ)).toEqual(
      expect.arrayContaining(["switchLocalePath", "switchLocalePath = engine"]),
    );
  }, 600_000);
});
