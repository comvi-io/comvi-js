import { notFound } from "next/navigation";
import { Link } from "@comvi/next/navigation";
import { getI18n } from "@/i18n/server";
import { routing } from "@/i18n/routing";

// A dynamic segment listed in `generateStaticParams`: prerendered; any other id is `notFound()`.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale, id: "1" }));
}

export default async function Page(props: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await props.params;
  if (id !== "1") notFound();
  const { t } = await getI18n({ locale });
  return (
    <main>
      <h1 data-testid="item">{t("item", { id })}</h1>
      <Link data-testid="missing-link" href="/items/missing">
        missing
      </Link>
    </main>
  );
}
