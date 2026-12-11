import { describe, expectTypeOf, it } from "vitest";
import type {
  LocaleCookieConfig,
  LocaleDetectionConfig,
  RoutingOptions,
} from "../src/runtime/_vendor/locale-routing";
import type { DomainConfig } from "../src/module";
import type { NuxtI18nOptions } from "../src/types";

/**
 * The routing options are ONE schema, the shared `RoutingOptions`.
 * `packages/next/tests/types/routing-options.test-d.ts` proves next's public
 * spellings are the same types; this file proves nuxt's, so a key cannot exist
 * in one package only. `locales` is the one deliberate exception: nuxt also
 * takes `LocaleObject` entries (next gains them in 0.6).
 */
describe("nuxt's routing options are the shared schema", () => {
  it("takes the same localeCookie, localeDetection and localePrefix", () => {
    expectTypeOf<NuxtI18nOptions["localeCookie"]>().toEqualTypeOf<LocaleCookieConfig | undefined>();
    expectTypeOf<NuxtI18nOptions["localeDetection"]>().toEqualTypeOf<
      false | LocaleDetectionConfig | undefined
    >();
    expectTypeOf<NuxtI18nOptions["localePrefix"]>().toEqualTypeOf<RoutingOptions["localePrefix"]>();
    expectTypeOf<NuxtI18nOptions["defaultLocale"]>().toEqualTypeOf<
      RoutingOptions["defaultLocale"]
    >();
    expectTypeOf<NuxtI18nOptions["pathnames"]>().toEqualTypeOf<RoutingOptions["pathnames"]>();
  });

  it("rejects the spellings 0.5 does not have", () => {
    const base = { locales: ["en"], defaultLocale: "en", timeZone: "UTC" };
    // @ts-expect-error -- `detectBrowserLanguage` is not an option: `localeCookie` and `localeDetection`.
    const removed: NuxtI18nOptions = { ...base, detectBrowserLanguage: false };
    // @ts-expect-error -- `fallbackLanguage` is not an option: `fallbackLocale`.
    const renamed: NuxtI18nOptions = { ...base, fallbackLanguage: "en" };
    const nested: NuxtI18nOptions = {
      ...base,
      // @ts-expect-error -- `localeDetection.cookieName` is not an option: `localeCookie.name`.
      localeDetection: { cookieName: "x" },
    };
    void [removed, renamed, nested];
  });

  it("a domain takes no `localePrefix` (next's per-domain mode; the module rejects it)", () => {
    const options: NuxtI18nOptions = {
      locales: ["en", "de"],
      defaultLocale: "en",
      timeZone: "UTC",
      domains: [
        { domain: "a.test", defaultLocale: "en", locales: ["en"] },
        // @ts-expect-error -- `localePrefix` is not a key of a nuxt domain.
        { domain: "b.test", defaultLocale: "de", locales: ["de"], localePrefix: "never" },
      ],
    };
    expectTypeOf<keyof DomainConfig>().toEqualTypeOf<"domain" | "defaultLocale" | "locales">();
    void options;
  });
});
