import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import VueI18nPlugin from "@intlify/unplugin-vue-i18n/vite";
export default defineConfig({
  plugins: [
    vue(),
    VueI18nPlugin({
      module: "petite-vue-i18n",
      dropMessageCompiler: true,
      include: [fileURLToPath(new URL("./src/locales/**", import.meta.url))],
    }),
  ],
});
