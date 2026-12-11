// i18next + react-i18next + i18next-icu: the plural, the number and the date in one ICU message,
// formatted by intl-messageformat, server-rendered (react-dom/server external). The same output
// as comvi-react-format.ts.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import i18next from "i18next";
import ICU from "i18next-icu";
import { I18nextProvider, initReactI18next, useTranslation } from "react-i18next";
void i18next
  .use(ICU)
  .use(initReactI18next)
  .init({
    lng: "en",
    resources: {
      en: {
        translation: {
          line: "{count, plural, one {# item} other {# items}} · {price, number} · {when, date, medium}",
        },
      },
    },
  });
const Cart = () => {
  const { t } = useTranslation();
  return createElement(
    "p",
    null,
    t("line", { count: 2, price: 1234.5, when: new Date(Date.UTC(2026, 11, 11, 12)) }),
  );
};
console.log(renderToString(createElement(I18nextProvider, { i18n: i18next }, createElement(Cart))));
