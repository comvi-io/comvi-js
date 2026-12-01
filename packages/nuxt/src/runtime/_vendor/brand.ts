// GENERATED from packages/locale-routing/src/brand.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
/**
 * The brand of the built-in routing plugins (review N5): `use` takes only the values this
 * package makes (`domains`, `alternateLinks(...)`), recognized by this symbol, which no public
 * entry exports, so `use` is no public plugin API. Its own module, so a plugin module can
 * import it without the composer.
 */
export const BUILTIN: unique symbol = Symbol("comvi.routing-plugin");

/**
 * Brand a built-in plugin value. Called with `/* @__PURE__ *\/` where a module defines one at its
 * top level: an object literal with the computed `[BUILTIN]` key is not provably free of side
 * effects, so a bundler would keep it (and every function it references) in each bundle that
 * includes the module; a pure call of an object of plain keys is dropped when unused (5.12).
 */
export function builtin<T extends object>(plugin: T): T {
  (plugin as { [BUILTIN]?: true })[BUILTIN] = true;
  return plugin;
}
