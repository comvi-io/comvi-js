import type { I18nError } from "@comvi/nuxt/i18n";

export function report(error: I18nError): void {
  console.warn("report-not-a-catalog", error.code, error.locale, error.ns);
}
