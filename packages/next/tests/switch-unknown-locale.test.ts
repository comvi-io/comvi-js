/**
 * A switch to a locale outside `locales` has no URL (`""`, an inert link), as in Nuxt
 * (`packages/nuxt/tests/rfix-survivors.test.ts`, "k05"): never `/zz/about`.
 */
import { expect, it } from "vitest";
import { defineRouting } from "../src/routing/defineRouting";
import { switchLocalePath } from "../src/routing/switch";

it.each([
  ["without a map", {}],
  ["with a map", { pathnames: { "/about": { de: "/ueber" } } }],
])('switchLocalePath(unknown) is "" (%s)', (_, extra) => {
  const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en", ...extra });
  expect(switchLocalePath(routing, "/about", "en", "zz")).toBe("");
  expect(switchLocalePath(routing, "/de/about", "de", "zz")).toBe("");
});
