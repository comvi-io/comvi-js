import { useI18n } from "@comvi/next";
import { getI18n } from "@/i18n/server";

// comvi-e2e (the `next16-cc` stand of the smoke runner): `COMVI_E2E_SC_FAIL` renders one of the
// server hooks' failures, each a build that must fail with the Comvi message; unset, a plain page.
const FAIL = process.env.COMVI_E2E_SC_FAIL;

// No getI18n() in this page: nothing names the locale.
function NoCall() {
  const { t } = useI18n();
  return <p>{t("hi", { name: "No call" })}</p>;
}

// A "use cache" function has a scope of its own: the page's getI18n() does not reach it.
async function Cached() {
  "use cache";
  const { t } = useI18n();
  return <p>{t("hi", { name: "Cached" })}</p>;
}

// An async component asking for a namespace nobody loaded.
async function AsyncNs() {
  await Promise.resolve();
  const { t } = useI18n("account");
  return <p>{t("title")}</p>;
}

async function Failure({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await getI18n({ locale });
  return FAIL === "cache" ? (
    <Cached />
  ) : FAIL === "async" ? (
    <AsyncNs />
  ) : (
    <p data-testid="sc-failures">{locale}</p>
  );
}

export default function Page(props: { params: Promise<{ locale: string }> }) {
  return <main>{FAIL === "none" ? <NoCall /> : <Failure params={props.params} />}</main>;
}
