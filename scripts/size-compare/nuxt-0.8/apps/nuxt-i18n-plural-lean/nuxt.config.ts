// @nuxtjs/i18n with the leanest DOCUMENTED bundle options that still render (i18n.nuxtjs.org/docs/
// api/options, read 2026-12-06): bundle.fullInstall false ("Whether to install the full set of
// APIs, components, etc."), bundle.compositionOnly true (default). bundle.runtimeOnly and
// bundle.dropMessageCompiler are NOT set: with either, the browser renders the raw message
// "no items | {n} item | {n} items" after hydration (apps nuxt-i18n-plural-dropcompiler*).
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: false },
  modules: ["@nuxtjs/i18n"],
  i18n: {
    locales: [{ code: "en", file: "en.json" }],
    defaultLocale: "en",
    strategy: "no_prefix",
    lazy: false,
    vueI18n: "./i18n.config.ts",
    bundle: {
      compositionOnly: true,
      fullInstall: false,
    },
  },
});
