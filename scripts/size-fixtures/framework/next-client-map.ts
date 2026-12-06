// Framework size fixture: `next-client-default.ts` with locale routing and a `pathnames` map and
// no `<Link>`: the routed boundary of `@comvi/next/navigation` (`routing/Boundary`, given here the
// routing that `withComvi()` generates into the app) under the routing provider, and the routed
// server `<I18nProvider>` also renders the cookie rule's client reference
// (`client/MapCookieRule`: the core's `recordsLocale` and the pathnames matcher). The row
// measures what a map costs an app that renders no link helper; an app with a `<Link>` already
// ships the matcher (fw-next-client-domains).
import { createElement, Fragment } from "react";
import { RoutedProvider as Boundary } from "@comvi/next/dist/routing/Boundary.js";
import { MapCookieRule } from "@comvi/next/dist/client/MapCookieRule.js";
import { I18nClientOptions, useI18n } from "@comvi/next";

const Cart = () => {
  const { t } = useI18n();
  return createElement("p", null, t("hi", { name: "Ann" }), t("items", { count: 2 }));
};

export const app = createElement(
  I18nClientOptions,
  { onError: () => {} },
  createElement(
    Fragment,
    null,
    createElement(MapCookieRule),
    createElement(
      Boundary,
      {
        payload: { locale: "en", timeZone: "UTC", serverNow: 0, catalogs: {} },
        settings: { fallbackLocale: "en" },
        routing: {
          locales: ["en", "de"],
          defaultLocale: "en",
          pathnames: { "/about": { de: "/ueber-uns" } },
        },
      },
      createElement(Cart),
    ),
  ),
);
