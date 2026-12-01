/**
 * comvi-e2e (lot D2, the `*-d2` stands): a local layer the app extends when built with
 * `COMVI_E2E_D2=1`. It provides (1) the i18n factory `app/comvi.i18n.ts` (the stand removes the
 * app's own, so the layer's is the first found), (2) a page, `/layered`, and (3) `comvi` module
 * options: `trailingSlash`, `redirectStatusCode` and a `pathnames` key for its page, which Nuxt
 * merges into the app's map. Plain data, so the app's type check needs no layer types.
 */
export default {
  srcDir: "app/",
  comvi: {
    // comvi-e2e (fix round S1, `COMVI_E2E_LAYER_CONFLICT=1`, a build that must fail): an array
    // option the app sets too, which Nuxt would concatenate.
    ...(process.env.COMVI_E2E_LAYER_CONFLICT === "1"
      ? { localeDetection: { order: ["query", "cookie", "accept-language"] } }
      : {}),
    // comvi-e2e (fix N9, `COMVI_E2E_SLASH_FALSE=1`): the `false` policy on a built stand.
    trailingSlash: process.env.COMVI_E2E_SLASH_FALSE !== "1",
    redirectStatusCode: 308,
    pathnames: { "/layered": { de: "/geschichtet" } },
  },
};
