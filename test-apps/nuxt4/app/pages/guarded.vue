<script setup lang="ts">
// comvi-e2e: a page middleware of the page's own that sends a `?bounce` visit of its Ukrainian URL
// to another page. A switch to it that a newer navigation superseded must not get that far.
definePageMeta({
  middleware: (to) =>
    "bounce" in to.query && to.path.startsWith("/uk/") ? navigateTo("/plurals") : undefined,
});
const { t } = useI18n();
</script>

<template>
  <div>
    <h1 data-testid="guarded-title">{{ t("home.title") }}</h1>
    <NuxtLink data-testid="guarded-uk" to="/uk/guarded?bounce">uk</NuxtLink>
    <NuxtLink data-testid="guarded-de" to="/de/guarded?bounce">de</NuxtLink>
  </div>
</template>
