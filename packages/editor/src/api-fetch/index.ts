/**
 * The Comvi API request path the editor reads translations through: a copy of 0.7's
 * `@comvi/plugin-fetch-loader/api` (`fetchApiTranslations`, `clearProjectInfoCache`), moved
 * here when that package left the monorepo. The protocol-2 editor replaces
 * it with the editor's own loading.
 */
export { clearProjectInfoCache, fetchApiTranslations, fetchProjectInfo } from "./cache";
export type { ExportApiResponse, TranslationStore } from "./types";
