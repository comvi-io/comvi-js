// core + ICU with the devtools plugin: what an app that opts into the browser extension
// ships. Exactly core-icu.ts plus `plugins: [devtools()]`, so the increment over core-icu is
// what devtools() adds.
import { createI18n } from "@comvi/core";
import { devtools } from "@comvi/core/devtools";

const i18n = createI18n({
  locale: "en",
  messages: {
    en: { hi: "Hello, {name}!", items: "{count, plural, one {# item} other {# items}}" },
  },
  plugins: [devtools()],
});
export const out = [i18n.t("hi", { name: "Ann" }), i18n.t("items", { count: 2 })];
