/**
 * comvi-e2e (review R2d S1, `COMVI_E2E_STATIC=inline`, a domains build that must fail): a layer
 * whose page caches itself with an inline `defineRouteRules`, which Nuxt hands to Nitro only
 * after Nitro is created.
 */
export default {
  srcDir: "app/",
  experimental: { inlineRouteRules: true },
};
