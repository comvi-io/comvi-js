// petite-vue-i18n, the translation-only distribution of vue-i18n (no n/d formatters, no
// <i18n-t>, flat key-value messages), pipe plural compiled at runtime. Same output: "2 items".
import { createI18n, useI18n } from "petite-vue-i18n";
const i18n = createI18n({
  locale: "en",
  messages: { en: { items: "no items | {n} item | {n} items" } },
});
console.log(i18n.global.t("items", 2), useI18n);
