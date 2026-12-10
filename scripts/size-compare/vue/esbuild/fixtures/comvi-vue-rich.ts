// @comvi/vue with its rich-text component <T> imported as well. Same output: "2 items".
import { createI18n, useI18n, T } from "@comvi/vue";
const i18n = createI18n({
  locale: "en",
  messages: { en: { items: "{count, plural, one {# item} other {# items}}" } },
});
console.log(i18n.t("items" as never, { count: 2 } as never), useI18n, T);
