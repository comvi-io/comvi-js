<script setup lang="ts">
// Canonical and hreflang in every page's <head>: what Nuxt Sitemap reads from a prerendered page.
useLocaleHead({ origin: "https://example.com" });
</script>

<template>
  <NuxtPage />
</template>
