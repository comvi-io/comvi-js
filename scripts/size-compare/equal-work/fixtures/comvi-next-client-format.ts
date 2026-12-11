// The Next.js client graph of @comvi/next 0.8 (the size gate's fw-next-client-default): the server
// <I18nProvider> renders the client boundary as a client reference, which Next reaches by file, so
// the row names that file by path. Above it <I18nClientOptions>, and a Client Component that
// renders the plural with useI18n() and the number and the date with useFormat(), both from
// `@comvi/next`. The boundary gets the catalog the server would hand over; react-dom/server is
// external, as in next-intl-client-format.ts. The same output on both sides.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { I18nProvider as Boundary } from "../node_modules/@comvi/next/dist/client/I18nProvider.js";
import { I18nClientOptions, useFormat, useI18n } from "@comvi/next";

const Cart = () => {
  const { t } = useI18n();
  const f = useFormat();
  const line = `${t("items" as never, { count: 2 } as never)} · ${f.number(1234.5)} · ${f.date(Date.UTC(2026, 11, 11, 12), { dateStyle: "medium" })}`;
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
