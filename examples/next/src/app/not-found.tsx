import { getI18n } from "@/i18n/server";

/**
 * The 404 outside every locale (a path the middleware does not see, such as
 * `/missing.png`). It renders outside the `[locale]` layout, so it brings its own
 * `<html>`, and reads with a plain `getI18n()`: the middleware's locale, else the default.
 */
export default async function RootNotFound() {
  const { t, locale, dir } = await getI18n();
  return (
    <html lang={locale} dir={dir}>
      <head>
        <title>{t("page.not_found.title")}</title>
      </head>
      <body>
        <main>
          <h1>{t("page.not_found.title")}</h1>
          <p>{t("page.not_found.body")}</p>
        </main>
      </body>
    </html>
  );
}
