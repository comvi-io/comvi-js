// @comvi/react: a component that renders the line with useI18n() and formats the number and the
// date with useFormat() from @comvi/react/format, server-rendered (react-dom/server external, as on
// the other side). Next to i18next's native suffix-key plural: the count is
// {count}, printed as is, the way i18next prints {{count}}.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createI18n, I18nProvider, useI18n } from "@comvi/react";
import { useFormat } from "@comvi/react/format";
declare const __COUNT__: number;
const i18n = createI18n({
  locale: "en",
  timeZone: "UTC",
  messages: {
    en: { line: "{count, plural, one {{count} item} other {{count} items}} · {price} · {when}" },
  },
});
const Cart = () => {
  const { t } = useI18n();
  const f = useFormat();
  const line = t(
    "line" as never,
    {
      count: __COUNT__,
      price: f.number(1234.5),
      when: f.date(Date.UTC(2026, 11, 11, 12), { dateStyle: "medium" }),
    } as never,
  );
  return createElement("p", null, line);
};
console.log(renderToString(createElement(I18nProvider, { i18n }, createElement(Cart))));
