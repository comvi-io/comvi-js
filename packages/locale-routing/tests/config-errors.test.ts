/**
 * Every configuration error of the routing contract, each thrown by a fixture.
 *
 * The gate walks `ROUTING_ERRORS` (the exported table), not a list written here:
 * a code added to the table without a fixture that throws it fails the last test.
 */
import { describe, expect, it } from "vitest";
import {
  checkRoutingOptions,
  MIDDLEWARE_KEYS,
  NUXT_ROUTING_KEYS,
  ROUTING_ERRORS,
  validatePathnames,
  type RoutingErrorCode,
} from "../src/index";

const LOCALES = ["en", "de", "uk"];
const PKG = "@comvi/next";

/** One or more fixtures per code: a function that must throw exactly that code. */
export const FIXTURES: Record<string, Array<{ why: string; run: () => void; message: RegExp }>> = {
  unknown_key: [
    {
      why: "an unknown top-level key",
      run: () => checkRoutingOptions({ pathname: {} }, MIDDLEWARE_KEYS, PKG),
      message: /`pathname` is not an option\.$/,
    },
    {
      why: "an unknown key inside localeDetection",
      run: () =>
        checkRoutingOptions({ localeDetection: { redirecton: "all" } }, MIDDLEWARE_KEYS, PKG),
      message: /`localeDetection\.redirecton` is not an option\.$/,
    },
    {
      why: "alternateLinks where the adapter takes use",
      run: () => checkRoutingOptions({ alternateLinks: true }, MIDDLEWARE_KEYS, PKG),
      message: /`alternateLinks` is not an option: use `use: \[alternateLinks\]`\.$/,
    },
  ],
  default_locale: [
    {
      why: "a defaultLocale outside locales",
      run: () =>
        checkRoutingOptions({ locales: ["de"], defaultLocale: "en" }, MIDDLEWARE_KEYS, PKG),
      message: /`defaultLocale` \("en"\) must be one of `locales`\.$/,
    },
  ],
  invalid_value: [
    {
      why: "a localePrefix outside the three modes",
      run: () => checkRoutingOptions({ localePrefix: "sometimes" }, MIDDLEWARE_KEYS, PKG),
      message: /`localePrefix` must be one of "always", "as-needed", "never"\.$/,
    },
  ],
  later: [
    {
      why: "an allowed key whose release has not come (alternateLinks in Nuxt)",
      run: () => checkRoutingOptions({ alternateLinks: true }, NUXT_ROUTING_KEYS, PKG, "comvi."),
      message:
        /`comvi\.alternateLinks` is not available yet: it arrives in a later 0\.8 release\.$/,
    },
    {
      why: "a [param] segment in a key",
      run: () => validatePathnames({ "/blog/[slug]": { de: "/artikel/[slug]" } }, LOCALES, PKG),
      message: /pathnames\["\/blog\/\[slug\]"\]` is not available yet.*\[param\]/,
    },
    {
      why: "a [param] segment in a value",
      run: () => validatePathnames({ "/blog": { de: "/artikel/[slug]" } }, LOCALES, PKG),
      message: /pathnames\["\/blog"\]\["de"\]` is not available yet/,
    },
    {
      why: "false for a whole page",
      run: () => validatePathnames({ "/admin": false }, LOCALES, PKG),
      message: /pathnames\["\/admin"\]` is not available yet.*`false`/,
    },
    {
      why: "false for one locale",
      run: () => validatePathnames({ "/about": { de: false } }, LOCALES, PKG),
      message: /pathnames\["\/about"\]\["de"\]` is not available yet.*`false`/,
    },
  ],
  not_absolute: [
    {
      why: "a key without a leading slash",
      run: () => validatePathnames({ about: { de: "/ueber-uns" } }, LOCALES, PKG),
      message: /pathnames\["about"\]` must start with "\/"/,
    },
    {
      why: "a value with a scheme",
      run: () => validatePathnames({ "/about": { de: "https://x.de/a" } }, LOCALES, PKG),
      message: /pathnames\["\/about"\]\["de"\]` must start with "\/"/,
    },
  ],
  root: [
    {
      why: 'the key "/"',
      run: () => validatePathnames({ "/": { de: "/start" } }, LOCALES, PKG),
      message: /pathnames\["\/"\]` cannot be "\/"/,
    },
    {
      why: 'the value "/"',
      run: () => validatePathnames({ "/home": { de: "/" } }, LOCALES, PKG),
      message: /pathnames\["\/home"\]\["de"\]` cannot be "\/"/,
    },
  ],
  trailing_slash: [
    {
      why: "a key ending in a slash",
      run: () => validatePathnames({ "/about/": { de: "/ueber-uns" } }, LOCALES, PKG),
      message: /pathnames\["\/about\/"\]` must not end with "\/"/,
    },
    {
      why: "a value ending in a slash",
      run: () => validatePathnames({ "/about": { de: "/ueber-uns/" } }, LOCALES, PKG),
      message: /\["de"\]` must not end with "\/"/,
    },
  ],
  query_or_hash: [
    {
      why: "a query in a value",
      run: () => validatePathnames({ "/about": { de: "/ueber?x=1" } }, LOCALES, PKG),
      message: /\["de"\]` must not contain "\?" or "#"/,
    },
    {
      why: "a hash in a key",
      run: () => validatePathnames({ "/about#team": { de: "/ueber" } }, LOCALES, PKG),
      message: /pathnames\["\/about#team"\]` must not contain/,
    },
  ],
  encoded: [
    {
      why: "a percent-encoded value",
      run: () => validatePathnames({ "/about": { uk: "/%D0%BF%D1%80%D0%BE" } }, LOCALES, PKG),
      message: /\["uk"\]` must be readable text, not percent-encoded/,
    },
  ],
  empty_segment: [
    {
      why: "a doubled slash",
      run: () => validatePathnames({ "/about": { de: "/ueber//uns" } }, LOCALES, PKG),
      message: /\["de"\]` must not contain "\/\/"/,
    },
  ],
  reserved_char: [
    {
      why: "a colon (a vue-router param written by hand)",
      run: () => validatePathnames({ "/blog/:slug": { de: "/artikel" } }, LOCALES, PKG),
      message: /pathnames\["\/blog\/:slug"\]` must not contain "\(", "\)", ":" or "\*"/,
    },
    {
      why: "a route group in parentheses",
      run: () => validatePathnames({ "/(shop)/cart": { de: "/korb" } }, LOCALES, PKG),
      message: /must not contain "\(", "\)"/,
    },
    {
      why: "an asterisk",
      run: () => validatePathnames({ "/about": { de: "/ueber*" } }, LOCALES, PKG),
      message: /\["de"\]` must not contain/,
    },
  ],
  page_not_object: [
    {
      why: "a string in place of the page's object",
      run: () => validatePathnames({ "/about": "/ueber-uns" }, LOCALES, PKG),
      message: /pathnames\["\/about"\]` must be an object of locales/,
    },
    {
      why: "null in place of the page's object",
      run: () => validatePathnames({ "/about": null }, LOCALES, PKG),
      message: /pathnames\["\/about"\]` must be an object of locales/,
    },
    {
      why: "an array in place of the map",
      run: () => validatePathnames([], LOCALES, PKG),
      message: /`pathnames` must be an object of locales/,
    },
  ],
  locale_value: [
    {
      why: "an empty string",
      run: () => validatePathnames({ "/about": { de: "" } }, LOCALES, PKG),
      message: /\["de"\]` must be a non-empty string/,
    },
    {
      why: "null",
      run: () => validatePathnames({ "/about": { de: null } }, LOCALES, PKG),
      message: /\["de"\]` must be a non-empty string/,
    },
  ],
  unknown_locale: [
    {
      why: "a locale outside `locales`",
      run: () => validatePathnames({ "/about": { fr: "/a-propos" } }, LOCALES, PKG),
      message: /pathnames\["\/about"\]\["fr"\]` names a locale that is not in `locales`/,
    },
  ],
  locale_segment: [
    {
      why: "a key starting with a locale code",
      run: () => validatePathnames({ "/de/about": { uk: "/pro" } }, LOCALES, PKG),
      message: /pathnames\["\/de\/about"\]` must not start with a locale code \("de"\)/,
    },
    {
      why: "a value starting with a locale code",
      run: () => validatePathnames({ "/about": { de: "/uk/ueber" } }, LOCALES, PKG),
      message: /\["de"\]` must not start with a locale code \("uk"\)/,
    },
  ],
  duplicate: [
    {
      why: "two pages with the same value in one locale",
      run: () => validatePathnames({ "/a": { de: "/x" }, "/b": { de: "/x" } }, LOCALES, PKG),
      message:
        /pathnames\["\/b"\]` in "de" \("\/x"\) is the same path as another page in this locale \(`pathnames\["\/a"\]`\)/,
    },
    {
      why: "two pages with the same Cyrillic value",
      run: () => validatePathnames({ "/a": { uk: "/про" }, "/b": { uk: "/про" } }, LOCALES, PKG),
      message: /in "uk" \("\/про"\) is the same path/,
    },
  ],
  value_is_key: [
    {
      why: "a value that is another page's key",
      run: () =>
        validatePathnames(
          { "/team": { de: "/about" }, "/about": { de: "/ueber-uns", uk: "/pro" } },
          LOCALES,
          PKG,
        ),
      message: /pathnames\["\/team"\]\["de"\]` \("\/about"\) is the key of another page/,
    },
  ],
};

describe("validatePathnames: every error of the grammar (2.2)", () => {
  for (const [code, fixtures] of Object.entries(FIXTURES)) {
    it.each(fixtures)(`${code}: $why`, ({ run, message }) => {
      let thrown: unknown;
      try {
        run();
      } catch (error) {
        thrown = error;
      }
      expect(thrown, "the fixture threw nothing").toBeInstanceOf(Error);
      expect((thrown as { code?: string }).code).toBe(code);
      expect((thrown as Error).message).toMatch(message);
      expect((thrown as Error).message.startsWith("[@comvi/next] ")).toBe(true);
    });
  }

  it("accepts a valid map: readable Cyrillic and umlauts, a value equal to its own key, case differences", () => {
    expect(() =>
      validatePathnames(
        {
          "/about": { de: "/über-uns", uk: "/про-нас", en: "/about" },
          "/About": { de: "/Über-Uns" },
          "/contact": {},
        },
        LOCALES,
        PKG,
      ),
    ).not.toThrow();
    expect(() => validatePathnames(undefined, LOCALES, PKG)).not.toThrow();
  });
});

describe("the error table", () => {
  it("has a fixture that throws every code it lists", () => {
    const codes = Object.keys(ROUTING_ERRORS) as RoutingErrorCode[];
    const covered = (code: string) =>
      (FIXTURES[code] ?? []).length > 0 || (ADAPTER_FIXTURES as readonly string[]).includes(code);
    expect(codes.filter((code) => !covered(code))).toEqual([]);
  });
});

/**
 * Codes whose fixtures live in an adapter's tests because only the adapter reads
 * the option (`createMiddleware`, the Nuxt module); filled by later steps.
 */
const ADAPTER_FIXTURES: readonly RoutingErrorCode[] = [];
