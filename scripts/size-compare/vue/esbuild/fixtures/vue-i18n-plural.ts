// vue-i18n's native pipe plural, compiled at runtime by @intlify/message-compiler (kept).
// t(key, count) selects the form and sets {n}. Same visible output: "2 items".
import { createI18n, useI18n } from "vue-i18n";
const i18n = createI18n({
  legacy: false,
  locale: "en",
  messages: { en: { items: "no items | {n} item | {n} items" } },
});
console.log(i18n.global.t("items", 2), useI18n);
