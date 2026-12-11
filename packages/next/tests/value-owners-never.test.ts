// @vitest-environment node
/**
 * Under `never` with domains, translated values: the locales that keep an hreflang are those that
 * own their URL without values, and a domain's own default, which reads its URL back in itself. Where the page has no untranslated URL in the default locale (no
 * canonical to start from), ownership is still computed per locale, never a throw.
 */
import { describe, expect, it } from "vitest";
import { defineRouting } from "../src/routing/defineRouting";
import { getAlternates } from "../src/routing/alternates";
import { domains } from "../src/routing/domains";

const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  localePrefix: "never",
  pathnames: { "/[section]/help": {} },
  domains: [
    { domain: "a.test", defaultLocale: "en", locales: ["en"] },
    { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  ],
  use: [domains()],
});

describe("valueOwners without an untranslated default URL", () => {
  it("getAlternates with a German value for /[section]/help (section en): German keeps its hreflang", () => {
    // b.test serves German only: its unprefixed URL is read back in German.
    expect(
      getAlternates(routing, {
        locale: "de",
        href: { pathname: "/[section]/help", params: { section: "en" } },
        params: { de: { section: "hilfe" } },
      }),
    ).toMatchObject({
      canonical: "https://b.test/hilfe/help",
      languages: { de: "https://b.test/hilfe/help" },
    });
  });
});
