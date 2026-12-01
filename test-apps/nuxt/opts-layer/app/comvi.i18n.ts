import { cdn, defineI18nOptions } from "@comvi/nuxt/i18n";

// comvi-e2e (the `*-opts` stands): catalogs from a CDN with the platform's layout, the e2e's
// catalog mock (`<base>/<ns>/<locale>.json` for every namespace), on the server and in the browser.
export default defineI18nOptions(() => ({
  loader: cdn("http://127.0.0.1:45811", { root: false }),
}));
