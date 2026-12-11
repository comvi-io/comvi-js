/**
 * Development parity of the light core's one failure (B1): `next dev` gives the browser the
 * FULL core, but `next build` of a prefix-only app gives it the light core, which throws
 * `COMVI_PREFIX_CORE_TABLE` on a mapped routing. In development the routed boundary marks a
 * prefix-only app (`p` in the module `next dev` writes), and the full core then throws the same
 * code in the browser, so the page fails in `next dev` as it would in production. The server
 * (no `window`) keeps the mapped routing.
 */
import { createElement } from "react";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { payloadFor } from "./helpers/payload";
import { RoutedProvider } from "../src/routing/Boundary";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import type { RoutingConfig } from "../src/routing/types";

const MARK = Symbol.for("comvi.next.prefixOnly");
const MAPPED = {
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: { "/about": { de: "/ueber" } },
};
const CODE = /COMVI_PREFIX_CORE_TABLE/;

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[MARK];
});

describe("a mapped routing in the browser, in development", () => {
  it("the app's routing is prefix-only → getPathname throws COMVI_PREFIX_CORE_TABLE", () => {
    (globalThis as Record<symbol, unknown>)[MARK] = true;

    const call = () => createGetPathname(defineRouting(MAPPED))({ href: "/about", locale: "de" });

    expect(call).toThrow(CODE);
  });

  it("the app's routing has a map → the mapped URL", () => {
    (globalThis as Record<symbol, unknown>)[MARK] = false;

    const url = createGetPathname(defineRouting(MAPPED))({ href: "/about", locale: "de" });

    expect(url).toBe("/de/ueber");
  });

  it("the app's routing is prefix-only, a prefix-only routing in the browser → its URL", () => {
    (globalThis as Record<symbol, unknown>)[MARK] = true;

    const url = createGetPathname(defineRouting({ locales: ["en", "de"], defaultLocale: "en" }))({
      href: "/about",
      locale: "de",
    });

    expect(url).toBe("/de/about");
  });
});

describe("the mark in the module next dev writes", () => {
  it("a routing carrying `p` (and `h`) is the app's routing, not an unknown option", () => {
    const routing = { locales: ["en", "de"], defaultLocale: "en", h: "x", p: 1 };

    const mount = () =>
      render(
        createElement(RoutedProvider, {
          payload: payloadFor("en"),
          routing: routing as unknown as RoutingConfig,
          children: "x",
        }),
      );

    expect(mount).not.toThrow();
  });
});
