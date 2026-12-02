/**
 * Every configuration error of the routing contract, each thrown by a fixture.
 *
 * The gate walks `ROUTING_ERRORS` (the exported table), not a list written here:
 * a code added to the table without a fixture that throws it fails the last test.
 */
import { describe, expect, it } from "vitest";
import {
  checkFrameworkSlash,
  checkLocalePrefixes,
  checkUse,
  checkStaticBuild,
  alternateLinks,
  domains,
  validateDomains,
  checkRoutingOptions,
  compilePathnames,
  requireUrl,
  encodeCaptures,
  localizedRef,
  templateRef,
  MIDDLEWARE_KEYS,
  NUXT_ROUTING_KEYS,
  ROUTING_ERRORS,
  validatePathnames,
  type RoutingErrorCode,
} from "../src/index";

const LOCALES = ["en", "de", "uk"];
const PKG = "@comvi/next";
/** The two grammars: Next's (`[[...x]]`, `[...x]` one or more) and Nuxt's (`[[x]]`, `[...x]` zero or more). */
const NEXT = { emptyRest: false } as const;
const NUXT = { emptyRest: true } as const;
const NEVER = { emptyRest: false, unprefixed: LOCALES } as const;
/** A compiled map for the href fixtures (5.5): errors of the app's href, not of its config. */
const HREF_MAP = compilePathnames(
  { "/blog/[slug]": {}, "/docs/[...path]": { de: "/doku/[...path]" } },
  false,
)!;
const check = (map: object, opts: { emptyRest: boolean; unprefixed?: readonly string[] } = NEXT) =>
  validatePathnames(map, LOCALES, PKG, opts);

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
      message:
        /`alternateLinks` is not an option: put `alternateLinks\(\)` in `createMiddleware`'s `use`: `createMiddleware\(\{ \.\.\.routing, use: \[\.\.\.routing\.use, alternateLinks\(\)\] \}\)`\.$/,
    },
  ],
  domain_entry: [
    {
      why: "a domain entry that is not an object (5.4)",
      run: () => validateDomains(["a.test"], LOCALES, PKG),
      message:
        /`domains\[0\]` must be an object with `domain`, `defaultLocale` and a non-empty `locales`\.$/,
    },
  ],
  trust_without_domains: [
    {
      why: "trustForwardedHost without domains (both adapters)",
      run: () =>
        checkRoutingOptions(
          { locales: ["en"], defaultLocale: "en", trustForwardedHost: true },
          MIDDLEWARE_KEYS,
          PKG,
        ),
      message: /`trustForwardedHost` has no effect without `domains`\.$/,
    },
  ],
  invalid_type: [
    {
      why: "a domain without locales (5.4; review R2b S6: the sentence names the list)",
      run: () => validateDomains([{ domain: "a.test", defaultLocale: "en" }], LOCALES, PKG),
      message: /`domains\[0\]\.locales` must be a non-empty list of locale codes\.$/,
    },
  ],
  domain_host: [
    {
      why: "a domain with a scheme (5.4)",
      run: () =>
        validateDomains(
          [{ domain: "https://a.test", defaultLocale: "en", locales: LOCALES }],
          LOCALES,
          PKG,
        ),
      message:
        /`domains\[0\]\.domain` \("https:\/\/a\.test"\) must be a host name with an optional port, without a scheme or a path\.$/,
    },
  ],
  domain_duplicate: [
    {
      why: "one host twice, in another case (5.4)",
      run: () =>
        validateDomains(
          [
            { domain: "a.test", defaultLocale: "en", locales: LOCALES },
            { domain: "A.test", defaultLocale: "de", locales: ["de"] },
          ],
          LOCALES,
          PKG,
        ),
      message:
        /`domains\[1\]\.domain` is the host of another domain \(compared without case\) \(`domains\[0\]\.domain`\)\.$/,
    },
  ],
  domain_missing: [
    {
      why: "a locale no domain serves (5.4, revision 10)",
      run: () =>
        validateDomains(
          [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }],
          LOCALES,
          PKG,
        ),
      message:
        /`locales` \("uk"\) is in no domain: with `domains`, every locale is served by one\.$/,
    },
  ],
  use_missing: [
    {
      why: "domains data without the domains function in use (5.12)",
      run: () =>
        checkUse(
          { domains: [{ domain: "a.test", defaultLocale: "en", locales: LOCALES }] },
          [],
          PKG,
        ),
      message:
        /`domains` is set, but `use` does not have the function that implements it: import it from the same entry and add it: `use: \[domains\(\)\]`\.$/,
    },
  ],
  use_unused: [
    {
      why: "the domains plugin in use without domains data",
      run: () => checkUse({}, [domains], PKG),
      message:
        /`use\[0\]` \(domains\(\)\) is in `use`, but the routing has none of the data it implements: add it, or remove the plugin: add `domains`\.$/,
    },
    {
      why: "an empty domains list is none",
      run: () => checkUse({ domains: [] }, [domains], PKG),
      message: /\(domains\(\)\) is in `use`/,
    },
  ],
  domain_default_false: [
    {
      why: "a domain's default switched off for a page (review S1)",
      run: () =>
        validatePathnames({ "/about": { de: false } }, LOCALES, PKG, {
          emptyRest: false,
          unprefixed: ["en", "de"],
          domains: [
            { domain: "a.test", defaultLocale: "en" },
            { domain: "b.test", defaultLocale: "de" },
          ],
          defaultLocale: "en",
        }),
      message:
        /`pathnames\["\/about"\]\["de"\]` cannot be `false`: the locale is a default without a prefix, and with `domains` those defaults share one unprefixed route table \(the default of `b\.test`\)\.$/,
    },
  ],
  domain_static: [
    {
      why: "domains in a static build (5.4; the adapter names its command)",
      run: () => checkStaticBuild([{ domain: "a.test" }], PKG, "comvi.", "`nuxt generate`"),
      message:
        /`comvi\.domains` cannot be used with a static build, which has no server to read the request's host \(`nuxt generate`\): build for a server, or remove the domains\.$/,
    },
  ],
  use_place: [
    {
      why: "alternateLinks in the routing's use (review S3: middleware-only)",
      run: () => checkUse({}, [alternateLinks({ origin: "https://a.test" })], PKG, "routing"),
      message:
        /`use\[0\]` \(alternateLinks\) is middleware-only: put it in `createMiddleware`'s `use`, not the routing's \(the client would ship its code\)\.$/,
    },
  ],
  link_origin: [
    {
      why: "alternateLinks without domains and without origin (review S5)",
      run: () => checkUse({ locales: LOCALES }, [alternateLinks()], PKG),
      message:
        /`alternateLinks\(\{ origin \}\)` must be the app's origin \(`https:\/\/example\.com`\) without `domains`, and absent with them: the `Link` header is never built from request headers\.$/,
    },
  ],
  prefix_value: [
    {
      why: "a custom prefix of two segments (5.6)",
      run: () => checkLocalePrefixes({ de: "/de/x" }, LOCALES, PKG),
      message:
        /`localePrefixes\["de"\]` \("\/de\/x"\) must be one segment after "\/": letters and digits, joined by single "-", "_" or "\."\.$/,
    },
  ],
  prefix_taken: [
    {
      why: "a custom prefix that is another locale's code in another case (5.6)",
      run: () => checkLocalePrefixes({ de: "/UK" }, LOCALES, PKG),
      message:
        /`localePrefixes\["de"\]` \("\/UK"\) is the code or the prefix of another locale \(compared without case\) \("uk"\)\.$/,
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
  locale_chars: [
    {
      why: "a locale code that is not one URL segment as written (fr+CA)",
      run: () =>
        checkRoutingOptions(
          { locales: ["en", "fr+CA"], defaultLocale: "en" },
          MIDDLEWARE_KEYS,
          PKG,
        ),
      message: /`locales` \("fr\+CA"\) must be letters and digits, joined by single "-" or "_"\.$/,
    },
    {
      why: "a Nuxt locale object with a space in its code",
      run: () =>
        checkRoutingOptions(
          { locales: [{ code: "en" }, { code: "pt BR" }], defaultLocale: "en" },
          NUXT_ROUTING_KEYS,
          PKG,
          "comvi.",
        ),
      message: /`comvi\.locales` \("pt BR"\) must be letters/,
    },
  ],
  locale_case: [
    {
      why: "two locales that differ only in case",
      run: () =>
        checkRoutingOptions(
          { locales: ["en", "pt-BR", "pt-br"], defaultLocale: "en" },
          MIDDLEWARE_KEYS,
          PKG,
        ),
      message: /`locales` \("pt-br"\) differs from another locale only in case \("pt-BR"\)\.$/,
    },
  ],
  invalid_value: [
    {
      why: "a redirectStatusCode outside the five redirect statuses (5.9)",
      run: () => checkRoutingOptions({ redirectStatusCode: 200 }, MIDDLEWARE_KEYS, PKG),
      message: /`redirectStatusCode` must be one of 301, 302, 303, 307, 308\.$/,
    },
    {
      why: "a trailingSlash that is not a boolean (5.7)",
      run: () => checkRoutingOptions({ trailingSlash: "always" }, MIDDLEWARE_KEYS, PKG),
      message: /`trailingSlash` must be one of true, false\.$/,
    },
    {
      why: "a localePrefix outside the modes",
      run: () => checkRoutingOptions({ localePrefix: "sometimes" }, MIDDLEWARE_KEYS, PKG),
      message:
        /`localePrefix` must be one of "always", "as-needed", "never", "prefix-and-default"\.$/,
    },
  ],
  later: [
    {
      why: "a [param] segment in a key",
      run: () => validatePathnames({ "/blog/[slug]": { de: "/artikel/[slug]" } }, LOCALES, PKG),
      message: /pathnames\["\/blog\/\[slug\]"\]` is not supported.*\[param\]/,
    },
    {
      why: "a [param] segment in a value",
      run: () => validatePathnames({ "/blog": { de: "/artikel/[slug]" } }, LOCALES, PKG),
      message: /pathnames\["\/blog"\]\["de"\]` is not supported/,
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
      why: "Nuxt: an optional [[name]] alone, which would match the root",
      run: () => check({ "/[[x]]": {} }, NUXT),
      message:
        /pathnames\["\/\[\[x\]\]"\]` cannot be "\/": the root path is not translated: an optional segment alone matches it; write `\[x\]`\.$/,
    },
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
      message:
        /pathnames\["\/blog\/:slug"\]` must not contain "\(", "\)", ":", "\*" or a backslash/,
    },
    {
      why: "a raw backslash in a value (vue-router reads it as an escape)",
      run: () => validatePathnames({ "/about": { de: "/über\\uns" } }, LOCALES, PKG),
      message: /\["de"\]` must not contain .* or a backslash/,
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
  unsafe_char: [
    {
      why: "a lone surrogate in a value (a browser sends U+FFFD)",
      run: () => validatePathnames({ "/a": { de: "/x\uD800" } }, LOCALES, PKG),
      message:
        /\["de"\]` must not contain whitespace, a control character, U\+FFFD or a lone surrogate: a URL does not carry it unchanged\.$/,
    },
    {
      why: "a space in a value",
      run: () => validatePathnames({ "/a": { de: "/über uns" } }, LOCALES, PKG),
      message: /must not contain whitespace/,
    },
  ],
  key_chars: [
    {
      why: "a non-ASCII letter in a key (a folder name of the app)",
      run: () => validatePathnames({ "/über": { de: "/über-uns" } }, LOCALES, PKG),
      message:
        /pathnames\["\/über"\]` may use only A–Z, a–z, 0–9 and "\.", "_", "~", "-" in a literal segment \("über"\): rename the folder and write the readable text in the locale's value\.$/,
    },
    {
      why: "a comma in a key",
      run: () => check({ "/a,b/[x]": {} }),
      message: /\["\/a,b\/\[x\]"\]` may use only .* \("a,b"\)/,
    },
    {
      why: "an @ in a key",
      run: () => check({ "/@team": {} }),
      message: /\("@team"\)/,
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
      // B1r3: the prefix is read in any case, so /EN/b is the English prefix: endless
      // redirect /a -> /EN/b -> /EN/a -> ... (as-needed, default en)
      why: "a value starting with a locale code in another case (an endless redirect)",
      run: () =>
        validatePathnames({ "/a": { en: "/EN/b" }, "/b": { en: "/EN/a" } }, ["en", "de"], PKG),
      message:
        /pathnames\["\/a"\]\["en"\]` must not start with a locale code \("EN", the locale "en"\)/,
    },
    {
      why: "a value that is another locale's home in another case (/about -> /DE -> /de)",
      run: () => validatePathnames({ "/about": { en: "/DE" } }, ["en", "de"], PKG),
      message: /\("DE", the locale "de"\)\.$/,
    },
    {
      why: "a key starting with a locale code in another case, under never too",
      run: () => check({ "/De/x": {} }, NEVER),
      message:
        /pathnames\["\/De\/x"\]` must not start with a locale code \("De", the locale "de"\)/,
    },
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
  segment: [
    {
      why: "a parameter named __proto__ (Next and vue-router drop it from their params)",
      run: () => check({ "/a/[__proto__]": { de: "/b/[__proto__]" } }),
      message:
        /pathnames\["\/a\/\[__proto__\]"\]` has a segment outside the grammar \("\[__proto__\]": a parameter cannot be named __proto__, the routers drop it from the params\)/,
    },
    {
      why: "__proto__ as a catch-all (Nuxt)",
      run: () => check({ "/a/[...__proto__]": {} }, NUXT),
      message: /cannot be named __proto__/,
    },
    {
      why: "a parameter that is not a whole segment",
      run: () => check({ "/users-[group]": {} }),
      message:
        /^\[@comvi\/next\] `pathnames\["\/users-\[group\]"\]` has a segment outside the grammar \("users-\[group\]"\): a parameter is a whole segment, `\[name\]` or `\[\.\.\.name\]`, plus `\[\[\.\.\.name\]\]` in Next or `\[\[name\]\]` in Nuxt, each name used once\.$/,
    },
    {
      why: "unbalanced brackets",
      run: () => check({ "/a/[[x]": {} }, NUXT),
      message: /has a segment outside the grammar \("\[\[x\]"\)/,
    },
    {
      why: "a parameter name used twice",
      run: () => check({ "/a/[x]/[x]": {} }),
      message: /has a segment outside the grammar \("\[x\]"\)/,
    },
    {
      why: "Nuxt's [[name]] under Next's grammar",
      run: () => check({ "/a/[[x]]": {} }, NEXT),
      message: /has a segment outside the grammar \("\[\[x\]\]"\)/,
    },
    {
      why: "Next's [[...name]] under Nuxt's grammar",
      run: () => check({ "/a/[[...x]]": {} }, NUXT),
      message: /has a segment outside the grammar \("\[\[\.\.\.x\]\]"\)/,
    },
  ],
  optional_not_last: [
    {
      why: "an optional segment that is not last",
      run: () => check({ "/a/[[x]]/b/[[y]]": {} }, NUXT),
      message:
        /pathnames\["\/a\/\[\[x\]\]\/b\/\[\[y\]\]"\]` may have one variable-length segment, and only as the last one \("b" follows/,
    },
    {
      why: "a catch-all in the middle of a value",
      run: () => check({ "/a/[...x]": { de: "/b/[...x]/c" } }),
      message: /\["de"\]` may have one variable-length segment/,
    },
  ],
  dot_segment: [
    {
      why: "a .. segment in a key",
      run: () => check({ "/a/../b": {} }),
      message: /pathnames\["\/a\/\.\.\/b"\]` must not have a "\." or "\.\." segment/,
    },
    {
      why: "a . segment in a literal value (lot A's maps too)",
      run: () => validatePathnames({ "/about": { de: "/./ueber" } }, LOCALES, PKG),
      message: /\["de"\]` must not have a "\." or "\.\." segment/,
    },
  ],
  shape: [
    {
      why: "a parameter moved (Codex's loop needs this)",
      run: () => check({ "/a/[x]/u": { de: "/r/v/[x]" } }),
      message:
        /^\[@comvi\/next\] `pathnames\["\/a\/\[x\]\/u"\]\["de"\]` \("\/r\/v\/\[x\]"\) must keep the shape of its key: segment 2 is "\[x\]" in the key and "v" here\. A translation may only rename literal segments\.$/,
    },
    {
      why: "a catch-all moved to the root",
      run: () => check({ "/docs/[[...s]]": { de: "/[[...s]]" } }),
      message: /segment 1 is "docs" in the key and "\[\[\.\.\.s\]\]" here/,
    },
    {
      why: "parameters reordered",
      run: () => check({ "/q/[a]/[b]": { de: "/q/[b]/[a]" } }),
      message: /segment 2 is "\[a\]" in the key and "\[b\]" here/,
    },
    {
      why: "a segment removed",
      run: () => check({ "/items/[s]": { de: "/[s]" } }),
      message: /segment 1 is "items" in the key and "\[s\]" here/,
    },
    {
      why: "a segment added after a parameter",
      run: () => check({ "/blog/[s]": { de: "/artikel/[s]/x" } }),
      message: /segment 3 is absent in the key and "x" here/,
    },
    {
      why: "a parameter renamed",
      run: () => check({ "/blog/[slug]": { de: "/artikel/[s]" } }),
      message: /segment 2 is "\[slug\]" in the key and "\[s\]" here/,
    },
    {
      why: "a parameter in the value of a literal key",
      run: () => check({ "/about": { de: "/ueber/[x]" } }),
      message: /segment 2 is absent in the key and "\[x\]" here/,
    },
  ],
  overlap: [
    {
      why: "two keys of equal rank at the same URLs",
      run: () => check({ "/p/[id]": {}, "/p/[slug]": {} }),
      message:
        /pathnames\["\/p\/\[slug\]"\]` matches the same URLs as another page with the same rank \(`pathnames\["\/p\/\[id\]"\]`\): change a literal segment/,
    },
    {
      why: "two values of equal rank in one locale",
      run: () => check({ "/a/[x]": { de: "/r/[x]" }, "/b/[y]": { de: "/r/[y]" } }),
      message: /pathnames\["\/b\/\[y\]"\]` in "de" \("\/r\/\[y\]"\) matches the same URLs/,
    },
    {
      why: "a value and another page's untranslated key of equal rank",
      run: () => check({ "/a/[x]": { de: "/r/[x]" }, "/r/[y]": {} }),
      message: /pathnames\["\/r\/\[y\]"\]` in "de" \("\/r\/\[y\]"\) matches the same URLs/,
    },
  ],
  optional_shadow: [
    {
      why: "a page and the same path plus [[name]]",
      run: () => check({ "/p": {}, "/p/[[x]]": {} }, NUXT),
      message:
        /pathnames\["\/p"\]` is always outranked by another page that adds an optional last segment \(`pathnames\["\/p\/\[\[x\]\]"\]`/,
    },
    {
      why: "a parameter page and the same path plus [[tab]]",
      run: () => check({ "/p/[id]/[[tab]]": {}, "/p/[id]": {} }, NUXT),
      message: /pathnames\["\/p\/\[id\]"\]` is always outranked/,
    },
  ],
  unprefixed_overlap: [
    {
      why: "never: one literal for two pages in two locales",
      run: () => check({ "/guide": { en: "/info" }, "/company": { de: "/info" } }, NEVER),
      message:
        /pathnames\["\/guide"\]` in "en" \("\/info"\) matches the same unprefixed URLs as another page in another locale that shares the route table \(`pathnames\["\/company"\]` in "de", "\/info"\)/,
    },
    {
      why: "never: a root catch-all with a translated dynamic page",
      run: () => check({ "/[...xs]": {}, "/blog/[s]": { de: "/artikel/[s]" } }, NEVER),
      message: /matches the same unprefixed URLs/,
    },
    {
      why: "never: a key every locale displaces is another page's record in another locale",
      run: () =>
        check(
          { "/a/[s]": { en: "/x/[s]", de: "/y/[s]", uk: "/z/[s]" }, "/b/[s]": { de: "/a/[s]" } },
          NEVER,
        ),
      message:
        /pathnames\["\/a\/\[s\]"\]` as a key \("\/a\/\[s\]"\) matches the same unprefixed URLs .* \(`pathnames\["\/b\/\[s\]"\]` in "de", "\/a\/\[s\]"\)/,
    },
  ],
  unprefixed_false: [
    {
      why: "never: a locale switched off for one page (one URL serves every locale)",
      run: () => check({ "/about": { de: false } }, NEVER),
      message:
        /^\[@comvi\/next\] `pathnames\["\/about"\]\["de"\]` cannot be `false` where locales share one unprefixed route table \(`localePrefix: "never"`\): one URL serves every locale there\.$/,
    },
  ],
  all_false: [
    {
      why: "a page switched off in every locale, the default included",
      run: () => check({ "/about": { en: false, de: false, uk: false } }),
      message:
        /^\[@comvi\/next\] `pathnames\["\/about"\]` is `false` in every locale: write `false` for the page to take it out of i18n, or remove the page\.$/,
    },
  ],
  false_overlap: [
    {
      why: "a page outside i18n outranked in one locale only (its one URL, two pages by cookie)",
      run: () => check({ "/b/[...x]": false, "/b/b/b": { en: "/b/a" } }),
      message:
        /^\[@comvi\/next\] `pathnames\["\/b\/\[\.\.\.x\]"\]` is `false`: its one unprefixed URL is read in every locale, and another page's record meets it at the same rank or outranks it in some locales only \(`pathnames\["\/b\/b\/b"\]` in "en", "\/b\/a"\): give that page the same path in every locale and as its key, or paths that do not meet\.$/,
    },
  ],
  false_param: [
    {
      why: "a page outside i18n that starts with a parameter (Next's [locale] folder takes its URLs)",
      run: () => check({ "/[...slug]": false }),
      message:
        /^\[@comvi\/next\] `pathnames\["\/\[\.\.\.slug\]"\]` is `false` and starts with a parameter: a page outside i18n starts with a literal segment, so that neither a locale prefix nor a localized page can take its URLs\.$/,
    },
  ],
  href_template: [
    {
      why: "a bracketed pathname that is not a key",
      run: () => templateRef(HREF_MAP, "/post/[slug]", { slug: "x" }),
      message:
        /^\[@comvi\/next\] `pathname` "\/post\/\[slug\]" is not a key of `pathnames`: a `pathname` with brackets names a page by its key\.$/,
    },
  ],
  param_missing: [
    {
      why: "a required parameter without a value",
      run: () => templateRef(HREF_MAP, "/blog/[slug]", {}),
      message: /`pathname` "\/blog\/\[slug\]" has no value for the required parameter "slug"\.$/,
    },
  ],
  param_value: [
    {
      why: "a catch-all element ..",
      run: () => encodeCaptures(HREF_MAP, "/docs/[...path]", { path: ["a", ".."] }),
      message:
        /gives a parameter an empty, "\." or "\.\." segment, which a URL drops or resolves away \("path": \["a","\.\."\]\)\.$/,
    },
  ],
  param_kind: [
    {
      why: "a string for a catch-all",
      run: () => encodeCaptures(HREF_MAP, "/docs/[...path]", { path: "a/b" }),
      message:
        /gives a list to a single parameter, a string to a catch-all, or a value that is not a string \("path"\)\.$/,
    },
  ],
  param_unknown: [
    {
      why: "a translated value under a name the page's key does not have",
      run: () =>
        localizedRef(
          HREF_MAP,
          { key: "/blog/[slug]", captures: { slug: "x" } },
          { de: { slag: "y" } },
          "de",
        ),
      message:
        /^\[@comvi\/next\] `pathname` "\/blog\/\[slug\]" translates a parameter its key does not have \("slag"; its parameters: "slug"\)\.$/,
    },
  ],
  unprefixed_shadow: [
    {
      // B1's accepted example, which the strengthened gate showed ambiguous: `/blog/neu` is
      // the blog page with an English cookie and `/artikel/neu` with a German one.
      why: "never: a literal page outranks a template in German only",
      run: () => check({ "/blog/[s]": { de: "/artikel/[s]" }, "/artikel/neu": {} }, NEVER),
      message:
        /pathnames\["\/artikel\/neu"\]` in "de" \("\/artikel\/neu"\) outranks another page in this locale for parameter values where their keys do not, so one unprefixed URL would be two pages \(`pathnames\["\/blog\/\[s\]"\]`, "\/artikel\/\[s\]"; as the key "\/blog\/neu" it would not\): list the outranking page/,
    },
    {
      why: "never: a translated literal sibling translated differently from its key",
      run: () =>
        check(
          { "/blog/[slug]": { de: "/artikel/[slug]" }, "/blog/new": { de: "/artikel/neu" } },
          NEVER,
        ),
      message: /pathnames\["\/blog\/new"\]` in "de" \("\/artikel\/neu"\) outranks/,
    },
    {
      // Rejected though safe (both locales have the same public records): conservative,
      // may be relaxed; the message names the fix.
      why: "never: Codex's safe map, a literal page under a translated key's public path",
      run: () =>
        check(
          { "/posts/[slug]": { en: "/blog/[slug]", de: "/blog/[slug]" }, "/blog/new": {} },
          NEVER,
        ),
      message:
        /\(`pathnames\["\/posts\/\[slug\]"\]`, "\/blog\/\[slug\]"; as the key "\/posts\/new" it would not\): list the outranking page under the other page's key path, translate/,
    },
  ],
  no_url: [
    {
      why: "a server redirect to an href with no URL in the locale (5.1)",
      run: () => requireUrl(PKG, "", '`redirect` href "/only-en" in "de"'),
      message:
        /^\[@comvi\/next\] `redirect` href "\/only-en" in "de" has no URL in that locale: the page is `false` there, or its URL there is another page's, or the href is ""\.$/,
    },
  ],
  slash_mismatch: [
    {
      why: "trailingSlash true where next.config trailingSlash is false (5.7)",
      run: () => checkFrameworkSlash(PKG, true, false, "next.config `trailingSlash`"),
      message:
        /^\[@comvi\/next\] `trailingSlash` \(true\) differs from the framework's own trailing-slash setting, which redirects every URL that disagrees \(next.config `trailingSlash`: false\): set both to the same value\.$/,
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

describe("validatePathnames: what design note B.2 accepts, and the winner it leaves", () => {
  it.each([
    ["a literal sibling of a template", { "/blog/new": {}, "/blog/[slug]": {} }, NEXT],
    ["a deeper page under a catch-all", { "/shop/product/[id]": {}, "/shop/[...path]": {} }, NEXT],
    [
      "a root catch-all with a translated page (prefixed modes)",
      { "/[...slug]": {}, "/blog/[slug]": { de: "/artikel/[slug]" } },
      NUXT,
    ],
    [
      "the exact parent of a catch-all that can be empty (Next)",
      { "/p": {}, "/p/[[...xs]]": {} },
      NEXT,
    ],
    ["the exact parent of a catch-all (Nuxt)", { "/docs": {}, "/docs/[...path]": {} }, NUXT],
    ["crossing templates", { "/y/[b]": {}, "/[a]/x": {} }, NEXT],
    ["a param and an optional at one position (Nuxt)", { "/p/[id]": {}, "/p/[[id]]": {} }, NUXT],
    [
      "a displaced key under another page's template",
      { "/blog/[s]": { de: "/artikel/[s]" }, "/artikel/neu": { de: "/sonder" } },
      NEXT,
    ],
    [
      "the plan's /info fixture (always, as-needed)",
      { "/about": { de: "/info" }, "/info-page": { uk: "/info" } },
      NEXT,
    ],
    [
      "never: the fix the unprefixed_shadow message names (the literal under the key's path)",
      {
        "/posts/[slug]": { en: "/blog/[slug]", de: "/blog/[slug]", uk: "/blog/[slug]" },
        "/posts/new": { en: "/blog/new", de: "/blog/new", uk: "/blog/new" },
      },
      NEVER,
    ],
    [
      "never: the higher-ranked record is its page's in every locale and among the keys",
      { "/blog/[s]": { de: "/blog/[s]" }, "/blog/neu": {} },
      NEVER,
    ],
  ] as const)("%s", (_why, map, opts) => {
    expect(() => check(map, opts)).not.toThrow();
  });

  it("brackets without the adapter's options still throw `later` (the adapters' stub until their lot)", () => {
    expect(() => validatePathnames({ "/blog/[s]": {} }, LOCALES, PKG)).toThrow(/is not supported/);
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
