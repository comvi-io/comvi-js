import { useI18n } from "@comvi/next";
import { getI18n } from "@/i18n/server";

// comvi-e2e (the `next16-cc` stand of the smoke runner): `COMVI_E2E_SC_FAIL=cache` renders a
// "use cache" function that reads the server hooks without its own getI18n(): a build that must
// fail with the Comvi message. Unset, a plain page.
const FAIL = process.env.COMVI_E2E_SC_FAIL;

// A "use cache" function has a scope of its own: the page's getI18n() does not reach it.
async function Cached() {
  "use cache";
  const { t } = useI18n();
  return <p>{t("hi", { name: "Cached" })}</p>;
}

export default async function Page(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  await getI18n.bindServerHooks({ locale });
  return <main>{FAIL === "cache" ? <Cached /> : <p data-testid="sc-cache">{locale}</p>}</main>;
}
