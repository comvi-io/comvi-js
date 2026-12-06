import { T, useI18n, useLocale } from "@comvi/next";
import { getI18n } from "@/i18n/server";
import { Shared } from "@/components/Shared";
import { ClientWrap } from "@/components/ClientWrap";

// useI18n(), useLocale() and <T> in Server Components, under the page's getI18n.bindServerHooks({ locale }).
function SyncTitle() {
  const { t, T: BoundT, dir, isLoading, isFetching } = useI18n();
  return (
    <div>
      <h1 data-testid="sync">{t("hi", { name: "Server" })}</h1>
      <p data-testid="flags">{`${dir} ${isLoading} ${isFetching} ${useLocale()}`}</p>
      <p data-testid="bound">
        <BoundT i18nKey="cart" count={3} />
      </p>
      <p data-testid="rich">{t("terms", { link: (c) => <a href="/terms">{c}</a> })}</p>
    </div>
  );
}

// A namespace the page loaded beside `default`.
function Account() {
  const { t, isReady } = useI18n("account");
  return <h2 data-testid="account">{`${t("title")} ${isReady}`}</h2>;
}

// An async component after an await: the page's namespaces are loaded already.
async function AsyncChild() {
  await Promise.resolve();
  const { t } = useI18n();
  return <p data-testid="async">{t("hi", { name: "Async" })}</p>;
}

// A "use cache" function has a scope of its own: it binds with its own getI18n.bindServerHooks().
async function CachedTitle({ locale }: { locale: string }) {
  "use cache";
  await getI18n.bindServerHooks({ locale });
  const { t } = useI18n();
  return <p data-testid="cached">{t("hi", { name: "Cached" })}</p>;
}

export default async function Page(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  // `account` too: the server hooks read only what a binding of the request loaded.
  await getI18n.bindServerHooks({ locale, ns: ["default", "account"] });
  return (
    <main>
      <SyncTitle />
      <Account />
      <AsyncChild />
      <CachedTitle locale={locale} />
      <p data-testid="plain-t">
        <T
          i18nKey="terms"
          components={{ link: { component: "a", props: { href: "/x" } }, b: "strong" }}
        />
      </p>
      <p data-testid="t-ns">
        <T i18nKey="title" ns="account" />
      </p>
      <Shared id="shared-server" />
      <ClientWrap />
    </main>
  );
}
