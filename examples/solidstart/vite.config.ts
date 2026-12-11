import { defineConfig } from "vite";
import { nitro } from "nitro/vite";
import { solidStart } from "@solidjs/start/config";
import { comviTypes } from "@comvi/vite-plugin";

export default defineConfig({
  plugins: [
    comviTypes({ from: "./src/locales", sourceLocale: "en" }),
    solidStart({ middleware: "./src/middleware.ts" }),
    nitro(),
  ],
});
