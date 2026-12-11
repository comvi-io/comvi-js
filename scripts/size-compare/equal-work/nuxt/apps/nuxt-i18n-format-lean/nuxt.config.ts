// @nuxtjs/i18n with the smallest bundle options that still render (i18n.nuxtjs.org/docs/api/options):
// bundle.fullInstall false ("Whether to install the full set of APIs, components, etc."),
// bundle.compositionOnly true (the default), and the date formatted with d() and inline options.
// bundle.runtimeOnly changes no byte of the client JS; bundle.dropMessageCompiler renders the raw
// message "{n} item | {n} items" after hydration. See ../option-probe-2026-12-11.txt.
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: false },
  modules: ["@nuxtjs/i18n"],
  i18n: {
    locales: [{ code: "en", file: "en.json" }],
    defaultLocale: "en",
    strategy: "no_prefix",
    vueI18n: "./i18n.config.ts",
    bundle: {
      compositionOnly: true,
      fullInstall: false,
    },
  },
});
