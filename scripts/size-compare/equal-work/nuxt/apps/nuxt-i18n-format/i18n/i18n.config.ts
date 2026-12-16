export default defineI18nConfig(() => ({
  legacy: false,
  // A named datetime format, the way the vue-i18n docs format a date with d().
  datetimeFormats: { en: { medium: { dateStyle: "medium", timeZone: "UTC" } } },
}));
