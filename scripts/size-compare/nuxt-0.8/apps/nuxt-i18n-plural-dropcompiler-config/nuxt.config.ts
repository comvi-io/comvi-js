// @nuxtjs/i18n with the leanest DOCUMENTED bundle options (i18n.nuxtjs.org/docs/api/options,
// read 2026-12-06) and the message in the vueI18n config (pre-compiled by the module), because
// with a locale JSON file the same bundle options render the raw message on the client.
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: false },
  modules: ["@nuxtjs/i18n"],
  i18n: {
    locales: [{ code: "en" }],
    defaultLocale: "en",
    strategy: "no_prefix",
    lazy: false,
    vueI18n: "./i18n.config.ts",
    bundle: {
      compositionOnly: true,
      runtimeOnly: true,
      dropMessageCompiler: true,
      fullInstall: false,
    },
  },
});
