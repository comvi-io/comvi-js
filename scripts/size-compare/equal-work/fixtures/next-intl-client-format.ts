// next-intl's client provider and hook: the plural, the number and the date in one ICU message,
// compiled and formatted at run time by intl-messageformat (react-dom/server external). The
// catalog is the JSON file an app imports, _next-intl-en.json. The same output as
// comvi-next-client-format.ts.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import messages from "./_next-intl-en.json";
declare const __COUNT__: number;

const Cart = () => {
  const t = useTranslations();
  return createElement(
    "p",
    null,
    t("line", { count: __COUNT__, price: 1234.5, when: new Date(Date.UTC(2026, 11, 11, 12)) }),
  );
};

console.log(
  renderToString(
    createElement(
      NextIntlClientProvider,
      { locale: "en", timeZone: "UTC", messages },
      createElement(Cart),
    ),
  ),
);
