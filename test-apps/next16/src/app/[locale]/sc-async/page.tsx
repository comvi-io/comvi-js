import { useI18n } from "@comvi/next";
import { getI18n } from "@/i18n/server";

// Dynamic: an async component that reads a namespace no getI18n() call of the request loaded,
// before its first await, gets the Comvi message (the page loads only `default`).
export const dynamic = "force-dynamic";

async function AsyncAccount() {
  const { t } = useI18n("account");
  await Promise.resolve();
  return <p>{t("title")}</p>;
}

export default async function AsyncNsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await getI18n.bindServerHooks({ locale });
  return <AsyncAccount />;
}
