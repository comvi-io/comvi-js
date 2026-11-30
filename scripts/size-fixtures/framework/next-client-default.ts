// Framework size fixture: the Next.js CLIENT graph of the 0.8 recipe — the payload boundary the
// server `<I18nProvider>` renders (a client reference: Next reaches the published file the
// server module imports, so the row lists it in `files`; the instance created from the
// server's payload, `<I18nHandover>` for later payloads, the routing context, the join of a
// nested provider) and a Client Component reading through the `@comvi/next` root: t() with a
// plain {name} and a plural.
import { createElement } from "react";
import { I18nProvider as Boundary } from "@comvi/next/dist/client/I18nProvider.js";
import { useI18n } from "@comvi/next";

const Cart = () => {
  const { t } = useI18n();
  return createElement("p", null, t("hi", { name: "Ann" }), t("items", { count: 2 }));
};

export const app = createElement(
  Boundary,
  {
    payload: { locale: "en", timeZone: "UTC", serverNow: 0, catalogs: {} },
    settings: { fallbackLocale: "en" },
    routing: { locales: ["en", "de"], defaultLocale: "en" },
  },
  createElement(Cart),
);
