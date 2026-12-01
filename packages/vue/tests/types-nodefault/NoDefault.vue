<!--
  Templates in a project with no `default` namespace: `$t` and the exported `<T>` take a key only
  with its namespace; each `@vue-expect-error` must fire (vue-tsc, `pnpm test:types`).
-->
<script setup lang="ts">
import { T, useI18n } from "../../src";

const { t, T: ShopT } = useI18n("shop");
</script>

<template>
  <p>{{ t("title") }}{{ $t("title", { ns: "shop" }) }}{{ t("dash", { ns: "admin" }) }}</p>
  <p>
    <!-- @vue-expect-error no namespace -->
    {{ $t("title") }}
  </p>
  <T i18n-key="title" ns="shop" />
  <T i18n-key="cart.title" ns="shop" :count="1" />
  <ShopT i18n-key="title" />
  <!-- @vue-expect-error no namespace on the exported <T> -->
  <T i18n-key="title" />
  <!-- @vue-expect-error a key of another namespace -->
  <T i18n-key="dash" ns="shop" />
  <!-- @vue-expect-error a key of another namespace on the bound <T> -->
  <ShopT i18n-key="dash" />
</template>
