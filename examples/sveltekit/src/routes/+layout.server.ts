import { createI18n, handover } from "@comvi/svelte";
import { options } from "../lib/i18n";
import { fallbackLocale } from "../lib/locales";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ params, locals }) => {
  const i18n = createI18n({ ...options, locale: params.locale ?? fallbackLocale });
  locals.i18n = i18n;
  await i18n.ready;
  return handover(i18n);
};
