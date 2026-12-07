import { Match, Switch } from "solid-js";
import { A } from "@solidjs/router";
import { useI18n } from "@comvi/solid";
import { Card } from "../components/Card";
import { LoadError } from "../components/LoadError";
import { fetched } from "../i18n";
import { name } from "../name";

export function Account() {
  const { t } = useI18n();
  // Loads the `account` namespace and holds it while this page shows, so a language
  // switch loads it too; once the page closes it stays cached and a switch skips it.
  const { t: tAccount, isReady, isLoading, i18n } = useI18n("account");
  // After a failed load (onError has the details), `load()` asks the loader again.
  const retry = () => void i18n.load("account");

  return (
    <div class="cards">
      <Card title={t("demo.navigation.title")}>
        <p class="widget" data-testid="about-body">
          {t("about.body")}
        </p>
        <p class="widget">
          <A data-testid="nav-home" href="/features">
            {t("nav.home")}
          </A>
        </p>
      </Card>

      <Card title={t("demo.lazy.title")} body={t("demo.lazy.body")}>
        <Switch
          fallback={
            <>
              <p class="widget" data-testid="account-signed-in">
                {tAccount("profile.signed_in", { name: name() })}
              </p>
              <p class="widget" data-testid="account-devices">
                {tAccount("profile.devices", { count: 3 })}
              </p>
              {/* Only the English account catalog has this key, so every locale shows it in English. */}
              <p class="widget" data-testid="account-only-en">
                {tAccount("profile.only_en")}
              </p>
              <p class="network">
                <span>
                  {t("demo.lazy.namespaces", { namespaces: fetched().namespaces.join(", ") })}
                </span>
              </p>
            </>
          }
        >
          <Match when={isLoading()}>
            <p class="widget">{t("app.loading")}</p>
          </Match>
          {/* Not loading and not ready: the load failed. */}
          <Match when={!isReady()}>
            <LoadError onRetry={retry} />
          </Match>
        </Switch>
      </Card>
    </div>
  );
}
