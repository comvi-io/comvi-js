<script setup>
const { t } = useI18n();
const localePath = useLocalePath();
</script>

<template>
  <main>
    <h1>{{ t("hello") }}</h1>
    <NuxtLink :to="localePath('/blog/first')">blog</NuxtLink>
  </main>
</template>
