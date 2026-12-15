<script setup lang="ts">
import { posts } from "../../../cms";

const route = useRoute();
const { locale } = useI18n();
const post = posts.find((p) => p[locale.value as keyof typeof p] === route.params.slug);
if (!post) throw createError({ statusCode: 404 });
useLocaleParams({ en: { slug: post.en }, de: { slug: post.de }, fr: { slug: post.fr } });
</script>

<template>
  <h1>{{ route.params.slug }}</h1>
</template>
