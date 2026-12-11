// Control: comvi-core-format.ts without the formatters (the plural only). Not paired with another
// library; it shows what @comvi/core/format adds.
import { createI18n } from "@comvi/core";
const i18n = createI18n({
  locale: "en",
  messages: { en: { items: "{count, plural, one {# item} other {# items}}" } },
});
console.log(`<p>${i18n.t("items" as never, { count: 2 } as never)}</p>`);
