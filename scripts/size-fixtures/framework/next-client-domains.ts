// Framework size fixture: `next-client-default.ts` with locale routing (the routed boundary of
// `@comvi/next/navigation`, given the generated routing), domains on (lot D1, 5.4) and a `<Link>`:
// the browser gets the request's destinations as DATA from the server provider (`dest`), so it
// ships no domains code; the row measures the provider with that table and the link that reads
// it (an absolute URL to another domain is a plain `<a>`).
import { createElement } from "react";
import { RoutedProvider as Boundary } from "@comvi/next/dist/routing/Boundary.js";
import { I18nClientOptions, useI18n } from "@comvi/next";
import { Link } from "@comvi/next/navigation";

const Cart = () => {
  const { t } = useI18n();
  return createElement(
    "p",
    null,
    t("hi", { name: "Ann" }),
    t("items", { count: 2 }),
    createElement(Link, { href: "/about", locale: "de" }, "de"),
  );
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
      dest: {
        t: {
          en: [{ d: "en" }, { d: "en" }, { d: "en", o: "https://example.com" }],
          de: [
            { d: "de", o: "https://example.de" },
            { d: "de", o: "https://example.de" },
            { d: "de", o: "https://example.de" },
          ],
        },
      },
    },
    createElement(Cart),
  ),
);
