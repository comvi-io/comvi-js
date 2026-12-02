/**
 * comvi-e2e (review R2d stands, the `*-opts` stands, `COMVI_E2E_OPTS=1`): pages with route fields
 * in `definePageMeta` (scanned by Nuxt), an alias and a record redirect, beside the app's
 * `localeCookie: false` and detection options.
 */
export default {
  srcDir: "app/",
  // The catalog mock's address for `cdn()` on both sides; the run sets it
  // (`NUXT_PUBLIC_COMVI_E2E_MOCK`), since the mock's port follows the checkout.
  runtimeConfig: { public: { comviE2eMock: "http://127.0.0.1:45811" } },
};
