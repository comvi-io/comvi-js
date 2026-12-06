"use client";

import { useI18n } from "@comvi/next";
import { useLocalizedRouter, usePathname } from "@comvi/next/navigation";
import { locales } from "@/i18n/routing";

export function LocaleSwitcher() {
  const { t, locale, isFetching } = useI18n();

  // The locale lives in the URL, so switching navigates: `usePathname()` is the
  // path without its locale prefix, and `push(path, { locale })` adds the new one.
  // The query (`?name=…`) comes along, read at click time.
  const pathname = usePathname();
  const router = useLocalizedRouter();

  return (
    <div className="switcher-row">
      <span className="label">{t("app.language")}</span>
      <div className="switcher" role="group" aria-label={t("app.language")}>
        {locales.map((code) => (
          <button
            key={code}
            data-testid={`locale-${code}`}
            aria-pressed={locale === code}
            onClick={() => router.push(pathname + location.search, { locale: code })}
          >
            {code}
          </button>
        ))}
      </div>
      {/* Last in the row, so its text appears and goes without moving anything. */}
      {isFetching && <span className="loading">{t("app.loading")}</span>}
    </div>
  );
}
