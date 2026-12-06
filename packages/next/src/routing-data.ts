/**
 * `@comvi/next/routing-data` without `withComvi()`: the specifier the routed `<I18nProvider>`
 * (`@comvi/next/navigation`) reads its routing from. `withComvi()` in next.config generates the
 * app's routing module (`.comvi/routing.js`) and aliases this specifier to it, for Turbopack and
 * webpack; an app that routes without the plugin reaches this file and fails here, in
 * `next dev` and in `next build`.
 */
throw new Error(
  '[@comvi/next] COMVI_ROUTING_PLUGIN: the routed <I18nProvider> of @comvi/next/navigation reads the routing that withComvi() generates. Wrap next.config in withComvi() from @comvi/next/plugin (`export default withComvi()(nextConfig)`); with the routing elsewhere than i18n/routing.ts or src/i18n/routing.ts, name it: withComvi({ routing: "./path/to/routing.ts" }).',
);

/**
 * The app's routing as data, which `withComvi()` generates from the routing file. This file is
 * what the specifier resolves to without the plugin: it throws on import.
 */
const data: unknown = undefined;
export default data;
