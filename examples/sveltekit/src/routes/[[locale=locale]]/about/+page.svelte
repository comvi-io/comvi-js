<script lang="ts">
  import { useI18n } from "@comvi/svelte";
  import { localePath } from "../../../lib/locales";

  const ui = useI18n();
</script>

<svelte:head>
  <title>{ui.t("nav.about")} · {ui.t("app.title")}</title>
</svelte:head>

<p data-testid="about">{ui.t("about.body")}</p>
<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- localePath() builds the path -->
<p><a data-testid="nav-home" href={localePath(ui.locale, "/")}>{ui.t("nav.home")}</a></p>
