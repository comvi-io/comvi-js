"use client";
import { useI18n } from "@comvi/next";

// `notFound()` inside `[locale]`: a Client Component, in the layout's locale. As a Server
// Component its `getI18n()` (no params here) would read the request and turn every page of the
// segment from static to partial (the smoke runner checks they stay static).
export default function NotFound() {
  const { t } = useI18n();
  return <h1 data-testid="locale-not-found">{t("notFound")}</h1>;
}
