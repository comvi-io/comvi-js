import { createApp } from "vue";
import { createI18n } from "petite-vue-i18n";
import en from "./locales/en.json";
import App from "./App.vue";
const i18n = createI18n({ locale: "en", messages: { en } });
createApp(App).use(i18n).mount("#app");
