<script setup>
const switchPath = useSwitchLocalePath();
</script>

<template>
  <div>
    <NuxtLink v-for="l in ['en', 'de', 'pt-BR']" :id="l" :key="l" :to="switchPath(l)">{{
      l
    }}</NuxtLink>
    <NuxtPage />
  </div>
</template>
