import { getI18n } from "@/i18n/server";

// Next renders a not-found boundary in a scope of its own, with no params: it reads with the t of
// its own getI18n() (no `locale`: the middleware's), not with the server hooks, which need a
// binding with the route's locale.
export default async function MissingNotFound() {
  const { t, locale } = await getI18n();
  return <p data-testid="sc-not-found">{`[${locale}] ${t("nav.home")}`}</p>;
}
