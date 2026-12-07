"use client";

import { useI18n } from "@comvi/next";
import { Link } from "@comvi/next/navigation";

/**
 * The 404 of every URL under a locale (`/uk/nope`), inside the `[locale]` layout:
 * a Client Component that reads the layout's provider, so the pages stay static.
 */
export default function NotFound() {
  const { t } = useI18n();
  return (
    <main>
      <h1>{t("page.not_found.title")}</h1>
      <p className="intro">{t("page.not_found.body")}</p>
      <p>
        <Link className="cta" href="/">
          {t("demo.start.back")}
        </Link>
      </p>
    </main>
  );
}
