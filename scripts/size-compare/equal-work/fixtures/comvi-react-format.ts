// @comvi/react: a component that renders the plural with useI18n() and the number and the date
// with useFormat() from @comvi/react/format, server-rendered (react-dom/server external, as on the
// other side). The same output as i18next-react-format.ts.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createI18n, I18nProvider, useI18n } from "@comvi/react";
import { useFormat } from "@comvi/react/format";
const i18n = createI18n({
  locale: "en",
  timeZone: "UTC",
  messages: { en: { items: "{count, plural, one {# item} other {# items}}" } },
});
const Cart = () => {
  const { t } = useI18n();
  const f = useFormat();
  const line = `${t("items" as never, { count: 2 } as never)} · ${f.number(1234.5)} · ${f.date(Date.UTC(2026, 11, 11, 12), { dateStyle: "medium" })}`;
  return createElement("p", null, line);
};
console.log(renderToString(createElement(I18nProvider, { i18n }, createElement(Cart))));
