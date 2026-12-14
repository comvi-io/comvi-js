// vue-i18n as in vue-i18n-format/, with fullInstall: false and the production-devtools flag the runtime reads set false.
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import VueI18nPlugin from "@intlify/unplugin-vue-i18n/vite";
export default defineConfig({
  plugins: [
    vue(),
    // Messages compiled at run time, as Comvi compiles them: no `include`, so the plugin leaves the
    // locale JSON as plain strings, and `runtimeOnly: false`, so the full build is used rather than
    // the `.runtime` one the plugin aliases by default; `dropMessageCompiler` stays false.
    VueI18nPlugin({ fullInstall: false, runtimeOnly: false }),
  ],
  // The plugin defines __VUE_I18N_PROD_DEVTOOLS__, but vue-i18n 11 reads __INTLIFY_PROD_DEVTOOLS__.
  define: { __INTLIFY_PROD_DEVTOOLS__: "false" },
});
