// Control: comvi-core-format.ts without the formatters (the plural only). Not paired with another
// library; it shows what @comvi/core/format adds.
import { createI18n } from "@comvi/core";
declare const __COUNT__: number;
const i18n = createI18n({
  locale: "en",
  messages: { en: { items: "{count, plural, one {{count} item} other {{count} items}}" } },
});
console.log(`<p>${i18n.t("items" as never, { count: __COUNT__ } as never)}</p>`);
