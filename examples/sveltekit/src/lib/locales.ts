export const locales = ["en", "uk", "de", "ar"];
export const fallbackLocale = "en";

// ("uk", "/about") -> "/uk/about"; ("en", "/about") -> "/about". A leading run of "/" and "\"
// is one "/", so a URL path like "/uk//evil.example" never becomes a link to another site.
export const localePath = (locale: string, path: string) => {
  const safe = "/" + path.replace(/^[/\\]+/, "");
  return locale === fallbackLocale ? safe : `/${locale}${safe === "/" ? "" : safe}`;
};
