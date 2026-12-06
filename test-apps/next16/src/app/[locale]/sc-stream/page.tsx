import { Suspense } from "react";
import { useI18n, useLocale } from "@comvi/next";
import { getI18n } from "@/i18n/server";

// Dynamic and streamed: a part that renders after `ms` (the query) reads the server hooks of its
// own request while other requests in other locales render beside it.
export const dynamic = "force-dynamic";

async function Late({ ms }: { ms: number }) {
  await new Promise((resolve) => setTimeout(resolve, ms));
  const { t } = useI18n();
  return <p data-testid="sc-stream">{`[${useLocale()}] ${t("nav.home")}`}</p>;
}

export default async function StreamPage(props: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ ms?: string }>;
}) {
  const { locale } = await props.params;
  await getI18n.bindServerHooks({ locale });
  const ms = Number((await props.searchParams).ms) || 0;
  return (
    <Suspense fallback={<p>…</p>}>
      <Late ms={ms} />
    </Suspense>
  );
}
