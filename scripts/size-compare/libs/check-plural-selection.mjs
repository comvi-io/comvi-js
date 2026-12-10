// Negative control: the plural rows SELECT the form by count (0, 1, 2, 5) rather than print a
// fixed string. The same messages as the fixtures, unbundled, NODE_ENV=production.
import { createI18n as comvi } from "@comvi/core";
import { createI18n as comviReact } from "@comvi/react";
import i18next from "i18next";
import ICU from "i18next-icu";
const counts = [0, 1, 2, 5];
const icu = "{count, plural, one {# item} other {# items}}";
const c = comvi({ locale: "en", messages: { en: { items: icu } } });
console.log(
  "@comvi/core ICU          ",
  counts.map((n) => c.t("items", { count: n })),
);
const r = comviReact({ locale: "en", messages: { en: { items: icu } } });
console.log(
  "@comvi/react ICU         ",
  counts.map((n) => r.t("items", { count: n })),
);
const a = i18next.createInstance();
await a.init({
  lng: "en",
  resources: {
    en: { translation: { items_one: "{{count}} item", items_other: "{{count}} items" } },
  },
});
console.log(
  "i18next suffix keys      ",
  counts.map((n) => a.t("items", { count: n })),
);
const b = i18next.createInstance();
await b.use(ICU).init({ lng: "en", resources: { en: { translation: { items: icu } } } });
console.log(
  "i18next + i18next-icu    ",
  counts.map((n) => b.t("items", { count: n })),
);
