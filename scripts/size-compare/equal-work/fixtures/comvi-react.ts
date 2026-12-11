// Control: comvi-react-format.ts without useFormat() (the plural only). Not paired with another
// library; it shows what @comvi/react/format adds.
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createI18n, I18nProvider, useI18n } from "@comvi/react";
declare const __COUNT__: number;
const i18n = createI18n({
  locale: "en",
  messages: { en: { items: "{count, plural, one {{count} item} other {{count} items}}" } },
});
const Cart = () => {
  const { t } = useI18n();
  return createElement("p", null, t("items" as never, { count: __COUNT__ } as never));
};
console.log(renderToString(createElement(I18nProvider, { i18n }, createElement(Cart))));
