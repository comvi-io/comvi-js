// vue-i18n with n() and d() through @intlify/unplugin-vue-i18n, its other options at their defaults.
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import VueI18nPlugin from "@intlify/unplugin-vue-i18n/vite";
export default defineConfig({
  plugins: [
    vue(),
    // Messages compiled at run time, as Comvi compiles them: no `include`, so the plugin leaves the
    // locale JSON as plain strings, and `runtimeOnly: false`, so the full build is used rather than
    // the `.runtime` one the plugin aliases by default; `dropMessageCompiler` stays false.
    VueI18nPlugin({ runtimeOnly: false }),
  ],
});
