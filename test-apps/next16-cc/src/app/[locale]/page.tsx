import { getI18n } from "@/i18n/server";
import { Greeting } from "./Greeting";

export default async function Page(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  const { t } = await getI18n({ locale });
  return (
    <main>
      <h1 data-testid="server">{t("hi", { name: "Server" })}</h1>
      <Greeting />
    </main>
  );
}
