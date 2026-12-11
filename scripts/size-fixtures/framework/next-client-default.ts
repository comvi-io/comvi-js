// Framework size fixture: the Next.js CLIENT graph of the 0.8 recipe without locale routing — the
// payload boundary the root's server `<I18nProvider>` renders (a client reference: Next reaches
// the published file the server module imports, so the row lists it in `files`; the instance
// created from the server's payload, `<I18nHandover>` for later payloads, the join of a nested
// provider; no routing context, which is `@comvi/next/navigation`'s routed boundary) and a Client Component reading through the `@comvi/next` root: t() with a
// plain {name} and a plural. Above it, the app's `<I18nClientOptions>` (every app has one, in
// its root layout, README), from a `"use client"` module on the root. The boundary's file is
// the one the BUILT production server root renders: the size gate checks that a row's `files` entry
// is a "use client" module that root's server graph imports (a client reference).
import { createElement } from "react";
import { I18nProvider as Boundary } from "@comvi/next/dist/client/I18nProvider.js";
import { I18nClientOptions, useI18n } from "@comvi/next";

const Cart = () => {
  const { t } = useI18n();
  return createElement("p", null, t("hi", { name: "Ann" }), t("items", { count: 2 }));
};

export const app = createElement(
  I18nClientOptions,
  { onError: () => {} },
  createElement(
    Boundary,
    {
      payload: { locale: "en", timeZone: "UTC", serverNow: 0, catalogs: {} },
      settings: { fallbackLocale: "en" },
    },
    createElement(Cart),
  ),
);
