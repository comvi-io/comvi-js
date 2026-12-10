// `@comvi/react` with the CDN loader, `cdn()` from the same root: the row next to i18next +
// react-i18next + i18next-icu + i18next-http-backend.
import { cdn, createI18n, I18nProvider, useI18n } from "@comvi/react";
const i18n = createI18n({ locale: "en", loader: cdn("https://cdn.comvi.io/your-distribution-id") });
void i18n.ready.then(() =>
  console.log(i18n.t("items" as never, { count: 2 } as never), I18nProvider, useI18n),
);
