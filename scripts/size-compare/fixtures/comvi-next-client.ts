// The Next.js CLIENT graph of the 0.8 recipe, the size gate's fw-next-client-default with the
// ICU plural only: the app imports everything from `@comvi/next`; the server `<I18nProvider>`
// renders the client boundary as a client reference, which Next reaches by file, so the row
// names that file by path (no `exports` subpath reaches it). Above it the app's
// `<I18nClientOptions>`, and a Client Component calling t() through `useI18n()`. The boundary
// gets the catalog the server would hand over, and the tree is rendered (react-dom/server is
// external, as in next-intl-client.ts), so both rows print "2 items" from the same ICU message.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { I18nProvider as Boundary } from "../node_modules/@comvi/next/dist/client/I18nProvider.js";
import { I18nClientOptions, useI18n } from "@comvi/next";

const Cart = () => {
  const { t } = useI18n();
  return createElement("p", null, t("items" as never, { count: 2 } as never));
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
