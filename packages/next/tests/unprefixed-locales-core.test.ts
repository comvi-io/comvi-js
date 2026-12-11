/**
 * Lot C1-Next item E: `U`, the locales that share one unprefixed route table, has ONE
 * definition, the core's `unprefixedLocales`. The middleware and the routing check use it; the
 * adapter keeps no copy that could drift when D1 adds the domains' default locales.
 */
import { describe, expect, it } from "vitest";
import * as defineRoutingModule from "../src/routing/defineRouting";
import * as middlewareModule from "../src/middleware/createMiddleware";
import * as checkRoutingModule from "../src/routing/checkRouting";

describe("unprefixedLocales comes from the core only", () => {
  it("no adapter module defines or re-exports its own", () => {
    for (const module of [defineRoutingModule, middlewareModule, checkRoutingModule])
      expect(Object.keys(module)).not.toContain("unprefixedLocales");
  });
});
