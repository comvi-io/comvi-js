// @nuxtjs/i18n with the leanest DOCUMENTED bundle options (i18n.nuxtjs.org/docs/api/options,
// read 2026-12-06): bundle.runtimeOnly (message compiler not bundled; messages must resolve at
// build time), bundle.dropMessageCompiler (tree-shake the compiler; resources precompiled by the
// module), bundle.fullInstall false (do not install the full set of APIs/components),
// bundle.compositionOnly true (default; legacy API tree-shaken).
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
      runtimeOnly: true,
      dropMessageCompiler: true,
      fullInstall: false,
    },
  },
});
