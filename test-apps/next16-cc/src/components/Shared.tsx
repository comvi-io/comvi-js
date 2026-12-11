// No "use client": a Server Component where a Server Component imports it, a Client Component
// where a "use client" module does. Both render the same HTML.
import { T, useI18n } from "@comvi/next";

export function Shared({ id }: { id: string }) {
  const { t, locale, isReady } = useI18n();
  return (
    <p data-testid={id}>
      {t("hi", { name: "Shared" })} [{locale} ready={String(isReady)}]{" "}
      <T i18nKey="terms" link={(c) => <a href="/terms">{c}</a>} />
    </p>
  );
}
