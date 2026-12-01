/**
 * What lot D1-Nuxt asks of the core (the report's "core requests"), pinned so that the day the
 * core changes, this goes red and the adapter's stand-in is removed with it.
 *
 * R2: the `alternateLinks` plugin's check names its place as Next writes it
 * (`alternateLinks({ origin })`); the module rewrites it to `comvi.alternateLinks…` (`checkLinks`).
 * When the check takes the place (or Nuxt's wording), drop the rewrite.
 */
import { describe, expect, it } from "vitest";
import { alternateLinks } from "../src/runtime/_vendor/locale-routing";

describe("R2: the alternateLinks check names Next's place", () => {
  it("its message, which checkLinks rewrites", () => {
    expect(() =>
      alternateLinks({}).check!(
        { locales: ["en"], defaultLocale: "en", localePrefix: "as-needed" },
        "@comvi/nuxt",
      ),
    ).toThrow("[@comvi/nuxt] `alternateLinks({ origin })` must be");
  });
});
