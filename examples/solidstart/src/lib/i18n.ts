import { createI18n, persist, type I18n } from "@comvi/solid";
import { getRequestEvent, isServer } from "solid-js/web";

export const locales = ["en", "uk", "de", "ar"];
export const fallbackLocale = "en";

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

declare global {
  interface Window {
    __I18N__?: object;
  }
}

let browser: I18n | undefined;

// On the server, this request's instance, kept on the request event. In the browser, one
// instance for the whole visit, started from what the server rendered.
export function i18nFor(locale: string): I18n {
  if (isServer) return (getRequestEvent()!.locals.i18n ||= createI18n({ ...options, locale }));
  return (browser ||= createI18n({ ...options, locale, ...window.__I18N__, plugins: [persist()] }));
}

// ("uk", "/about") -> "/uk/about"; ("en", "/about") -> "/about". A leading run of "/" and "\"
// is one "/", so a URL path like "/uk//evil.example" never becomes a link to another site.
export const localePath = (locale: string, path: string) => {
  const safe = "/" + path.replace(/^[/\\]+/, "");
  return locale === fallbackLocale ? safe : `/${locale}${safe === "/" ? "" : safe}`;
};
