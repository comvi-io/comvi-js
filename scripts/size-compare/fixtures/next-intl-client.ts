// next-intl's client provider and hook rendering the same ICU plural as comvi-next-client.ts
// (react-dom/server external on both sides).
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { NextIntlClientProvider, useTranslations } from "next-intl";

const Cart = () => {
  const t = useTranslations();
  return createElement("p", null, t("items", { count: 2 }));
};

console.log(
  renderToString(
    createElement(
      NextIntlClientProvider,
      {
        locale: "en",
        timeZone: "UTC",
        messages: { items: "{count, plural, one {# item} other {# items}}" },
      },
      createElement(Cart),
    ),
  ),
);
