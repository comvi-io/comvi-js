// @comvi/vue with number and date formatting: the plural with useI18n(), the number and the date
// with useFormat() from @comvi/vue/format, server-rendered. Next to vue-i18n, whose n() and d()
// are always in its bundle. The same output as vue-i18n-*-format.ts.
import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createI18n, useI18n } from "@comvi/vue";
import { useFormat } from "@comvi/vue/format";
declare const __COUNT__: number;
const i18n = createI18n({
  locale: "en",
  timeZone: "UTC",
  messages: { en: { items: "{count, plural, one {{count} item} other {{count} items}}" } },
});
const App = defineComponent(() => {
  const { t } = useI18n();
  const f = useFormat();
  return () =>
    h(
      "p",
      `${t("items" as never, { count: __COUNT__ } as never)} · ${f.number(1234.5)} · ${f.date(Date.UTC(2026, 11, 11, 12), { dateStyle: "medium" })}`,
    );
});
void renderToString(createSSRApp(App).use(i18n)).then((html) => console.log(html));
