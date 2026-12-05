import { useI18n } from "@comvi/next";
import { getI18n } from "@/i18n/server";

// Next renders a not-found boundary in a scope of its own: the page's and the layout's
// getI18n() do not reach it, so it calls its own (no `locale`: the middleware's header).
function Body() {
  const { t, locale } = useI18n();
  return <p data-testid="sc-not-found">{`[${locale}] ${t("nav.home")}`}</p>;
}

export default async function MissingNotFound() {
  await getI18n();
  return <Body />;
}
