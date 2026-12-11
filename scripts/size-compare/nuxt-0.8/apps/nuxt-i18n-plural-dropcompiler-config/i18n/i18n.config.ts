// The message sits in the vueI18n config, which the docs say the module pre-compiles with the
// vue-i18n message compiler at build time (i18n.nuxtjs.org/docs/api/options, "vueI18n").
export default defineI18nConfig(() => ({
  legacy: false,
  messages: { en: { items: "no items | {n} item | {n} items" } },
}));
