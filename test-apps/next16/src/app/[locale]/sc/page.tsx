import { T, useI18n, useLocale } from "@comvi/next";
import { Link } from "@comvi/next/navigation";
import { getI18n } from "@/i18n/server";
import { routing } from "@/i18n/routing";
import { ClientWrap } from "./ClientWrap";
import { Shared } from "./Shared";

// Static: every locale is prerendered at build.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// useI18n(), useLocale() and <T> in Server Components, under the page's getI18n.bindServerHooks({ locale }).
function SyncTitle() {
  const { t, T: BoundT, dir, isLoading, isFetching } = useI18n();
  return (
    <div>
      <h1 data-testid="sc-sync">{t("home.intro", { name: "Server" })}</h1>
      <p data-testid="sc-flags">{`${dir} ${isLoading} ${isFetching} ${useLocale()}`}</p>
      <p data-testid="sc-bound">
        <BoundT i18nKey="plurals.items" count={3} />
      </p>
      <p data-testid="sc-rich">
        {t("rich_text.link_text", { link: (c) => <a href="https://comvi.io/docs">{c}</a> })}
      </p>
    </div>
  );
}

// A namespace the page loaded beside `default`.
function Account() {
  const { t, isReady } = useI18n("account");
  return <h2 data-testid="sc-account">{`${t("title")} ${isReady}`}</h2>;
}

// An async component after an await: the page's namespaces are loaded already.
async function AsyncChild() {
  await Promise.resolve();
  const { t } = useI18n();
  return <p data-testid="sc-async">{t("home.intro", { name: "Async" })}</p>;
}

export default async function ServerHooksPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  // Names the locale for every useI18n(), useLocale() and <T> this page renders, and loads
  // `account` beside `default`: the server hooks read only what a binding loaded.
  await getI18n.bindServerHooks({ locale, ns: ["default", "account"] });
  return (
    <section>
      <SyncTitle />
      <Account />
      <AsyncChild />
      <p data-testid="sc-components">
        <T
          i18nKey="rich_text.nested_simple"
          components={{
            link: { component: "a", props: { href: "https://comvi.io/x" } },
            bold: "strong",
          }}
        />
      </p>
      <p data-testid="sc-t-ns">
        <T i18nKey="title" ns="account" />
      </p>
      <Shared id="shared-server" />
      <ClientWrap />
      {/* The page that forgot getI18n(), reached by a client navigation. */}
      <Link href="/sc-late" prefetch={false} data-testid="to-sc-late">
        late
      </Link>
      <Link href="/sc-wrong" prefetch={false} data-testid="to-sc-wrong">
        wrong
      </Link>
    </section>
  );
}
