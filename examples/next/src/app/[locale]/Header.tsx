"use client";

import { useI18n } from "@comvi/next";
import { LocaleSwitcher } from "./LocaleSwitcher";

/**
 * The title, one sentence about the page, and the switcher: shared by both pages.
 * A Client Component, still rendered on the server. Not a Server Component: the server
 * `useI18n()` needs AsyncLocalStorage across an await, which StackBlitz does not keep.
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
