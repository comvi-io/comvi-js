<script setup lang="ts">
// The plural with useI18n(), the number and the date with useFormat(): both auto-imported by
// @comvi/nuxt. The same output as the @nuxtjs/i18n apps with n() and d().
const { t } = useI18n();
const f = useFormat();
const when = Date.UTC(2026, 11, 11, 12);
</script>

<template>
  <p>
    {{ t("items", { count: 2 }) }} · {{ f.number(1234.5) }} ·
    {{ f.date(when, { dateStyle: "medium" }) }}
  </p>
</template>
