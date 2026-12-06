/**
 * The light core (`routing/core.prefix`) answers for a routing without a table only: a routing
 * with a table (`t`) or a non-empty `pathnames` given to it (a second, mapped `defineRouting()`
 * in a Client Component of a prefix-only app, whose browser build takes the light core) fails
 * loudly with `COMVI_PREFIX_CORE_TABLE`, never a silent prefix-only URL (`/de/about` where the
 * server rendered `/de/ueber`).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@comvi/next/routing-core", async () => await import("../src/routing/core.prefix"));

const { createGetPathname, defineRouting } = await import("../src/routing/defineRouting");
const light = await import("../src/routing/core.prefix");

const MAPPED = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: { "/about": { de: "/ueber" } },
});
const PREFIX = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });
const CODE = /COMVI_PREFIX_CORE_TABLE/;

describe("the light core given a mapped routing: COMVI_PREFIX_CORE_TABLE", () => {
  it("getPathname of a mapped routing throws, in place of the unmapped /de/about", () => {
    // (here the mock also stands for `./core`, so `withTable` already throws at creation)
    const call = () => createGetPathname(MAPPED)({ href: "/about", locale: "de" });

    expect(call).toThrow(CODE);
  });

  it.each([
    ["a table alone", { locales: ["en"], defaultLocale: "en", t: {} }],
    [
      "a non-empty pathnames alone",
      { locales: ["en"], defaultLocale: "en", pathnames: { "/a": {} } },
    ],
  ])("%s → every routing-reading answer throws", (_, routing) => {
    const r = routing as never;
    for (const call of [
      () => light.tableOf(r),
      () => light.templateHref(r, "/a", "en", 0, undefined, {}),
      () => light.matchHref(r, "/a", "en", 0, undefined),
      () => light.foreignPage(r, "/a"),
      () => light.pageAt(r, "/a", "en"),
      () => light.hrefPage(r, "/a", false, "en"),
    ])
      expect(call).toThrow(CODE);
  });

  it("a prefix-only routing, and one with pathnames {}, are answered", () => {
    const getPathname = createGetPathname(PREFIX);

    expect(getPathname({ href: "/about", locale: "de" })).toBe("/de/about");
    expect(light.tableOf({ locales: ["en"], defaultLocale: "en", pathnames: {} } as never)).toBe(
      undefined,
    );
  });
});
