// @comvi/vue, no number or date formatting: a component that renders the plural with useI18n(),
// server-rendered (vue and vue/server-renderer external). Next to petite-vue-i18n, which has no
// number or date formatting either. The same output: <p>2 items</p>.
import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createI18n, useI18n } from "@comvi/vue";
const i18n = createI18n({
  locale: "en",
  messages: { en: { items: "{count, plural, one {# item} other {# items}}" } },
});
const App = defineComponent(() => {
  const { t } = useI18n();
  return () => h("p", t("items" as never, { count: 2 } as never));
});
void renderToString(createSSRApp(App).use(i18n)).then((html) => console.log(html));
