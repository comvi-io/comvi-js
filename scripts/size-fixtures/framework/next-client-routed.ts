// Framework size fixture: `next-client-default.ts` with locale routing and nothing else: the
// routed boundary of `@comvi/next/navigation` (`routing/Boundary`, given the routing that
// `withComvi()` generates into the app) with no `pathnames` map, no domains and no `<Link>`. The
// row measures what every routed app ships, the provider's canonical replace of a landed
// prefixed URL included.
import { createElement } from "react";
import { RoutedProvider as Boundary } from "@comvi/next/dist/routing/Boundary.js";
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
      routing: { locales: ["en", "de"], defaultLocale: "en" },
    },
    createElement(Cart),
  ),
);
