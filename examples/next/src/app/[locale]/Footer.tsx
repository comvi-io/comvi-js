"use client";

import { useI18n } from "@comvi/next";

const SOURCE = "https://github.com/comvi-io/comvi-js/tree/main/examples/next";

/** A Client Component, as `Header` is. */
export function Footer() {
  const { t } = useI18n();
  return (
    <footer>
      <a href="https://comvi.io/docs/i18n">{t("demo.footer.docs")}</a>
      <a href={SOURCE}>{t("demo.footer.source")}</a>
      <span>
        {t("demo.footer.install")} <code>npm i @comvi/next</code>
      </span>
    </footer>
  );
}
