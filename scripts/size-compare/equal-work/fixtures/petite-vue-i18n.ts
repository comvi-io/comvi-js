// petite-vue-i18n with the two-form pipe plural compiled at run time (the runtime compiler kept),
// server-rendered. The same output as comvi-vue.ts.
import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createI18n, useI18n } from "petite-vue-i18n";
declare const __COUNT__: number;
const i18n = createI18n({
  locale: "en",
  messages: { en: { items: "{n} item | {n} items" } },
});
const App = defineComponent(() => {
  const { t } = useI18n();
  return () => h("p", t("items", __COUNT__));
});
void renderToString(createSSRApp(App).use(i18n)).then((html) => console.log(html));
