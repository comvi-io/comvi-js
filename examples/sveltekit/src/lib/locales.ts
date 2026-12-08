export const locales = ["en", "uk", "de", "ar"];
export const fallbackLocale = "en";

// ("uk", "/about") -> "/uk/about"; ("en", "/about") -> "/about"
export const localePath = (locale: string, path: string) =>
  locale === fallbackLocale ? path : `/${locale}${path === "/" ? "" : path}`;
