/**
 * Under `never` a named switch goes through the transit prefix, which the middleware drops; the
 * page's public (unprefixed) URL is what must name it. `/[section]/help` with section `de`: its
 * public URL `/de/help` reads as the `de` prefix and the German `/help`, so a named switch to it
 * has no URL (`""`), the same row as Nuxt's (`packages/nuxt/tests/never-switch-locale-code.test.ts`).
 */
import { expect, it } from "vitest";
import { defineRouting } from "../src/routing/defineRouting";
import { urlOf } from "../src/routing/utils";

it('never: a named switch to de of /[section]/help with section de is ""', () => {
  const routing = defineRouting({
    locales: ["en", "de"],
    defaultLocale: "en",
    localePrefix: "never",
    pathnames: { "/[section]/help": {} },
  });
  const href = { pathname: "/[section]/help" as const, params: { section: "de" } };
  expect(urlOf(routing, href, "de", 1)).toBe("");
});
