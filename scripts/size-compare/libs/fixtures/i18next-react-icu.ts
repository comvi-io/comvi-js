// react-i18next + i18next-icu, the same ICU plural text as comvi-react.ts. Provider and hook
// referenced. Same visible output: "2 items".
import i18next from "i18next";
import ICU from "i18next-icu";
import { initReactI18next, useTranslation, I18nextProvider } from "react-i18next";
void i18next
  .use(ICU)
  .use(initReactI18next)
  .init({
    lng: "en",
    resources: { en: { translation: { items: "{count, plural, one {# item} other {# items}}" } } },
  });
console.log(i18next.t("items", { count: 2 }), I18nextProvider, useTranslation);
