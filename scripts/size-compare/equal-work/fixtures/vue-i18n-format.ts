// vue-i18n with the pipe plural compiled at run time (the runtime compiler kept); the number with
// n() and the date with d() and a named datetime format; server-rendered. The same output as
// comvi-vue-format.ts.
import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createI18n, useI18n } from "vue-i18n";
declare const __COUNT__: number;
const i18n = createI18n({
  legacy: false,
  locale: "en",
  messages: { en: { items: "{n} item | {n} items" } },
  datetimeFormats: { en: { medium: { dateStyle: "medium", timeZone: "UTC" } } } as never,
});
const App = defineComponent(() => {
  const { t, n, d } = useI18n();
  return () =>
    h(
      "p",
      `${t("items", __COUNT__)} · ${n(1234.5)} · ${d(new Date(Date.UTC(2026, 11, 11, 12)), "medium")}`,
    );
});
void renderToString(createSSRApp(App).use(i18n)).then((html) => console.log(html));
