import { useI18n } from "@comvi/next";
import { Link } from "@comvi/next/navigation";

// Dynamic, and no getI18n() here: a full load reads the layout's call only because the layout
// finishes first; a client navigation renders this page alone and gets the Comvi error.
export const dynamic = "force-dynamic";

async function Late() {
  await new Promise((resolve) => setTimeout(resolve, 200));
  const { t } = useI18n();
  return <p data-testid="sc-late">{t("home.intro", { name: "Late" })}</p>;
}

export default function LatePage() {
  return (
    <>
      <Late />
      <Link href="/sc" data-testid="to-sc">
        sc
      </Link>
    </>
  );
}
