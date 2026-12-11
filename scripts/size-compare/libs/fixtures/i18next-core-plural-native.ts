// i18next's native plural: suffix keys resolved through Intl.PluralRules, no i18next-icu.
// Same visible output as comvi-core-plural.ts: "2 items".
import i18next from "i18next";
void i18next.init({
  lng: "en",
  resources: {
    en: { translation: { items_one: "{{count}} item", items_other: "{{count}} items" } },
  },
});
console.log(i18next.t("items", { count: 2 }));
