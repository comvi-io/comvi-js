// One `@comvi/vue` specifier; ICU is always on, so the row renders the plural text, the same
// work as vue-i18n's message compiler.
import { createI18n, useI18n } from "@comvi/vue";
const i18n = createI18n({
  locale: "en",
  messages: { en: { items: "{count, plural, one {# item} other {# items}}" } },
});
console.log(i18n.t("items" as never, { count: 2 } as never), useI18n);
