// i18next + react-i18next: the plural, the number and the date in one message, with i18next's
// native suffix-key plural and its built-in formatter, server-rendered (react-dom/server
// external). The same output as comvi-react-format.ts.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import i18next from "i18next";
import { I18nextProvider, useTranslation } from "react-i18next";
declare const __COUNT__: number;
void i18next.init({
  lng: "en",
  resources: {
    en: {
      translation: {
        line_one: "{{count}} item · {{price, number}} · {{when, datetime}}",
        line_other: "{{count}} items · {{price, number}} · {{when, datetime}}",
      },
    },
  },
});
const Cart = () => {
  const { t } = useTranslation();
  const line = t("line", {
    count: __COUNT__,
    price: 1234.5,
    when: new Date(Date.UTC(2026, 11, 11, 12)),
    formatParams: { when: { dateStyle: "medium", timeZone: "UTC" } },
  });
  return createElement("p", null, line);
};
console.log(renderToString(createElement(I18nextProvider, { i18n: i18next }, createElement(Cart))));
