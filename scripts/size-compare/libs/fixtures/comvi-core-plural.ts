// The same ICU plural text as i18next-core-icu.ts and use-intl-core.ts.
import { createI18n } from "@comvi/core";
const i18n = createI18n({
  locale: "en",
  messages: { en: { items: "{count, plural, one {# item} other {# items}}" } },
});
console.log(i18n.t("items" as never, { count: 2 } as never));
