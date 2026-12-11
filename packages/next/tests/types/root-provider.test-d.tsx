// The root's ONE `I18nProvider` declaration covers both builds (lot 0a): the server provider
// takes the request's instance (`getI18n()`'s `i18n`); with any other instance it is
// `@comvi/react`'s `{ i18n }` provider. Neither takes `routing`: the routed provider is
// `@comvi/next/navigation`'s, a Server Component's only. No `client` prop on either; the server provider
// takes no `loading` / `suspense` (lot 0d), the client one keeps both.
import {
  createI18n,
  defineRouting,
  I18nClientOptions,
  I18nProvider,
  type GetI18n,
} from "@comvi/next";
import { I18nProvider as RoutedI18nProvider } from "@comvi/next/navigation";

declare const getI18n: GetI18n;
const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });

export async function ServerLayout() {
  const { i18n } = await getI18n({ locale: "en" });
  return (
    <I18nClientOptions onError={() => {}} plugins={[]}>
      <RoutedI18nProvider i18n={i18n} routing={routing}>
        x
      </RoutedI18nProvider>
      <I18nProvider i18n={i18n}>x</I18nProvider>
      {/* @ts-expect-error the root's provider takes no routing: @comvi/next/navigation's does */}
      <I18nProvider i18n={i18n} routing={routing}>
        x
      </I18nProvider>
    </I18nClientOptions>
  );
}

export async function NoGateOnTheServerProvider() {
  const { i18n } = await getI18n({ locale: "en" });
  return (
    <>
      {/* @ts-expect-error the server provider takes no `loading` (lot 0d): its payload renders at once */}
      <I18nProvider i18n={i18n} loading="…">
        x
      </I18nProvider>
      {/* @ts-expect-error nor `suspense` */}
      <I18nProvider i18n={i18n} suspense>
        x
      </I18nProvider>
      {/* @ts-expect-error nor either with routing */}
      <I18nProvider i18n={i18n} routing={routing} loading="…" suspense>
        x
      </I18nProvider>
    </>
  );
}

export function ClientTree() {
  const i18n = createI18n({ locale: "en" });
  return (
    <>
      <I18nProvider i18n={i18n} loading="…">
        x
      </I18nProvider>
      {/* @ts-expect-error the routed provider takes the request's instance, not a browser one */}
      <RoutedI18nProvider i18n={i18n} routing={routing}>
        x
      </RoutedI18nProvider>
      {/* @ts-expect-error a client instance: the client provider, which takes no routing */}
      <I18nProvider i18n={i18n} routing={routing}>
        x
      </I18nProvider>
    </>
  );
}

export async function NoClientProp() {
  const { i18n } = await getI18n({ locale: "en" });
  // @ts-expect-error the server provider takes no `client` component (lot 0a)
  return <I18nProvider i18n={i18n} client={() => null} />;
}

export function NoServerOptionsOnTheClient() {
  // @ts-expect-error `fallbackLocale` is the server's: not an <I18nClientOptions> prop
  return <I18nClientOptions fallbackLocale="en">x</I18nClientOptions>;
}
