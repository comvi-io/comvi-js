import { cdn, createCatalogStore, defineI18nOptions } from "@comvi/nuxt/i18n";
import { useRuntimeConfig } from "#imports";

// comvi-e2e (the `*-opts` stands): catalogs from a CDN with the platform's layout, the e2e's
// catalog mock (`<base>/<ns>/<locale>.json` for every namespace), on the server and in the browser.
// Its address is the run's (`NUXT_PUBLIC_COMVI_E2E_MOCK`: the mock's port follows the checkout).
// One store above the factory, as the README says: every request's instance shares its catalogs.
const store = createCatalogStore();

export default defineI18nOptions((event) => ({
  loader: cdn(useRuntimeConfig(event).public.comviE2eMock as string, { root: false, store }),
}));
