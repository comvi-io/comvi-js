// next-intl with its experimental `messages.precompile` plugin option (next-intl 4.17.2): the
// same fixture as next-intl-client-format.ts, built the way the plugin builds it. measure.mjs
// compiles _next-intl-en.json with @eloqnt/icu-minify/compile into `export default JSON.parse(...)`, as
// next-intl's catalogLoader does, and resolves use-intl/format-message to
// use-intl/format-message/format-only, as its getNextConfig does. The same output.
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
