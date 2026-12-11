import { createApp } from "vue";
import { createI18n } from "vue-i18n";
import en from "./locales/en.json";
import App from "./App.vue";
const i18n = createI18n({
  legacy: false,
  locale: "en",
  messages: { en },
  datetimeFormats: { en: { medium: { dateStyle: "medium", timeZone: "UTC" } } },
});
createApp(App).use(i18n).mount("#app");
