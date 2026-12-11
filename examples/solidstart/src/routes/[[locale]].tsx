import { createEffect, createSignal, For, Show, type ParentProps } from "solid-js";
import { useLocation, useParams, type RouteDefinition } from "@solidjs/router";
import { I18nProvider, useI18n } from "@comvi/solid";
import { fallbackLocale, i18nFor, localePath, locales } from "~/lib/i18n";

// A first segment outside `locales` is no locale: /fr goes to the 404 page.
export const route = { matchFilters: { locale: locales } } satisfies RouteDefinition;

export default function LocaleLayout(props: ParentProps) {
  const params = useParams();
  const i18n = i18nFor(params.locale ?? fallbackLocale);

  // A client navigation to another locale switches the instance.
  let routeLocale = i18n.locale;
  const [failed, setFailed] = createSignal<string>();
  const switchTo = async (locale: string) => {
    setFailed(undefined);
    routeLocale = locale;
    if (await i18n.setLocale(locale)) setFailed(locale);
  };
  createEffect(() => {
    const locale = params.locale ?? fallbackLocale;
    if (locale !== routeLocale) void switchTo(locale);
  });

  return (
    <I18nProvider i18n={i18n}>
      <Shell failed={failed()} retry={switchTo}>
        {props.children}
      </Shell>
    </I18nProvider>
  );
}

// Under the provider: locale() and dir() are reactive, i18n.locale is not.
function Shell(props: ParentProps<{ failed?: string; retry: (locale: string) => void }>) {
  const { t, locale, dir, isReady, isFetching, i18n } = useI18n();
  const params = useParams();
  const location = useLocation();
  // False when this locale's catalog did not load and the English text shows.
  const own = () => isReady() && i18n.has("app.title", { fallback: false });
  // The path without its locale: "/uk/about" -> "/about".
  const path = () =>
    params.locale ? location.pathname.slice(params.locale.length + 1) || "/" : location.pathname;

  createEffect(() => {
    document.documentElement.lang = locale();
    document.documentElement.dir = dir();
  });

  return (
    <main>
      <header>
        <h1>{t("app.title")}</h1>
        <nav class="switcher" aria-label={t("app.language")}>
          <For each={locales}>
            {(code) => (
              <a
                href={localePath(code, path()) + location.search}
                hreflang={code}
                data-testid={`locale-${code}`}
                aria-current={locale() === code ? "page" : undefined}
              >
                {code}
              </a>
            )}
          </For>
        </nav>
      </header>
      <Show when={props.failed}>
        {(next) => (
          <p class="note" role="alert" data-testid="load-error">
            {t("app.load_failed")}{" "}
            <button type="button" data-testid="load-retry" onClick={() => props.retry(next())}>
              {t("app.retry")}
            </button>
          </p>
        )}
      </Show>
      <Show when={!own() && !isFetching()}>
        <p class="note" role="alert">
          {t("app.load_failed")}{" "}
          <button type="button" onClick={() => i18n.load("default")}>
            {t("app.retry")}
          </button>
        </p>
      </Show>
      {props.children}
    </main>
  );
}
