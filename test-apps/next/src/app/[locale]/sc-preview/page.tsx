import type { Metadata } from "next";
import { useI18n, useLocale } from "@comvi/next";
import { getI18n } from "@/i18n/server";
import { routing } from "@/i18n/routing";

// The hooks beside plain getI18n() calls of other locales (a preview, a
// switcher's labels, generateMetadata): none of them is a binding, so none disturbs the hooks.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await props.params;
  const other = routing.locales.find((l) => l !== locale)!;
  const { t } = await getI18n({ locale: other });
  return { title: String(t("home.intro", { name: "Meta" })) };
}

function Bound() {
  const { t } = useI18n();
  return (
    <h1 data-testid="sc-preview-bound">{`${useLocale()} ${t("home.intro", { name: "Bound" })}`}</h1>
  );
}

async function Switcher() {
  const labels = await Promise.all(
    routing.locales.map(async (locale) =>
      (await getI18n({ locale })).t("home.intro", { name: locale }),
    ),
  );
  return <p data-testid="sc-preview-switcher">{labels.join(" | ")}</p>;
}

async function Preview() {
  const { t } = await getI18n({ locale: "en" });
  return <p data-testid="sc-preview-en">{t("home.intro", { name: "Preview" })}</p>;
}

export default async function PreviewPage(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  await getI18n.bindServerHooks({ locale });
  return (
    <>
      <Preview />
      <Bound />
      <Switcher />
    </>
  );
}
