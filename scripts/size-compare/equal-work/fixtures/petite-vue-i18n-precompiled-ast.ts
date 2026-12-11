// petite-vue-i18n, vue-i18n's official translation-only distribution (no n() or d(), no
// components): the pipe plural precompiled to the message AST, runtime compiler dropped,
// server-rendered. The same output as comvi-vue.ts.
import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { createI18n, useI18n } from "petite-vue-i18n";
import { items } from "./_vue-ast";
declare const __COUNT__: number;
const i18n = createI18n({ locale: "en", messages: { en: { items } } as never });
const App = defineComponent(() => {
  const { t } = useI18n();
  return () => h("p", t("items", __COUNT__));
});
void renderToString(createSSRApp(App).use(i18n)).then((html) => console.log(html));
