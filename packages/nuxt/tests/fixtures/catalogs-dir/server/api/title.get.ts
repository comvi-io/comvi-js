// A Nitro route: `useTranslation(event)` loads through the same generated loader.
export default defineEventHandler(async (event) => {
  const { t } = await useTranslation(event, { locale: "uk" });
  return { title: t("home.title") };
});
