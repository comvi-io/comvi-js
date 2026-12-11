import { fallbackLocale } from "./locales";

export const options = {
  // A message the locale's catalog does not have shows in English.
  fallbackLocale,
  // The server and the browser format dates in one time zone.
  timeZone: "UTC",
  loader: async (locale: string, ns: string) =>
    (ns === "default"
      ? await import(`../locales/${locale}.json`)
      : await import(`../locales/${ns}/${locale}.json`)
    ).default,
};
