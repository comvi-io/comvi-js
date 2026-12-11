// @comvi/vue, no number or date formatting: a component that renders the plural with useI18n(),
// server-rendered (vue and vue/server-renderer external). Next to petite-vue-i18n, which has no
// number or date formatting either. The same output, the count printed as is.
import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createI18n, useI18n } from "@comvi/vue";
declare const __COUNT__: number;
const i18n = createI18n({
  locale: "en",
  messages: { en: { items: "{count, plural, one {{count} item} other {{count} items}}" } },
});
const App = defineComponent(() => {
  const { t } = useI18n();
  return () => h("p", t("items" as never, { count: __COUNT__ } as never));
});
void renderToString(createSSRApp(App).use(i18n)).then((html) => console.log(html));
