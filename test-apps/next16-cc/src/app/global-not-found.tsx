import { getI18n } from "@/i18n/server";

// The root 404 under Cache Components (`experimental.globalNotFound` in next.config.ts): every
// URL no route matches, under a locale (`/uk/nope`) and outside one. It renders outside
// `[locale]/layout.tsx`, so it brings its own `<html>`; `getI18n()` without a locale reads the
// middleware's, request data, so it is rendered per request (`instant = false`). An
// `app/not-found.tsx` of this shape fails `next build` under Cache Components.
export const instant = false;

export default async function GlobalNotFound() {
  const { t, locale, dir } = await getI18n();
  return (
    <html lang={locale} dir={dir}>
      <body>
        <h1 data-testid="not-found">{t("notFound")}</h1>
      </body>
    </html>
  );
}
