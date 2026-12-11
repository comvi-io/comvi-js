<!--
  A project with no `default` namespace: each line marked `error:` must get a svelte-check
  error, and no other line may (tests/templates/check.mjs, run with this directory).
-->
<script lang="ts">
  import { T, useI18n } from "../../src";
  const shop = useI18n("shop");
</script>

<p>{shop.t("title")}{shop.t("dash", { ns: "admin" })}</p>
<T i18nKey="title" ns="shop" />
<T i18nKey="cart.title" ns="shop" count={1} />
<shop.T i18nKey="title" />
<T i18nKey="title" /><!-- error: no namespace on the exported <T> -->
<T i18nKey="dash" ns="shop" /><!-- error: a key of another namespace -->
<T i18nKey="cart.title" ns="shop" /><!-- error: a required param is missing -->
<shop.T i18nKey="dash" /><!-- error: a key of another namespace on the bound <T> -->
<shop.T i18nKey="title" ns="admin" /><!-- error: the bound one takes no namespace -->
