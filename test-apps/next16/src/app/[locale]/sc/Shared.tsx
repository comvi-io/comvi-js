// No "use client": a Server Component where a Server Component imports it, a Client Component
// where a "use client" module does. Both render the same HTML.
import { T, useI18n } from "@comvi/next";

export function Shared({ id }: { id: string }) {
  const { t, locale, isReady } = useI18n();
  return (
    <p data-testid={id}>
      {t("home.intro", { name: "Shared" })} [{locale} ready={String(isReady)}]{" "}
      <T i18nKey="rich_text.link_text" link={(c) => <a href="https://comvi.io/docs">{c}</a>} />
    </p>
  );
}
