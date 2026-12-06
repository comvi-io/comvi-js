// The tests' `@comvi/next/routing-data` (vitest.config.ts): what `withComvi()` writes into an app's
// `.comvi/routing.js` for this routing (`routingModule`, tests/with-comvi-routing.test.ts).
export default {
  locales: ["en", "de"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  localeCookie: "comvi_locale",
  c: { m: { "/about": { de: "/ueber-uns" } }, o: { "": [], en: [], de: [] } },
};
