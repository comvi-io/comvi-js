"use client";
import { useFormat, useI18n } from "@comvi/next";

export function Greeting() {
  const { t } = useI18n();
  const { relative } = useFormat();
  return (
    <p data-testid="client">
      {t("hi", { name: "Client" })} {relative(Date.UTC(2026, 0, 1))}
    </p>
  );
}
