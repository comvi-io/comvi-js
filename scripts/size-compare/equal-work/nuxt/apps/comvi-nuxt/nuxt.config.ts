export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: false },
  modules: ["@comvi/nuxt"],
  comvi: {
    defaultLocale: "en",
    locales: ["en"],
    // Required in 0.8: one time zone for the server render and the browser.
    timeZone: "UTC",
    messages: {
      en: { items: "{count, plural, one {{count} item} other {{count} items}}" },
    },
  },
});
