// The routing contract's D1 options in the types: `use` is a key of the routing, its entries
// only the package's plugin values; `domains` entries are typed against `locales`;
// `localePrefixes` names the locales; `alternateLinks` takes `{ origin }`; `trustForwardedHost`
// belongs to `createMiddleware`; `prefix_and_default` is the fourth mode.
import { defineRouting, domains, getAlternates, createGetPathname } from "@comvi/next";
import type { DomainConfig, LocalePrefixMode, RoutingPlugin } from "@comvi/next";
import { alternateLinks, createMiddleware } from "../../src/middleware";
import type { AlternateLinksOptions } from "../../src/middleware";

const routing = defineRouting({
  locales: ["en", "de", "uk"],
  defaultLocale: "en",
  localePrefix: "prefix_and_default",
  localePrefixes: { uk: "/ua" },
  domains: [
    { domain: "example.com", defaultLocale: "en", locales: ["en", "uk"] },
    { domain: "example.de", defaultLocale: "de", locales: ["de"] },
  ],
  use: [domains()],
});
createMiddleware({ ...routing, use: [...routing.use, alternateLinks()] });
createMiddleware({ ...routing, trustForwardedHost: true });
createMiddleware({
  locales: ["en"],
  defaultLocale: "en",
  use: [alternateLinks({ origin: "https://example.com" })],
});
createGetPathname(routing)({ locale: "de", href: "/about", domain: "example.com" });
getAlternates(routing, { locale: "de", href: "/about" });

defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  // @ts-expect-error -- fr is not a locale of this routing
  domains: [{ domain: "example.com", defaultLocale: "fr", locales: ["en", "de"] }],
  use: [domains()],
});
defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  // @ts-expect-error -- a domain's locales are the routing's
  domains: [{ domain: "example.com", defaultLocale: "en", locales: ["en", "xx"] }],
  use: [domains()],
});
// (a prefix for a locale outside `locales` is `unknown_locale` at runtime, as a `pathnames` value's)
// @ts-expect-error -- `use` takes the package's plugins, not a function
defineRouting({ locales: ["en"], defaultLocale: "en", use: [() => {}] });
// (`trustForwardedHost` in `defineRouting` is `unknown_key` at runtime, as every middleware option)
// @ts-expect-error -- origin is a string
alternateLinks({ origin: 1 });
// @ts-expect-error -- alternateLinks takes an options object, not the origin
alternateLinks("https://example.com");

const mode: LocalePrefixMode = "prefix_and_default";
const entry: DomainConfig<"en"> = { domain: "example.com", defaultLocale: "en", locales: ["en"] };
const plugin: RoutingPlugin = domains();
// @ts-expect-error -- owner 02.12.2026: the plugin is a call, `domains()`
const uncalled: RoutingPlugin = domains;
const options: AlternateLinksOptions = { origin: "https://example.com" };
void [mode, entry, plugin, uncalled, options];

// Review R4 #1: getAlternates takes no `domain` (SEO URLs are always on each locale's home).
// @ts-expect-error `domain` is not an option of getAlternates
getAlternates(routing, { locale: "de", href: "/about", domain: "example.com" });
