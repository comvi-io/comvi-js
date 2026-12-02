import { createGetI18n } from "@comvi/next";
import { routing } from "./routing";

export const getI18n = createGetI18n({
  ...routing,
  fallbackLocale: "en",
  timeZone: "UTC",
  loader: async (locale) => (await import(`../locales/${locale}.json`)).default,
});
