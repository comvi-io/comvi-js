import { use } from "react";
import { T, useI18n } from "@comvi/next";
import { getI18n } from "@/i18n/server";

function Title() {
  const { t } = useI18n();
  return <h1 data-testid="sync-page">{t("hi", { name: "Sync page" })}</h1>;
}

// A page that is not async names its locale with use(getI18n(...)).
export default function Page(props: { params: Promise<{ locale: string }> }) {
  use(getI18n.bindServerHooks({ locale: use(props.params).locale }));
  return (
    <main>
      <Title />
      <T i18nKey="cart" count={0} />
    </main>
  );
}
