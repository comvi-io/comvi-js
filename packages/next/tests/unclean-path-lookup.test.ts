// @vitest-environment node
/**
 * A path that is not clean (a dot segment) is cleaned as the browser reads it and prefixed,
 * never read as a key (the Link contract, tests/link-contract.test.tsx 7): it is matched against
 * no pattern either, so `/archive/../about` is no capture of `/archive/[...rest]` (inert in "de",
 * where that page is `false`).
 */
import { describe, expect, it } from "vitest";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";

const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: {
    "/archive/[...rest]": { de: false },
    "/about": { de: "/ueber" },
  },
});
const getPathname = createGetPathname(routing);

describe("an unclean path is cleaned, never looked up in the map", () => {
  it("/archive/../about in de → cleaned and prefixed, not the catch-all's no URL", () => {
    const url = getPathname({ href: "/archive/../about", locale: "de" });

    expect(url).toBe("/de/about");
  });

  it("/archive/%2e%2e/about in de → cleaned and prefixed", () => {
    const url = getPathname({ href: "/archive/%2e%2e/about", locale: "de" });

    expect(url).toBe("/de/about");
  });

  it("/archive/x in de (the catch-all, false there) → no URL", () => {
    const url = getPathname({ href: "/archive/x", locale: "de" });

    expect(url).toBe("");
  });
});
