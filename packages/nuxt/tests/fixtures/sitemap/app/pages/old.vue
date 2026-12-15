<!-- An old URL that redirects: a sitemap seed that must be left out, never followed. -->
<script setup lang="ts">
definePageMeta({ sitemap: false });
await navigateTo(useLocalePath()("/pricing"), { redirectCode: 301 });
</script>

<template>
  <h1>old</h1>
</template>
