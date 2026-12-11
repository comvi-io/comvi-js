import { useI18n } from "@comvi/next";
import { Link } from "@comvi/next/navigation";
import { getI18n } from "@/i18n/server";

// The wrong-locale sequence. Dynamic, no binding here; a preview calls getI18n({ locale: "en" })
// (no binding) before a late reader. The hooks never read the preview's call: a full load renders
// the layout's binding, a client navigation (the page alone) throws.
export const dynamic = "force-dynamic";

async function Preview() {
  const { t } = await getI18n({ locale: "en" });
  return <p data-testid="sc-wrong-preview">{t("home.intro", { name: "Preview" })}</p>;
}

async function Late() {
  await new Promise((resolve) => setTimeout(resolve, 200));
  const { t } = useI18n();
  return <p data-testid="sc-wrong">{t("home.intro", { name: "Wrong" })}</p>;
}

export default function WrongPage() {
  return (
    <>
      <Preview />
      <Late />
      <Link href="/sc" data-testid="to-sc">
        sc
      </Link>
    </>
  );
}
