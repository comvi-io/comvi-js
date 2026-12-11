// react-i18next with i18next's native suffix-key plural. Provider and hook referenced, as in
// comvi-react.ts. Same visible output: "2 items".
import i18next from "i18next";
import { initReactI18next, useTranslation, I18nextProvider } from "react-i18next";
void i18next.use(initReactI18next).init({
  lng: "en",
  resources: {
    en: { translation: { items_one: "{{count}} item", items_other: "{{count}} items" } },
  },
});
console.log(i18next.t("items", { count: 2 }), I18nextProvider, useTranslation);
