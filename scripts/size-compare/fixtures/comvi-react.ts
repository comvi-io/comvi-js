// One `@comvi/react` specifier; ICU is always on, so the row renders the plural text.
import { createI18n, I18nProvider, useI18n } from "@comvi/react";
const i18n = createI18n({
  locale: "en",
  messages: { en: { items: "{count, plural, one {# item} other {# items}}" } },
});
console.log(i18n.t("items" as never, { count: 2 } as never), I18nProvider, useI18n);
