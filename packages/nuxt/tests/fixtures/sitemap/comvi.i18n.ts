import { defineI18nOptions } from "@comvi/nuxt/i18n";
import de from "./locales/de.json";
import en from "./locales/en.json";
import fr from "./locales/fr.json";

const catalogs = { en, de, fr };

export default defineI18nOptions(() => ({
  loader: async (locale) => catalogs[locale as keyof typeof catalogs],
}));
