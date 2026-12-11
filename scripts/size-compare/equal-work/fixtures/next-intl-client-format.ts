// next-intl's client provider and hook: the plural, the number and the date in one ICU message,
// formatted by intl-messageformat (react-dom/server external). The same output as
// comvi-next-client-format.ts.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { NextIntlClientProvider, useTranslations } from "next-intl";

const Cart = () => {
  const t = useTranslations();
  return createElement(
    "p",
    null,
    t("line", { count: 2, price: 1234.5, when: new Date(Date.UTC(2026, 11, 11, 12)) }),
  );
};

console.log(
  renderToString(
    createElement(
      NextIntlClientProvider,
      {
        locale: "en",
        timeZone: "UTC",
        messages: {
          line: "{count, plural, one {# item} other {# items}} · {price, number} · {when, date, medium}",
        },
      },
      createElement(Cart),
    ),
  ),
);
