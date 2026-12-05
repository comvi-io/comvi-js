/**
 * `applyHandover(i18n, catalogs)` takes the `catalogs` of the payload `handover()` returns: the
 * type the first payload gives `createI18n()`.
 */
import { applyHandover, createI18n, handover, type Handover } from "../../src";

const i18n = createI18n({ locale: "en" });
const payload: Handover = handover(i18n);
const none: void = applyHandover(i18n, payload.catalogs);
applyHandover(i18n, { default: { en: { a: "A" }, de: null } });
applyHandover(i18n, {});
// @ts-expect-error the whole payload: the catalogs are its `catalogs`
applyHandover(i18n, payload);
// @ts-expect-error a slot is a catalog or `null`
applyHandover(i18n, { default: { en: 1 } });
// @ts-expect-error a slot under a namespace and a locale
applyHandover(i18n, { default: { a: "A" } });
// @ts-expect-error the instance first, then the catalogs
applyHandover(payload.catalogs, i18n);

export { none };
