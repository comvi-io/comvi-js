/**
 * What a developer reads for a wrong value of the D1 module keys in `nuxt.config` (5.4, 5.6,
 * 5.9): one diagnostic, naming the key. A locale a `domains` entry names that is not one of
 * `locales` is not expressible in the option types (`locales` is any string list there): the
 * build's `unknown_locale` error is that check. So is `alternateLinks: true` without `domains`
 * (`link_origin`): the types cannot see the other key.
 */
import type { NuxtI18nOptions } from "../../src/types";

type D1 = Pick<
  NuxtI18nOptions,
  "domains" | "alternateLinks" | "localePrefixes" | "trustForwardedHost"
>;

export const links: D1 = { alternateLinks: {} }; // error: TS2322 Type '{}' is not assignable to type 'boolean | { origin: string; }
export const entry: D1 = { domains: [{ domain: "example.de", defaultLocale: "de" }] }; // error: TS2741 Property 'locales' is missing
export const trust: D1 = { trustForwardedHost: "yes" }; // error: TS2322 Type 'string' is not assignable to type 'boolean | undefined'
export const prefix: D1 = { localePrefixes: { de: 1 } }; // error: TS2322 Type 'number' is not assignable to type 'string'
export const ok: D1 = {
  domains: [{ domain: "example.de", defaultLocale: "de", locales: ["de"] }],
  alternateLinks: true,
  localePrefixes: { de: "/deutsch" },
  trustForwardedHost: true,
};
