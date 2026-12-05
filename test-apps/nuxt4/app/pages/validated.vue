<script setup lang="ts">
// comvi-e2e: Nuxt's `validate` middleware runs after the module's first middleware: the page's
// `validate` sees its navigation noted (`window.__comviOrder`, beside the app's global middleware).
definePageMeta({
  validate: (route) => {
    if (import.meta.client) {
      const w = window as unknown as { __comviOrder?: string[] };
      const noted = (useNuxtApp() as unknown as { _comviLatest?: unknown })._comviLatest;
      (w.__comviOrder ??= []).push(`validate:${noted === route}`);
    }
    return true;
  },
});
const { t } = useI18n();
</script>

<template>
  <h1 data-testid="validated-title">{{ t("home.title") }}</h1>
</template>
