<script setup lang="ts">
// A page that imports its own JSON by a path built at runtime: Vite makes one chunk per file,
// each a dynamic import of this page's chunk.
const lang = ref("en");
const terms = ref("");
async function show() {
  terms.value = (await import(`../../legal/${lang.value}.json`)).default.terms;
}
</script>

<template>
  <button data-testid="show" @click="show">Terms</button>
  <p data-testid="terms">{{ terms }}</p>
</template>
