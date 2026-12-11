// Negative control: the plural messages SELECT the form by count (0, 1, 2, 5), unbundled,
// NODE_ENV=production. vue-i18n's pipe form picks by index (0 -> first, 1 -> second, else third).
import { createI18n as comvi } from "@comvi/vue";
import { createI18n as vueI18n } from "vue-i18n";
import { createI18n as petite } from "petite-vue-i18n";
const counts = [0, 1, 2, 5];
const c = comvi({
  locale: "en",
  messages: { en: { items: "{count, plural, one {# item} other {# items}}" } },
});
console.log(
  "@comvi/vue ICU        ",
  counts.map((n) => c.t("items", { count: n })),
);
const v = vueI18n({
  legacy: false,
  locale: "en",
  messages: { en: { items: "no items | {n} item | {n} items" } },
});
console.log(
  "vue-i18n pipe         ",
  counts.map((n) => v.global.t("items", n)),
);
const p = petite({ locale: "en", messages: { en: { items: "no items | {n} item | {n} items" } } });
console.log(
  "petite-vue-i18n pipe  ",
  counts.map((n) => p.global.t("items", n)),
);
