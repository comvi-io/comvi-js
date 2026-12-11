// @vitest-environment node
/**
 * Lot C1-Next fix round item 2, the production half: in the production server build nothing
 * throws for unusable translated values; a locale whose values are unusable has no URL
 * (`getAlternates` leaves it out). The development server build throws the core's error.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../dist");
const routing = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  localeCookie: "comvi_locale",
  pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } },
};
const bad = { de: { slug: "" }, fr: { slug: "bonjour" } };

describe("getAlternates with unusable params, built", () => {
  it("production (react-server build): no throw, de left out, fr translated", async () => {
    const { getAlternates } = await import(path.join(dist, "index.server.js"));
    expect(
      getAlternates(routing, { locale: "en", href: "/blog/hello", params: bad }),
    ).toStrictEqual({
      canonical: "/blog/hello",
      languages: { en: "/blog/hello", fr: "/fr/blog/bonjour", "x-default": "/blog/hello" },
    });
  });

  it("development: param_missing", async () => {
    const { getAlternates } = await import(path.join(dist, "index.server.dev.js"));
    expect(() =>
      getAlternates(routing, { locale: "en", href: "/blog/hello", params: bad }),
    ).toThrow(/param_missing|no value for the required parameter/);
  });
});
