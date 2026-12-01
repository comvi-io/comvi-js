/**
 * What a developer reads for a wrong value in the routing contract's D1 options: one diagnostic
 * per mistake, naming the value and what is allowed, never "No overload matches this call". Each
 * line marked `// error: TSxxxx <text>` must get exactly that (tooling/pin-diagnostics.mjs).
 */
import { defineRouting, domains } from "@comvi/next";
import { alternateLinks } from "../../src/middleware";

export const wrongDomainLocale = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  // the one diagnostic is on the key; its last line names the value
  domains: [{ domain: "example.com", defaultLocale: "fr", locales: ["en"] }], // error: TS2322 Types of property 'defaultLocale' are incompatible. Type '"fr"' is not assignable to type '"en" | "de"'.
  use: [domains],
});

export const wrongServedLocale = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  domains: [{ domain: "example.com", defaultLocale: "en", locales: ["en", "xx"] }], // error: TS2322 Type '["en", "xx"]' is not assignable to type 'readonly ("en" | "de")[]'.
  use: [domains],
});

export const missingOrigin = alternateLinks({}); // error: TS2345 Property 'origin' is missing in type '{}' but required in type 'AlternateLinksOptions'

export const notAPlugin = defineRouting({
  locales: ["en"],
  defaultLocale: "en",
  use: [() => {}], // error: TS2741 Property 'name' is missing in type '() => void' but required in type 'RoutingPlugin'
});
