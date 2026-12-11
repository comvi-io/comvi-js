import { Title } from "@solidjs/meta";
import { HttpStatusCode } from "@solidjs/start";
import { useI18n } from "@comvi/solid";

export default function NotFound() {
  const { t } = useI18n();
  return (
    <>
      <Title>{t("page.not_found.title")}</Title>
      <HttpStatusCode code={404} />
      <h2>{t("page.not_found.title")}</h2>
    </>
  );
}
