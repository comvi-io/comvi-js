import { useI18n } from "@comvi/next";
import { LocaleSwitcher } from "./LocaleSwitcher";

/**
 * The title, one sentence about the page, and the switcher: shared by both pages.
 * A Server Component that reads with `useI18n()`, in the locale its page bound.
 */
export function Header() {
  const { t } = useI18n();
  return (
    <header>
      <h1>{t("app.title")}</h1>
      <p className="intro">{t("demo.intro")}</p>
      <LocaleSwitcher />
      <p className="note">{t("demo.rtl.body")}</p>
    </header>
  );
}
