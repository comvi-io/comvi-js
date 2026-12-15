<script setup lang="ts">
import { posts } from "../../cms";

const { t, locale } = useI18n();
// Not the post with a `#` in its slugs: Nitro's prerenderer answers 404 for its encoded path
// (`%23`), so only the server-rendered builds, through the source, list it.
const slugs = computed(() =>
  posts
    .map((post) => post[locale.value as keyof typeof post])
    .filter((slug) => !slug.includes("#")),
);
</script>

<template>
  <h1>{{ t("home") }}</h1>
  <NuxtLinkLocale to="/about">about</NuxtLinkLocale>
  <NuxtLinkLocale to="/pricing">pricing</NuxtLinkLocale>
  <NuxtLinkLocale to="/contact">contact</NuxtLinkLocale>
  <NuxtLinkLocale v-for="slug in slugs" :key="slug" :to="`/blog/${slug}`">{{
    slug
  }}</NuxtLinkLocale>
</template>
