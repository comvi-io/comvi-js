// The Next.js CLIENT graph of the 0.8 recipe, the size gate's fw-next-client-default with the
// ICU plural only: the app imports everything from `@comvi/next`; the server `<I18nProvider>`
// renders the client boundary as a client reference, which Next reaches by file, so the row
// names that file by path (no `exports` subpath reaches it). Above it the app's
// `<I18nClientOptions>`, and a Client Component calling t() through `useI18n()`.
import { createElement } from "react";
import { I18nProvider as Boundary } from "../node_modules/@comvi/next/dist/client/I18nProvider.js";
import { I18nClientOptions, useI18n } from "@comvi/next";

const Cart = () => {
  const { t } = useI18n();
  return createElement("p", null, t("items" as never, { count: 2 } as never));
};

console.log(
  createElement(
    I18nClientOptions,
    { onError: () => {} },
    createElement(
      Boundary as never,
      {
        payload: { locale: "en", timeZone: "UTC", serverNow: 0, catalogs: {} },
        settings: { fallbackLocale: "en" },
        routing: { locales: ["en", "de"], defaultLocale: "en" },
      },
      createElement(Cart),
    ),
  ),
);
