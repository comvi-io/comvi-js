// The Next.js CLIENT graph of 0.8 from the `@comvi/next` ROOT (default build): an instance
// created from a server payload (`handover()` of the request's instance, the fallback locale the
// server provider hands over) and a Client Component that reads with `useI18n()`. Rendered to a
// string; the runner asserts that next's server half, the root's server build and the core
// subpaths the app does not name stay out of the graph. No top-level await: the webpack leg
// emits commonjs2.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createI18n, I18nProvider, useI18n } from "@comvi/next";

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    console.error(
      `FAIL ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
    process.exit(1);
  }
}

const payload = {
  locale: "uk",
  timeZone: "UTC",
  serverNow: 0,
  catalogs: {
    default: { uk: { items: "{count, plural, one {# товар} few {# товари} other {# товарів}}" } },
    admin: { uk: null, en: { title: "Admin" } },
  },
};

function App() {
  const { t } = useI18n();
  const admin = useI18n("admin");
  return createElement("p", null, t("items", { count: 2 }), " ", admin.t("title"));
}

const i18n = createI18n({ fallbackLocale: "en", ...payload });
assertEqual(
  renderToStaticMarkup(createElement(I18nProvider, { i18n }, createElement(App))),
  "<p>2 товари Admin</p>",
  "the payload renders, a failed slot through its fallback",
);

console.log("BUNDLER_MATRIX_OK next-client-default");
// Ends a node run (see react-default.mjs); the browser has no process.
globalThis.process?.exit(0);
