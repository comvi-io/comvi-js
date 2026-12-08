import adapter from "@sveltejs/adapter-node";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";
import { comviTypes } from "@comvi/vite-plugin";

export default defineConfig({
  plugins: [
    comviTypes({ from: "./src/locales", sourceLocale: "en" }),
    sveltekit({ adapter: adapter() }),
  ],
});
