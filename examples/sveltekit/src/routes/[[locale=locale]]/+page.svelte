<script lang="ts">
  import { T, useI18n } from "@comvi/svelte";
  import { localePath } from "../../lib/locales";

  const ui = useI18n();

  let count = $state(1);

  // What `<link>` in the catalog becomes: the translator places the tag, the
  // app owns the element.
  const components = {
    link: { component: "a", props: { href: "https://comvi.io/docs/i18n/ssr" } },
  };
</script>

<svelte:head>
  <title>{ui.t("app.title")}</title>
</svelte:head>

<p data-testid="greeting">{ui.t("greeting.hello", { name: "Ada" })}</p>
<section class="card">
  <div class="counter">
    <button
      data-testid="cart-dec"
      aria-label={ui.t("demo.plural.dec")}
      onclick={() => (count = Math.max(0, count - 1))}>−</button
    >
    <span data-testid="cart">{ui.t("cart.items", { count })}</span>
    <button data-testid="cart-inc" aria-label={ui.t("demo.plural.inc")} onclick={() => count++}
      >+</button
    >
  </div>
  <p data-testid="read-more"><T i18nKey="docs.read_more" {components} /></p>
  <p class="muted" data-testid="only-en">{ui.t("fallback.only_en")}</p>
</section>
<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- localePath() builds the path -->
<p><a data-testid="nav-about" href={localePath(ui.locale, "/about")}>{ui.t("nav.about")}</a></p>
