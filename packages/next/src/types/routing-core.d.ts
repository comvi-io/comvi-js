// `@comvi/next/routing-core`: INTERNAL, not a public API (no documentation, no stability). The map
// seam of the browser's href contract: `routing/core` (the full core, what the specifier resolves
// to without `withComvi()`), or `routing/core.prefix`, which `withComvi()` aliases it to in the
// browser build of a routing without `pathnames`. Declared here, through the prefix-only core
// (each of its exports is typed as the full core's), so `utils`, `switch` and `MapCookieRule`
// type-check against the specifier, and a name one core lacks fails the type check. Not a
// `paths` mapping: a bundler that reads `tsconfig.json` (esbuild) would follow it into `src/`.
declare module "@comvi/next/routing-core" {
  type Prefix = typeof import("../routing/core.prefix");
  export const tableOf: Prefix["tableOf"];
  export const toCanonical: Prefix["toCanonical"];
  export const templateHref: Prefix["templateHref"];
  export const matchHref: Prefix["matchHref"];
  export const foreignPage: Prefix["foreignPage"];
  export const hrefPage: Prefix["hrefPage"];
  export const pageAt: Prefix["pageAt"];
  export const pageUrl: Prefix["pageUrl"];
  export const localizedRef: Prefix["localizedRef"];
  export const recordsLocale: Prefix["recordsLocale"];
  export const usableValues: Prefix["usableValues"];
}
