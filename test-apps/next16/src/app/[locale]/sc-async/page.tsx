import { useI18n } from "@comvi/next";
import { getI18n } from "@/i18n/server";

// Dynamic: an async component asking for a namespace nobody loaded gets the Comvi message
// (React's own error text is what detects the async component).
export const dynamic = "force-dynamic";

async function AsyncAccount() {
  await Promise.resolve();
  const { t } = useI18n("account");
  return <p>{t("title")}</p>;
}

export default async function AsyncNsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await getI18n({ locale });
  return <AsyncAccount />;
}
