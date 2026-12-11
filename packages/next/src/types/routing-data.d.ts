// `@comvi/next/routing-data`: the module `withComvi()` generates (`.comvi/routing.js`) and aliases
// this specifier to. The package's own export of it is the stub (`src/routing-data.ts`) that
// throws `COMVI_ROUTING_PLUGIN`. Declared here so `routing/Boundary` type-checks against the
// specifier, not against a file of this package.
declare module "@comvi/next/routing-data" {
  const data: unknown;
  export default data;
}
