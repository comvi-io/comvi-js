/**
 * What lot D1-Nuxt asks of the core (the report's "core requests"), pinned so that the day the
 * core changes, this goes red and the adapter's stand-in is removed with it.
 *
 * R1: the core still marks what this adapter implements in lot D1 as `later` for `@comvi/nuxt`
 * (`LATER_KEYS`, `ADAPTER_LATER_VALUES`). The module checks the options without them
 * (`checkModuleOptions` in `src/module.ts`, `IMPLEMENTED_LATER_KEYS`). When the core drops the
 * Nuxt entries, delete that stand-in and this test.
 *
 * R2: the `alternateLinks` plugin's check names its place as Next writes it
 * (`alternateLinks({ origin })`); the module rewrites it to `comvi.alternateLinks…` (`checkLinks`).
 * When the check takes the place (or Nuxt's wording), drop the rewrite.
 */
import { describe, expect, it } from "vitest";
import {
  ADAPTER_LATER_KEYS,
  ADAPTER_LATER_VALUES,
  LATER_KEYS,
  alternateLinks,
  checkRoutingOptions,
  NUXT_ROUTING_KEYS,
} from "../src/runtime/_vendor/locale-routing";

describe("R1: the core still lists the D1 options as later for @comvi/nuxt", () => {
  it("the exact lists the stand-in mirrors (fix round N2)", () => {
    expect(ADAPTER_LATER_VALUES["@comvi/nuxt"]).toEqual({ localePrefix: ["prefix_and_default"] });
    expect([...LATER_KEYS].sort()).toEqual(
      ["alternateLinks", "domains", "localePrefixes", "trustForwardedHost", "use"].sort(),
    );
    expect(ADAPTER_LATER_KEYS["@comvi/nuxt"]).toBeUndefined();
  });

  it("prefix_and_default", () => {
    expect(ADAPTER_LATER_VALUES["@comvi/nuxt"]?.localePrefix).toContain("prefix_and_default");
    expect(() =>
      checkRoutingOptions({ localePrefix: "prefix_and_default" }, NUXT_ROUTING_KEYS, "@comvi/nuxt"),
    ).toThrow("is not available yet");
  });

  /** The keys `IMPLEMENTED_LATER_KEYS` in `src/module.ts` takes out of the core's check. */
  it.each(["localePrefixes", "domains", "trustForwardedHost", "alternateLinks"])("%s", (key) => {
    expect([...LATER_KEYS, ...(ADAPTER_LATER_KEYS["@comvi/nuxt"] ?? [])]).toContain(key);
  });
});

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
