// Framework size fixture: the Next.js SERVER graph with the server `useI18n()`, `useLocale()` and
// `<T>` — `createGetI18n` from the `@comvi/next` root's `react-server` build with a loader, and the
// three reads a Server Component makes under the page's `getI18n.bindServerHooks({ locale })`. Over
// `fw-next-server-default-loader`, the cost of the server hooks (server-only, never in a browser
// bundle).
import { createGetI18n, T, useI18n, useLocale } from "@comvi/next";

const getI18n = createGetI18n({
  locales: ["en", "de"],
  defaultLocale: "en",
  timeZone: "UTC",
  loader: async () => ({ greeting: "Hello, {name}!" }),
});

export const page = getI18n
  .bindServerHooks({ locale: "en" })
  .then(() => [
    useI18n().t("greeting", { name: "world" }),
    useLocale(),
    T({ i18nKey: "greeting", name: "world" }),
  ]);
