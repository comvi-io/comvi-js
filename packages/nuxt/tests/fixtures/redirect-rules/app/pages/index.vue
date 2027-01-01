<script setup lang="ts">
const { locale } = useI18n();
</script>

<template>
  <main>
    <h1 data-testid="title">Home [{{ locale }}]</h1>
    <!-- Old URLs, each with a redirect in `routeRules`. -->
    <NuxtLink to="/de/pricing" data-testid="old-de">old German URL</NuxtLink>
    <NuxtLink to="/old-pricing" data-testid="old-unprefixed">old URL</NuxtLink>
    <NuxtLink to="/preise" data-testid="old-slug">old URL with the German slug</NuxtLink>
    <NuxtLink to="/archive/2019" data-testid="old-wildcard">old section</NuxtLink>
  </main>
</template>
