// Control: comvi-next-client-format.ts without useFormat() (the plural only). Not paired with
// another library; it shows what useFormat() adds to the Next client graph.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { I18nProvider as Boundary } from "../node_modules/@comvi/next/dist/client/I18nProvider.js";
import { I18nClientOptions, useI18n } from "@comvi/next";
declare const __COUNT__: number;

const Cart = () => {
  const { t } = useI18n();
  const line = t("items" as never, { count: __COUNT__ } as never);
  return createElement("p", null, line);
};

console.log(
  renderToString(
    createElement(
      I18nClientOptions,
      { onError: () => {} },
      createElement(
        Boundary as never,
        {
          payload: {
            locale: "en",
            timeZone: "UTC",
            serverNow: 0,
            catalogs: {
              default: { en: { items: "{count, plural, one {# item} other {# items}}" } },
            },
          },
          settings: { fallbackLocale: "en" },
        },
        createElement(Cart),
      ),
    ),
  ),
);
