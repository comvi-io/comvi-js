import { createApp } from "vue";
import { createI18n } from "@comvi/vue";
import en from "./locales/en.json";
import App from "./App.vue";
const i18n = createI18n({ locale: "en", timeZone: "UTC", messages: { en } });
createApp(App).use(i18n).mount("#app");
